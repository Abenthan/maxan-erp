function getPool(req) {
  return req.app.locals.pool;
}

async function listPagos(req, res) {
  const pool = getPool(req);
  const { cliente_id, fecha_desde, fecha_hasta, anulado } = req.query;

  try {
    let sql = "SELECT * FROM cartera.vw_pagos_resumen WHERE 1=1";
    const params = [];
    let idx = 1;

    if (cliente_id) {
      sql += ` AND cliente_id = $${idx++}`;
      params.push(cliente_id);
    }
    if (fecha_desde) {
      sql += ` AND fecha_pago >= $${idx++}`;
      params.push(fecha_desde);
    }
    if (fecha_hasta) {
      sql += ` AND fecha_pago <= $${idx++}`;
      params.push(fecha_hasta);
    }
    if (anulado !== undefined && anulado !== '') {
      sql += ` AND anulado = $${idx++}`;
      params.push(anulado === 'true');
    }

    sql += " ORDER BY fecha_pago DESC, id DESC";

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar pagos:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function getPago(req, res) {
  const pool = getPool(req);
  try {
    const { id } = req.params;
    const pagoResult = await pool.query(
      "SELECT pr.*, p.medio_pago_id, p.observaciones FROM cartera.vw_pagos_resumen pr JOIN cartera.pagos p ON p.id = pr.id WHERE pr.id = $1",
      [id]
    );
    if (pagoResult.rows.length === 0) {
      return res.status(404).json({ error: "Pago no encontrado" });
    }

    const aplicaciones = await pool.query(
      `SELECT pa.*, v.numero_completo AS factura_numero, v.fecha_emision AS factura_fecha,
              v.valor_a_pagar AS factura_valor, v.saldo_pendiente
       FROM cartera.pago_aplicaciones pa
       JOIN facturacion.ventas v ON v.id = pa.venta_id
       WHERE pa.pago_id = $1
       ORDER BY pa.id`,
      [id]
    );

    res.json({ ...pagoResult.rows[0], aplicaciones: aplicaciones.rows });
  } catch (error) {
    console.error("Error al obtener pago:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function createPago(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const { cliente_id, medio_pago_id, referencia, fecha_pago, valor_total, observaciones, aplicaciones } = req.body;

    if (!cliente_id) {
      return res.status(400).json({ error: "El cliente es obligatorio" });
    }
    if (!valor_total || valor_total <= 0) {
      return res.status(400).json({ error: "El valor total debe ser mayor a 0" });
    }
    if (!aplicaciones || aplicaciones.length === 0) {
      return res.status(400).json({ error: "Debe aplicar el pago a al menos una factura" });
    }

    await client.query("BEGIN");

    // Guardar la retención a nivel factura ANTES de validar saldos: el saldo de la
    // factura se calcula descontando la retención. Si llega `retencion` (incluso 0)
    // reemplaza la registrada; si no llega, no se toca.
    for (const app of aplicaciones) {
      if (!app.venta_id || app.retencion === undefined || app.retencion === null || app.retencion === "") continue;
      const retencion = parseFloat(app.retencion);
      if (isNaN(retencion) || retencion < 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: `Retención inválida para la factura ${app.venta_id}` });
      }
      await client.query(
        `UPDATE facturacion.ventas SET valor_retencion_fuente = $1 WHERE id = $2`,
        [retencion, app.venta_id]
      );
      await client.query("SELECT cartera.fn_recalcular_saldo($1)", [app.venta_id]);
    }

    // Validar que lo aplicado no supere el saldo real de cada factura.
    // Se agrega por venta porque la UNIQUE(pago_id, venta_id) impide duplicados.
    const porVenta = new Map();
    for (const app of aplicaciones) {
      const monto = parseFloat(app.valor_aplicado) || 0;
      if (!app.venta_id || monto <= 0) continue;
      porVenta.set(app.venta_id, (porVenta.get(app.venta_id) || 0) + monto);
    }
    for (const [ventaId, monto] of porVenta) {
      const ventaSaldo = await client.query(
        "SELECT COALESCE(saldo_pendiente, valor_a_pagar) AS saldo FROM facturacion.ventas WHERE id = $1",
        [ventaId]
      );
      if (ventaSaldo.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: `La factura ${ventaId} no existe` });
      }
      if (monto > Number(ventaSaldo.rows[0].saldo) + 0.01) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `El valor aplicado a la factura ${ventaId} supera su saldo pendiente`,
        });
      }
    }

    const pagoResult = await client.query(
      `INSERT INTO cartera.pagos (cliente_id, medio_pago_id, referencia, fecha_pago, valor_total, observaciones)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        cliente_id,
        medio_pago_id || null,
        referencia || null,
        fecha_pago || new Date(),
        valor_total,
        observaciones || null,
      ]
    );
    const pago = pagoResult.rows[0];

    let totalAplicado = 0;
    for (const app of aplicaciones) {
      if (!app.venta_id || !app.valor_aplicado || app.valor_aplicado <= 0) continue;
      totalAplicado += app.valor_aplicado;

      await client.query(
        `INSERT INTO cartera.pago_aplicaciones (pago_id, venta_id, valor_aplicado)
         VALUES ($1, $2, $3)`,
        [pago.id, app.venta_id, app.valor_aplicado]
      );
    }

    if (Math.abs(totalAplicado - valor_total) > 0.01) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: `La suma de aplicaciones (${totalAplicado}) no coincide con el valor total del pago (${valor_total})`,
      });
    }

    await client.query("COMMIT");

    const completo = await pool.query(
      "SELECT * FROM cartera.vw_pagos_resumen WHERE id = $1",
      [pago.id]
    );

    res.status(201).json(completo.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al crear pago:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function updatePago(req, res) {
  const pool = getPool(req);
  try {
    const { id } = req.params;
    const { fecha_pago, medio_pago_id, referencia, observaciones } = req.body;

    const existente = await pool.query(
      "SELECT * FROM cartera.pagos WHERE id = $1",
      [id]
    );
    if (existente.rows.length === 0) {
      return res.status(404).json({ error: "Pago no encontrado" });
    }
    if (existente.rows[0].anulado) {
      return res.status(400).json({ error: "No se puede editar un pago anulado" });
    }

    const result = await pool.query(
      `UPDATE cartera.pagos
       SET fecha_pago = $1, medio_pago_id = $2, referencia = $3, observaciones = $4, updated_at = now()
       WHERE id = $5
       RETURNING *`,
      [
        fecha_pago || existente.rows[0].fecha_pago,
        medio_pago_id || null,
        referencia !== undefined ? referencia : existente.rows[0].referencia,
        observaciones !== undefined ? observaciones : existente.rows[0].observaciones,
        id,
      ]
    );

    const completo = await pool.query(
      "SELECT * FROM cartera.vw_pagos_resumen WHERE id = $1",
      [id]
    );

    res.json(completo.rows[0]);
  } catch (error) {
    console.error("Error al actualizar pago:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function anularPago(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const { id } = req.params;

    const existente = await client.query(
      "SELECT * FROM cartera.pagos WHERE id = $1",
      [id]
    );
    if (existente.rows.length === 0) {
      return res.status(404).json({ error: "Pago no encontrado" });
    }
    if (existente.rows[0].anulado) {
      return res.status(400).json({ error: "El pago ya está anulado" });
    }
    if (existente.rows[0].es_anticipo) {
      return res.status(400).json({
        error: "Este registro es un anticipo. Anúlalo desde /cartera/anticipos/:id/anular",
      });
    }

    await client.query("BEGIN");

    const aplicaciones = await client.query(
      "SELECT * FROM cartera.pago_aplicaciones WHERE pago_id = $1",
      [id]
    );

    for (const app of aplicaciones.rows) {
      await client.query(
        "DELETE FROM cartera.pago_aplicaciones WHERE id = $1",
        [app.id]
      );
    }

    const ventasAfectadas = [...new Set(aplicaciones.rows.map((app) => app.venta_id))];
    for (const ventaId of ventasAfectadas) {
      await client.query(
        "UPDATE facturacion.ventas SET valor_retencion_fuente = 0 WHERE id = $1",
        [ventaId]
      );
      await client.query("SELECT cartera.fn_recalcular_saldo($1)", [ventaId]);
    }

    await client.query(
      "UPDATE cartera.pagos SET anulado = TRUE, observaciones = COALESCE(observaciones || ' | ', '') || 'ANULADO', updated_at = now() WHERE id = $1",
      [id]
    );

    await client.query("COMMIT");

    res.json({ success: true, message: "Pago anulado correctamente" });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al anular pago:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function listCarteraActiva(req, res) {
  const pool = getPool(req);
  const { cliente_id, estado_cartera, dias_max } = req.query;

  try {
    let sql = "SELECT * FROM cartera.vw_cartera_activa WHERE 1=1";
    const params = [];
    let idx = 1;

    if (cliente_id) {
      sql += ` AND cliente_id = $${idx++}`;
      params.push(cliente_id);
    }
    if (estado_cartera) {
      sql += ` AND estado_cartera = $${idx++}`;
      params.push(estado_cartera);
    }
    if (dias_max) {
      sql += ` AND dias_vencida <= $${idx++}`;
      params.push(parseInt(dias_max, 10));
    }

    sql += " ORDER BY dias_vencida DESC, fecha_vencimiento_pago NULLS LAST";

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar cartera activa:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function listMediosPago(req, res) {
  const pool = getPool(req);
  try {
    const result = await pool.query("SELECT * FROM cartera.medios_pago ORDER BY nombre");
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar medios de pago:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function createMedioPago(req, res) {
  const pool = getPool(req);
  const { nombre } = req.body;

  if (!nombre || !nombre.trim()) {
    return res.status(400).json({ error: "El nombre del medio de pago es obligatorio" });
  }

  try {
    const result = await pool.query(
      "INSERT INTO cartera.medios_pago (nombre) VALUES ($1) RETURNING *",
      [nombre.trim()]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "El medio de pago ya existe" });
    }
    console.error("Error al crear medio de pago:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function listClientesConDeuda(req, res) {
  const pool = getPool(req);
  try {
    const result = await pool.query(
      `SELECT t.id, t.razon_social, t.numero_documento,
              COALESCE(SUM(v.saldo_pendiente), 0) AS total_deuda,
              COUNT(v.id) AS facturas_pendientes
       FROM generales.terceros t
       JOIN facturacion.ventas v ON v.receptor_id = t.id
       WHERE v.estado NOT IN ('anulada', 'rechazada', 'pagada')
         AND COALESCE(v.saldo_pendiente, v.valor_a_pagar) > 0
       GROUP BY t.id, t.razon_social, t.numero_documento
       ORDER BY total_deuda DESC`
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar clientes con deuda:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function getFacturasPendientesCliente(req, res) {
  const pool = getPool(req);
  const { cliente_id } = req.params;

  try {
    const result = await pool.query(
      `SELECT v.id AS venta_id, v.numero_completo, v.fecha_emision,
              v.fecha_vencimiento_pago, v.valor_a_pagar,
              COALESCE(v.valor_notas_credito, 0) AS valor_notas_credito,
              (v.valor_a_pagar - COALESCE(v.valor_notas_credito, 0)) AS valor_neto,
              v.valor_retencion_fuente,
              -- base para calcular la retención en la fuente por porcentaje (antes de IVA)
              COALESCE(NULLIF(v.valor_subtotal, 0), v.valor_a_pagar) AS base_retencion,
              COALESCE(v.saldo_pendiente, v.valor_a_pagar) AS saldo_pendiente
       FROM facturacion.ventas v
       WHERE v.receptor_id = $1
         AND v.estado NOT IN ('anulada', 'rechazada', 'pagada')
         AND COALESCE(v.saldo_pendiente, v.valor_a_pagar) > 0
       ORDER BY v.fecha_vencimiento_pago NULLS LAST, v.fecha_emision`,
      [cliente_id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al obtener facturas pendientes del cliente:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function listRetenciones(req, res) {
  const pool = getPool(req);
  try {
    const result = await pool.query(
      `SELECT
         v.id AS venta_id,
         v.numero_completo,
         t.razon_social AS cliente,
         t.numero_documento AS nit_cliente,
         v.fecha_emision,
         v.valor_a_pagar,
         v.valor_retencion_fuente AS retencion_total,
         v.estado,
         v.saldo_pendiente
       FROM facturacion.ventas v
       JOIN generales.terceros t ON t.id = v.receptor_id
       WHERE v.valor_retencion_fuente > 0
       ORDER BY v.fecha_emision DESC`
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar retenciones:", error.message);
    res.status(500).json({ error: error.message });
  }
}

// ------------------------------------------------------------------
// Anticipos de clientes (cobros sin aplicar a facturas)
// ------------------------------------------------------------------

async function listAnticipos(req, res) {
  const pool = getPool(req);
  const { cliente_id, estado, fecha_desde, fecha_hasta, incluir_anulados } = req.query;

  try {
    let sql = "SELECT * FROM cartera.vw_anticipos WHERE 1=1";
    const params = [];
    let idx = 1;

    if (cliente_id) {
      sql += ` AND cliente_id = $${idx++}`;
      params.push(cliente_id);
    }
    if (estado) {
      sql += ` AND estado = $${idx++}`;
      params.push(estado);
    }
    if (fecha_desde) {
      sql += ` AND fecha_pago >= $${idx++}`;
      params.push(fecha_desde);
    }
    if (fecha_hasta) {
      sql += ` AND fecha_pago <= $${idx++}`;
      params.push(fecha_hasta);
    }
    if (!estado && incluir_anulados !== "true") {
      sql += " AND NOT anulado";
    }

    sql += " ORDER BY fecha_pago DESC, id DESC";

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al listar anticipos:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function getAnticipo(req, res) {
  const pool = getPool(req);
  try {
    const { id } = req.params;
    const anticipo = await pool.query("SELECT * FROM cartera.vw_anticipos WHERE id = $1", [id]);
    if (anticipo.rows.length === 0) {
      return res.status(404).json({ error: "Anticipo no encontrado" });
    }

    const aplicaciones = await pool.query(
      `SELECT pa.id, pa.venta_id, pa.valor_aplicado, pa.created_at,
              v.numero_completo AS factura_numero, v.fecha_emision AS factura_fecha,
              v.valor_a_pagar,
              COALESCE(v.valor_notas_credito, 0) AS valor_notas_credito,
              COALESCE(v.saldo_pendiente, v.valor_a_pagar) AS saldo_pendiente,
              v.estado
         FROM cartera.pago_aplicaciones pa
         JOIN facturacion.ventas v ON v.id = pa.venta_id
        WHERE pa.pago_id = $1
        ORDER BY pa.id`,
      [id]
    );

    res.json({ ...anticipo.rows[0], aplicaciones: aplicaciones.rows });
  } catch (error) {
    console.error("Error al obtener anticipo:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function createAnticipo(req, res) {
  const pool = getPool(req);
  const { cliente_id, medio_pago_id, referencia, fecha_pago, valor_total, observaciones } = req.body;
  const valor = Number(valor_total);

  if (!cliente_id) {
    return res.status(400).json({ error: "El cliente es obligatorio" });
  }
  if (!Number.isFinite(valor) || valor <= 0) {
    return res.status(400).json({ error: "El valor del anticipo debe ser mayor a 0" });
  }

  try {
    const tercero = await pool.query(
      "SELECT id, es_cliente FROM generales.terceros WHERE id = $1",
      [cliente_id]
    );
    if (tercero.rows.length === 0) {
      return res.status(400).json({ error: "El cliente no existe" });
    }
    if (!tercero.rows[0].es_cliente) {
      return res.status(400).json({ error: "El anticipo solo puede registrarse para clientes" });
    }

    const result = await pool.query(
      `INSERT INTO cartera.pagos
         (cliente_id, medio_pago_id, referencia, fecha_pago, valor_total, observaciones, es_anticipo)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id`,
      [
        cliente_id,
        medio_pago_id || null,
        referencia || null,
        fecha_pago || new Date(),
        valor,
        observaciones || null,
      ]
    );

    const creado = await pool.query("SELECT * FROM cartera.vw_anticipos WHERE id = $1", [result.rows[0].id]);
    res.status(201).json(creado.rows[0]);
  } catch (error) {
    if (error.code === "23503") {
      return res.status(400).json({ error: "El cliente o el medio de pago no existen" });
    }
    console.error("Error al crear anticipo:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function aplicarAnticipo(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const { id } = req.params;
    const { aplicaciones } = req.body;

    if (!Array.isArray(aplicaciones) || aplicaciones.length === 0) {
      return res.status(400).json({ error: "Debe indicar al menos una factura a aplicar" });
    }

    // Agregar montos por factura (UNIQUE(pago_id, venta_id) lo exige).
    const porVenta = new Map();
    for (const app of aplicaciones) {
      const ventaId = parseInt(app.venta_id, 10);
      const monto = Number(app.valor_aplicado);
      if (!ventaId || !Number.isFinite(monto) || monto <= 0) {
        return res.status(400).json({ error: "Cada aplicación requiere venta_id y valor_aplicado > 0" });
      }
      porVenta.set(ventaId, (porVenta.get(ventaId) || 0) + monto);
    }

    await client.query("BEGIN");

    const pagoRes = await client.query(
      "SELECT * FROM cartera.pagos WHERE id = $1 AND es_anticipo FOR UPDATE",
      [id]
    );
    if (pagoRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Anticipo no encontrado" });
    }
    const pago = pagoRes.rows[0];
    if (pago.anulado) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "El anticipo está anulado" });
    }

    const aplicadoRes = await client.query(
      "SELECT COALESCE(SUM(valor_aplicado), 0) AS aplicado FROM cartera.pago_aplicaciones WHERE pago_id = $1",
      [id]
    );
    const disponible = Number(pago.valor_total) - Number(aplicadoRes.rows[0].aplicado);
    let totalNuevo = 0;
    for (const monto of porVenta.values()) totalNuevo += monto;

    if (totalNuevo > disponible + 0.01) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: `El anticipo solo tiene ${disponible.toFixed(2)} disponible`,
      });
    }

    for (const [ventaId, monto] of porVenta) {
      const ventaRes = await client.query(
        `SELECT id, receptor_id, estado,
                COALESCE(saldo_pendiente, valor_a_pagar) AS saldo_pendiente
           FROM facturacion.ventas
          WHERE id = $1
          FOR UPDATE`,
        [ventaId]
      );
      if (ventaRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: `La factura ${ventaId} no existe` });
      }
      const venta = ventaRes.rows[0];

      if (Number(venta.receptor_id) !== Number(pago.cliente_id)) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: `La factura ${ventaId} no pertenece al cliente del anticipo` });
      }
      if (["anulada", "rechazada"].includes(venta.estado)) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: `La factura ${ventaId} está ${venta.estado}` });
      }

      const saldo = Number(venta.saldo_pendiente);
      if (saldo <= 0.01) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: `La factura ${ventaId} ya está pagada` });
      }
      if (monto > saldo + 0.01) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: `El valor a aplicar supera el saldo de la factura ${ventaId}` });
      }
    }

    for (const [ventaId, monto] of porVenta) {
      const existente = await client.query(
        "SELECT id FROM cartera.pago_aplicaciones WHERE pago_id = $1 AND venta_id = $2",
        [id, ventaId]
      );
      if (existente.rows.length > 0) {
        await client.query(
          "UPDATE cartera.pago_aplicaciones SET valor_aplicado = valor_aplicado + $1 WHERE id = $2",
          [monto, existente.rows[0].id]
        );
        await client.query("SELECT cartera.fn_recalcular_saldo($1)", [ventaId]);
      } else {
        await client.query(
          "INSERT INTO cartera.pago_aplicaciones (pago_id, venta_id, valor_aplicado) VALUES ($1, $2, $3)",
          [id, ventaId, monto]
        );
      }
    }

    await client.query("COMMIT");

    const actualizado = await pool.query("SELECT * FROM cartera.vw_anticipos WHERE id = $1", [id]);
    res.json(actualizado.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al aplicar anticipo:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function desaplicarAnticipo(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const { id, aplicacion_id } = req.params;
    await client.query("BEGIN");

    const pagoRes = await client.query(
      "SELECT id, es_anticipo FROM cartera.pagos WHERE id = $1 FOR UPDATE",
      [id]
    );
    if (pagoRes.rows.length === 0 || !pagoRes.rows[0].es_anticipo) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Anticipo no encontrado" });
    }

    const borrada = await client.query(
      "DELETE FROM cartera.pago_aplicaciones WHERE id = $1 AND pago_id = $2 RETURNING venta_id",
      [aplicacion_id, id]
    );
    if (borrada.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Aplicación no encontrada" });
    }

    await client.query("SELECT cartera.fn_recalcular_saldo($1)", [borrada.rows[0].venta_id]);
    await client.query("COMMIT");

    res.json({ success: true, message: "Aplicación revertida" });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al desaplicar anticipo:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function anularAnticipo(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const { id } = req.params;
    await client.query("BEGIN");

    const pagoRes = await client.query(
      "SELECT * FROM cartera.pagos WHERE id = $1 AND es_anticipo FOR UPDATE",
      [id]
    );
    if (pagoRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Anticipo no encontrado" });
    }
    if (pagoRes.rows[0].anulado) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "El anticipo ya está anulado" });
    }

    const aplicaciones = await client.query(
      "SELECT COUNT(*)::int AS total FROM cartera.pago_aplicaciones WHERE pago_id = $1",
      [id]
    );
    if (aplicaciones.rows[0].total > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "El anticipo tiene aplicaciones. Desaplícalas antes de anularlo.",
      });
    }

    await client.query(
      "UPDATE cartera.pagos SET anulado = TRUE, observaciones = COALESCE(observaciones || ' | ', '') || 'ANULADO', updated_at = now() WHERE id = $1",
      [id]
    );
    await client.query("COMMIT");

    res.json({ success: true, message: "Anticipo anulado correctamente" });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al anular anticipo:", error.message);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

// Ingresos = dinero recibido de clientes (pagos y anticipos no anulados), por fecha de pago.
// El resumen cubre todo el periodo; la búsqueda (q) solo filtra la lista.
async function listIngresos(req, res) {
  const pool = getPool(req);
  const { desde, hasta, q } = req.query;
  try {
    const params = [];
    let where = "WHERE NOT p.anulado";
    if (desde) { params.push(desde); where += ` AND p.fecha_pago >= $${params.length}::date`; }
    if (hasta) { params.push(hasta); where += ` AND p.fecha_pago <= $${params.length}::date`; }

    const listaParams = [...params];
    let listaWhere = where;
    if (q) {
      listaParams.push(q);
      const n = listaParams.length;
      listaWhere += ` AND (t.razon_social ILIKE '%' || $${n} || '%' OR t.numero_documento ILIKE '%' || $${n} || '%' OR p.referencia ILIKE '%' || $${n} || '%')`;
    }

    // Se lee cartera.pagos directamente con LEFT JOIN: un pago cuenta como ingreso
    // aunque su tercero no exista (vw_pagos_resumen usa JOIN y lo descartaría).
    const FROM = `FROM cartera.pagos p
         LEFT JOIN generales.terceros t ON t.id = p.cliente_id
         LEFT JOIN cartera.medios_pago mp ON mp.id = p.medio_pago_id
         LEFT JOIN (SELECT pago_id, COUNT(*) AS facturas_aplicadas, SUM(valor_aplicado) AS total_aplicado
                    FROM cartera.pago_aplicaciones GROUP BY pago_id) pa ON pa.pago_id = p.id`;

    const [resumenRes, medioRes, listaRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS cantidad,
                COUNT(DISTINCT p.cliente_id)::int AS clientes,
                COALESCE(SUM(p.valor_total), 0)::numeric AS total,
                COALESCE(SUM(p.valor_total) FILTER (WHERE NOT p.es_anticipo), 0)::numeric AS total_pagos,
                COALESCE(SUM(p.valor_total) FILTER (WHERE p.es_anticipo), 0)::numeric AS total_anticipos
         ${FROM} ${where}`,
        params
      ),
      pool.query(
        `SELECT COALESCE(mp.nombre, 'Sin medio') AS medio_pago, COUNT(*)::int AS cantidad,
                COALESCE(SUM(p.valor_total), 0)::numeric AS total
         ${FROM} ${where}
         GROUP BY 1 ORDER BY total DESC`,
        params
      ),
      pool.query(
        `SELECT p.id, p.fecha_pago::text, p.cliente_id,
                COALESCE(t.razon_social, 'Tercero #' || p.cliente_id) AS cliente,
                t.numero_documento AS nit_cliente, mp.nombre AS medio_pago, p.referencia,
                p.valor_total,
                COALESCE(pa.total_aplicado, 0) AS total_aplicado,
                GREATEST(p.valor_total - COALESCE(pa.total_aplicado, 0), 0) AS sin_aplicar,
                COALESCE(pa.facturas_aplicadas, 0)::int AS facturas_aplicadas,
                p.es_anticipo
         ${FROM} ${listaWhere}
         ORDER BY p.fecha_pago DESC, p.id DESC
         LIMIT 1000`,
        listaParams
      ),
    ]);
    const r = resumenRes.rows[0];
    res.json({
      resumen: {
        cantidad: r.cantidad,
        clientes: r.clientes,
        total: parseFloat(r.total),
        total_pagos: parseFloat(r.total_pagos),
        total_anticipos: parseFloat(r.total_anticipos),
        por_medio: medioRes.rows.map((m) => ({ ...m, total: parseFloat(m.total) })),
      },
      ingresos: listaRes.rows,
    });
  } catch (error) {
    console.error("Error al listar ingresos:", error.message);
    res.status(500).json({ error: error.message });
  }
}

module.exports = {
  listIngresos,
  listPagos,
  getPago,
  createPago,
  updatePago,
  anularPago,
  listCarteraActiva,
  listMediosPago,
  createMedioPago,
  listClientesConDeuda,
  getFacturasPendientesCliente,
  listRetenciones,
  listAnticipos,
  getAnticipo,
  createAnticipo,
  aplicarAnticipo,
  desaplicarAnticipo,
  anularAnticipo,
};
