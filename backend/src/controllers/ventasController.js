const { consumirFIFO, revertirConsumos } = require("../services/inventarioFifo");
function getPool(req) {
  return req.app.locals.pool;
}

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function resolverReceptor(client, receptor) {
  const tipoDocVal = receptor.tipo_documento || null;
  const numDocVal = receptor.numero_documento || null;

  let receptorId;

  if (receptor.id) {
    const existe = await client.query(
      `SELECT id FROM generales.terceros WHERE id = $1`,
      [receptor.id]
    );
    if (existe.rows.length === 0) {
      throw new HttpError(400, "El cliente seleccionado ya no existe. Selecciónelo nuevamente de la lista.");
    }
    receptorId = receptor.id;
  } else if (tipoDocVal && numDocVal) {
    const match = await client.query(
      `SELECT id FROM generales.terceros
       WHERE tipo_documento = $1 AND numero_documento = $2`,
      [tipoDocVal, numDocVal]
    );
    if (match.rows.length === 0) {
      throw new HttpError(400, "No existe un cliente registrado con ese documento. Selecciónelo de la lista o créelo en Terceros.");
    }
    receptorId = match.rows[0].id;
  } else {
    const match = await client.query(
      `SELECT id FROM generales.terceros
       WHERE LOWER(BTRIM(razon_social)) = LOWER(BTRIM($1))
         AND tipo_documento IS NULL AND numero_documento IS NULL`,
      [receptor.razon_social]
    );
    if (match.rows.length === 0) {
      throw new HttpError(400, "El cliente no existe. Selecciónelo de la lista o créelo en Terceros.");
    }
    receptorId = match.rows[0].id;
  }

  await client.query(
    `UPDATE generales.terceros SET
       razon_social = $1, direccion = $2, ciudad = $3, departamento = $4,
       es_cliente = true, updated_at = now()
     WHERE id = $5`,
    [receptor.razon_social, receptor.direccion || null, receptor.ciudad || null, receptor.departamento || null, receptorId]
  );

  return receptorId;
}

// ── Pago de contado de ventas sin factura ───────────────────────────────────
// Una venta "de contado" lleva un pago en cartera.pagos aplicado solo a ella e
// identificado por referencia = 'Contado <numero_completo>'. Así entra a Ingresos
// y la venta queda pagada. El script maxan-db/33_pagos_ventas_sin_factura.sql
// usa la misma referencia para las ventas antiguas.
function referenciaContado(numero) {
  return `Contado ${numero}`;
}

async function buscarPagoContado(client, ventaId, numero) {
  const r = await client.query(
    `SELECT p.id, p.medio_pago_id
     FROM cartera.pagos p
     JOIN cartera.pago_aplicaciones pa ON pa.pago_id = p.id AND pa.venta_id = $1
     WHERE NOT p.anulado AND NOT p.es_anticipo AND p.referencia = $2
     ORDER BY p.id
     LIMIT 1`,
    [ventaId, referenciaContado(numero)]
  );
  return r.rows[0] || null;
}

async function anularPagoInterno(client, pagoId, motivo) {
  await client.query("DELETE FROM cartera.pago_aplicaciones WHERE pago_id = $1", [pagoId]);
  await client.query(
    `UPDATE cartera.pagos
     SET anulado = TRUE, observaciones = COALESCE(observaciones || ' | ', '') || $2, updated_at = now()
     WHERE id = $1`,
    [pagoId, motivo]
  );
}

/**
 * Deja el pago de contado de la venta coherente con su forma de pago:
 * - contado: crea o actualiza el pago por lo que falte pagar (total neto - retención - otros pagos).
 * - credito (o nada por pagar): anula el pago de contado si existía.
 * Luego recalcula saldo y estado de la venta.
 */
async function sincronizarPagoContado(client, ventaId, formaPago, medioPagoId) {
  const vr = await client.query(
    `SELECT id, numero_completo, fecha_emision, receptor_id, valor_a_pagar,
            COALESCE(valor_notas_credito, 0) AS nc, COALESCE(valor_retencion_fuente, 0) AS ret
     FROM facturacion.ventas WHERE id = $1 FOR UPDATE`,
    [ventaId]
  );
  const v = vr.rows[0];
  if (!v) return;

  const existente = await buscarPagoContado(client, ventaId, v.numero_completo);
  const otros = await client.query(
    `SELECT COALESCE(SUM(valor_aplicado), 0) AS total
     FROM cartera.pago_aplicaciones WHERE venta_id = $1 AND pago_id <> $2`,
    [ventaId, existente ? existente.id : 0]
  );
  const porPagar =
    Math.round((Number(v.valor_a_pagar) - Number(v.nc) - Number(v.ret) - Number(otros.rows[0].total)) * 100) / 100;

  if (formaPago === "contado" && porPagar > 0) {
    if (existente) {
      await client.query(
        `UPDATE cartera.pagos
         SET cliente_id = $2, medio_pago_id = $3, fecha_pago = $4, valor_total = $5, updated_at = now()
         WHERE id = $1`,
        [existente.id, v.receptor_id, medioPagoId, v.fecha_emision, porPagar]
      );
      await client.query(
        "UPDATE cartera.pago_aplicaciones SET valor_aplicado = $3 WHERE pago_id = $1 AND venta_id = $2",
        [existente.id, ventaId, porPagar]
      );
    } else {
      const pr = await client.query(
        `INSERT INTO cartera.pagos (cliente_id, medio_pago_id, referencia, fecha_pago, valor_total, observaciones)
         VALUES ($1, $2, $3, $4, $5, 'Pago de contado registrado con la venta')
         RETURNING id`,
        [v.receptor_id, medioPagoId, referenciaContado(v.numero_completo), v.fecha_emision, porPagar]
      );
      await client.query(
        "INSERT INTO cartera.pago_aplicaciones (pago_id, venta_id, valor_aplicado) VALUES ($1, $2, $3)",
        [pr.rows[0].id, ventaId, porPagar]
      );
    }
  } else if (existente) {
    await anularPagoInterno(client, existente.id, "ANULADO (venta cambiada a crédito)");
  }

  await client.query("SELECT cartera.fn_recalcular_saldo($1)", [ventaId]);
}

/** Valida forma/medio de pago del body. Devuelve { formaPago, medioPagoId } o lanza HttpError. */
async function leerFormaPago(client, body) {
  const formaPago = body.forma_pago === "credito" ? "credito" : "contado";
  if (formaPago === "credito") return { formaPago, medioPagoId: null };
  const medioPagoId = Number(body.medio_pago_id) || null;
  if (!medioPagoId) throw new HttpError(400, "Seleccione el medio de pago de la venta de contado");
  const m = await client.query("SELECT 1 FROM cartera.medios_pago WHERE id = $1", [medioPagoId]);
  if (m.rows.length === 0) throw new HttpError(400, "El medio de pago seleccionado no existe");
  return { formaPago, medioPagoId };
}

async function listItems(req, res) {
  const pool = getPool(req);
  const { id, venta_id, descripcion, fecha_desde, fecha_hasta, q, limit } = req.query;

  try {
    let sql = `
      SELECT vi.*, v.numero_completo, v.fecha_emision, v.cufe,
             t.razon_social AS cliente, t.numero_documento AS nit_cliente,
             CASE WHEN s.id IS NOT NULL THEN true ELSE false END AS consumido
      FROM facturacion.ventas_items vi
      JOIN facturacion.ventas v ON v.id = vi.venta_id
      LEFT JOIN generales.terceros t ON t.id = v.receptor_id
      LEFT JOIN inventario.salidas s ON s.factura_item_id = vi.id
      WHERE 1=1`;
    const params = [];
    let idx = 1;

    if (id) {
      sql += ` AND vi.id = $${idx++}`;
      params.push(id);
    }
    if (venta_id) {
      sql += ` AND vi.venta_id = $${idx++}`;
      params.push(venta_id);
    }
    if (descripcion) {
      sql += ` AND vi.descripcion ILIKE $${idx++}`;
      params.push(`%${descripcion}%`);
    }
    if (fecha_desde) {
      sql += ` AND v.fecha_emision >= $${idx++}`;
      params.push(fecha_desde);
    }
    if (fecha_hasta) {
      sql += ` AND v.fecha_emision <= $${idx++}`;
      params.push(fecha_hasta);
    }

    if (q && String(q).trim()) {
      // Búsqueda general: número de venta/factura, cliente, NIT o descripción de la línea
      // (sin distinguir mayúsculas ni tildes)
      const norm = (col) => `translate(lower(${col}), 'áéíóúüñ', 'aeiouun')`;
      sql += ` AND (${norm("v.numero_completo")} LIKE ${norm(`$${idx}`)}
                    OR ${norm("t.razon_social")} LIKE ${norm(`$${idx}`)}
                    OR ${norm("t.numero_documento")} LIKE ${norm(`$${idx}`)}
                    OR ${norm("vi.descripcion")} LIKE ${norm(`$${idx}`)})`;
      params.push(`%${String(q).trim()}%`);
      idx++;
    }

    sql += " ORDER BY v.fecha_emision DESC, vi.venta_id, vi.numero_linea";
    const lim = parseInt(limit, 10);
    if (lim > 0) {
      sql += ` LIMIT $${idx++}`;
      params.push(Math.min(lim, 200));
    }

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar items de venta:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function updateItem(req, res) {
  const pool = getPool(req);
  const { id } = req.params;
  const { producto_id } = req.body;

  try {
    const result = await pool.query(
      `UPDATE facturacion.ventas_items
       SET producto_id = $1
       WHERE id = $2
       RETURNING *`,
      [producto_id || null, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Item de venta no encontrado" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    if (error.code === '23503') {
      return res.status(400).json({ error: "El producto especificado no existe" });
    }
    console.error("Error al actualizar item de venta:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function create(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const {
      receptor,
      fecha_emision,
      moneda,
      items,
      observaciones,
    } = req.body;

    if (!receptor || !receptor.razon_social) {
      return res.status(400).json({ error: "Se requiere receptor con razon_social" });
    }
    if (!fecha_emision) {
      return res.status(400).json({ error: "La fecha de emisión es obligatoria" });
    }
    if (!items || items.length === 0) {
      return res.status(400).json({ error: "Debe incluir al menos un ítem" });
    }

    await client.query("BEGIN");

    const { formaPago, medioPagoId } = await leerFormaPago(client, req.body);
    const receptorId = await resolverReceptor(client, receptor);

    const emisorResult = await client.query(
      `SELECT id FROM generales.terceros WHERE es_propio = true LIMIT 1`
    );
    if (emisorResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "No hay un emisor configurado. Cree un tercero con la opción 'Propio' activada." });
    }
    const emisorId = emisorResult.rows[0].id;

    const subtotal = items.reduce((s, it) => s + (it.valor_linea || 0), 0);
    const total = items.reduce((s, it) => s + (it.valor_total || it.valor_linea || 0), 0);

    const valorFinal = total || subtotal;
    const ventaResult = await client.query(
      `INSERT INTO facturacion.ventas
         (numero_completo, fecha_emision, moneda,
          valor_subtotal, valor_a_pagar, saldo_pendiente,
          emisor_id, receptor_id, estado, observaciones)
       VALUES ('VEN' || nextval('facturacion.ventas_manual_seq')::TEXT,
               $1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, numero_completo`,
      [
        fecha_emision,
        moneda || "COP",
        subtotal,
        valorFinal,
        valorFinal,
        emisorId,
        receptorId,
        "pendiente_pago",
        observaciones || null,
      ]
    );
    const ventaId = ventaResult.rows[0].id;
    const venNumero = ventaResult.rows[0].numero_completo;

    let linea = 1;
    const itemsCreados = [];
    for (const item of items) {
      if (!item.descripcion || !item.valor_unitario) continue;
      const itemResult = await client.query(
        `INSERT INTO facturacion.ventas_items
           (venta_id, numero_linea, descripcion, codigo_producto,
            cantidad, unidad_medida, valor_unitario, valor_linea, producto_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id, producto_id, cantidad`,
        [
          ventaId,
          linea++,
          item.descripcion,
          item.codigo_producto || null,
          item.cantidad || 1,
          item.unidad_medida || "UND",
          item.valor_unitario,
          item.valor_linea || (item.cantidad || 1) * item.valor_unitario,
          item.producto_id || null,
        ]
      );
      itemsCreados.push(itemResult.rows[0]);
    }

    await sincronizarPagoContado(client, ventaId, formaPago, medioPagoId);
    await client.query("COMMIT");

    res.status(201).json({
      success: true,
      venta_id: ventaId,
      numero: venNumero,
      total: total || subtotal,
      items: itemsCreados,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("Error al crear venta manual:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function getById(req, res) {
  const pool = getPool(req);
  const { id } = req.params;

  try {
    const ventaResult = await pool.query(
      `SELECT v.*, t.razon_social, t.numero_documento, t.tipo_documento,
              t.direccion, t.ciudad,
              pc.medio_pago_id,
              CASE WHEN pc.id IS NOT NULL THEN 'contado' ELSE 'credito' END AS forma_pago
       FROM facturacion.ventas v
       LEFT JOIN LATERAL (
         SELECT p.id, p.medio_pago_id
         FROM cartera.pagos p
         JOIN cartera.pago_aplicaciones pa ON pa.pago_id = p.id AND pa.venta_id = v.id
         WHERE NOT p.anulado AND NOT p.es_anticipo AND p.referencia = 'Contado ' || v.numero_completo
         ORDER BY p.id LIMIT 1
       ) pc ON true
       JOIN generales.terceros t ON t.id = v.receptor_id
       WHERE v.id = $1`,
      [id]
    );
    if (ventaResult.rows.length === 0) {
      return res.status(404).json({ error: "Venta no encontrada" });
    }

    const itemsResult = await pool.query(
      `SELECT vi.*, p.inventariable
       FROM facturacion.ventas_items vi
       LEFT JOIN inventario.productos p ON p.id = vi.producto_id
       WHERE vi.venta_id = $1
       ORDER BY vi.numero_linea`,
      [id]
    );

    res.json({
      ...ventaResult.rows[0],
      items: itemsResult.rows,
    });
  } catch (error) {
    console.error("Error al obtener venta:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function update(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();
  const { id } = req.params;

  try {
    const check = await client.query(
      `SELECT id, cufe FROM facturacion.ventas WHERE id = $1`,
      [id]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ error: "Venta no encontrada" });
    }
    if (check.rows[0].cufe) {
      return res.status(400).json({ error: "No se puede editar una venta con factura electrónica" });
    }

    const { receptor, fecha_emision, moneda, items, observaciones } = req.body;

    if (!receptor || !receptor.razon_social) {
      return res.status(400).json({ error: "Se requiere receptor con razon_social" });
    }
    if (!fecha_emision) {
      return res.status(400).json({ error: "La fecha de emisión es obligatoria" });
    }
    if (!items || items.length === 0) {
      return res.status(400).json({ error: "Debe incluir al menos un ítem" });
    }

    await client.query("BEGIN");

    const { formaPago, medioPagoId } = await leerFormaPago(client, req.body);
    const receptorId = await resolverReceptor(client, receptor);

    const subtotal = items.reduce((s, it) => s + (it.valor_linea || 0), 0);
    const total = items.reduce((s, it) => s + (it.valor_total || it.valor_linea || 0), 0);
    const valorFinal = total || subtotal;

    await client.query(
      `UPDATE facturacion.ventas SET
        fecha_emision = $1, valor_subtotal = $2, valor_a_pagar = $3,
        receptor_id = $4, observaciones = $5,
        moneda = $6, updated_at = now()
       WHERE id = $7`,
      [fecha_emision, subtotal, valorFinal, receptorId, observaciones || null, moneda || "COP", id]
    );

    // Antes de borrar los ítems: devolver al inventario lo que consumían (las salidas se
    // borran en cascada pero sin restaurar cantidad_disponible) y soltar los vínculos de
    // gastos/casos/mantenimientos (FK sin cascada), recordando a qué línea pertenecían.
    const viejos = await client.query(
      `SELECT id, numero_linea FROM facturacion.ventas_items WHERE venta_id = $1`,
      [id]
    );
    const idsViejos = viejos.rows.map((r) => r.id);
    await revertirConsumos(client, idsViejos);
    const vinculos = {};
    for (const tabla of ["gastos.gastos", "helpdesk.casos", "helpdesk.mantenimientos"]) {
      const r = await client.query(
        `UPDATE ${tabla} t SET venta_item_id = NULL
         FROM facturacion.ventas_items vi
         WHERE t.venta_item_id = vi.id AND vi.venta_id = $1
         RETURNING t.id, vi.numero_linea`,
        [id]
      );
      vinculos[tabla] = r.rows;
    }

    await client.query(`DELETE FROM facturacion.ventas_items WHERE venta_id = $1`, [id]);

    let linea = 1;
    const itemsCreados = [];
    for (const item of items) {
      if (!item.descripcion || !item.valor_unitario) continue;
      const itemResult = await client.query(
        `INSERT INTO facturacion.ventas_items
           (venta_id, numero_linea, descripcion, codigo_producto,
            cantidad, unidad_medida, valor_unitario, valor_linea, producto_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id, numero_linea, producto_id, cantidad`,
        [
          id,
          linea++,
          item.descripcion,
          item.codigo_producto || null,
          item.cantidad || 1,
          item.unidad_medida || "UND",
          item.valor_unitario,
          item.valor_linea || (item.cantidad || 1) * item.valor_unitario,
          item.producto_id || null,
        ]
      );
      itemsCreados.push(itemResult.rows[0]);
    }

    // Volver a vincular gastos/casos/mantenimientos a la línea con el mismo número
    // (si la línea ya no existe, el vínculo queda libre).
    const porLinea = new Map(itemsCreados.map((it) => [it.numero_linea, it.id]));
    const vinculosLiberados = [];
    for (const [tabla, filas] of Object.entries(vinculos)) {
      for (const f of filas) {
        const nuevoId = porLinea.get(f.numero_linea);
        if (nuevoId) {
          await client.query(`UPDATE ${tabla} SET venta_item_id = $1 WHERE id = $2`, [nuevoId, f.id]);
        } else {
          vinculosLiberados.push({ tabla, id: f.id, numero_linea: f.numero_linea });
        }
      }
    }

    // Consumir inventario (FIFO) de las líneas con producto inventariable. Igual que al crear:
    // si una línea no tiene stock suficiente la venta se guarda igual y se avisa (savepoint).
    const inventariables = await client.query(
      `SELECT id FROM inventario.productos WHERE inventariable AND id = ANY($1::int[])`,
      [itemsCreados.map((it) => it.producto_id).filter(Boolean)]
    );
    const idsInventariables = new Set(inventariables.rows.map((r) => r.id));
    const erroresInventario = [];
    for (const it of itemsCreados) {
      if (it.producto_id && idsInventariables.has(it.producto_id)) {
        await client.query("SAVEPOINT consumo_linea");
        try {
          await consumirFIFO(client, {
            factura_item_id: it.id,
            producto_id: it.producto_id,
            cantidad: it.cantidad,
            etiqueta: `Línea ${it.numero_linea}`,
          });
          await client.query("RELEASE SAVEPOINT consumo_linea");
        } catch (e) {
          if (!e.statusCode) throw e;
          await client.query("ROLLBACK TO SAVEPOINT consumo_linea");
          erroresInventario.push(e.message);
        }
      }
    }

    await sincronizarPagoContado(client, Number(id), formaPago, medioPagoId);
    await client.query("COMMIT");

    res.json({
      success: true,
      venta_id: Number(id),
      total: total || subtotal,
      items: itemsCreados,
      errores_inventario: erroresInventario,
      vinculos_liberados: vinculosLiberados,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("Error al actualizar venta:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function remove(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();
  const { id } = req.params;

  try {
    const check = await client.query(
      `SELECT id, cufe FROM facturacion.ventas WHERE id = $1`,
      [id]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ error: "Venta no encontrada" });
    }
    if (check.rows[0].cufe) {
      return res.status(400).json({ error: "No se puede eliminar una venta con factura electrónica" });
    }

    const notas = await client.query(
      `SELECT COUNT(*)::int AS total FROM facturacion.notas_credito_venta WHERE venta_id = $1`,
      [id]
    );
    if (notas.rows[0].total > 0) {
      return res.status(409).json({ error: "No se puede eliminar una venta con notas crédito asociadas" });
    }

    await client.query("BEGIN");

    await client.query(
      `UPDATE gastos.gastos SET venta_item_id = NULL WHERE venta_item_id IN (SELECT id FROM facturacion.ventas_items WHERE venta_id = $1)`,
      [id]
    );
    await client.query(
      `UPDATE helpdesk.mantenimientos SET venta_item_id = NULL WHERE venta_item_id IN (SELECT id FROM facturacion.ventas_items WHERE venta_id = $1)`,
      [id]
    );
    await client.query(
      `UPDATE helpdesk.casos SET venta_item_id = NULL WHERE venta_item_id IN (SELECT id FROM facturacion.ventas_items WHERE venta_id = $1)`,
      [id]
    );
    // Los pagos (no anticipos) que solo se aplicaban a esta venta se anulan: si no,
    // quedarían vivos sin aplicar y seguirían contando como ingreso.
    const pagosSolo = await client.query(
      `SELECT p.id
       FROM cartera.pagos p
       WHERE NOT p.anulado AND NOT p.es_anticipo
         AND EXISTS (SELECT 1 FROM cartera.pago_aplicaciones pa WHERE pa.pago_id = p.id AND pa.venta_id = $1)
         AND NOT EXISTS (SELECT 1 FROM cartera.pago_aplicaciones pa WHERE pa.pago_id = p.id AND pa.venta_id <> $1)`,
      [id]
    );
    for (const p of pagosSolo.rows) {
      await anularPagoInterno(client, p.id, "ANULADO (venta eliminada)");
    }
    await client.query(
      `DELETE FROM cartera.pago_aplicaciones WHERE venta_id = $1`,
      [id]
    );
    // Devolver al inventario lo que consumían los ítems (la cascada borra las salidas
    // pero no restaura cantidad_disponible).
    const itemsVenta = await client.query(
      `SELECT id FROM facturacion.ventas_items WHERE venta_id = $1`,
      [id]
    );
    await revertirConsumos(client, itemsVenta.rows.map((r) => r.id));
    await client.query(
      `DELETE FROM facturacion.ventas_items WHERE venta_id = $1`,
      [id]
    );
    await client.query(
      `DELETE FROM facturacion.ventas WHERE id = $1`,
      [id]
    );

    await client.query("COMMIT");

    res.json({ success: true, message: "Venta eliminada correctamente" });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al eliminar venta:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

module.exports = { listItems, create, updateItem, getById, update, remove };
