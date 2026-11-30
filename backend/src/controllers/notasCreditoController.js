const { parseCreditNoteXML } = require("../services/xmlParser");

function getPool(req) {
  return req.app.locals.pool;
}

async function upsertTercero(client, tercero, extra = {}) {
  const { es_cliente, es_proveedor } = extra;
  const q = `
    INSERT INTO generales.terceros
      (tipo_documento, numero_documento, digito_verificacion, tipo_persona,
       razon_social, direccion, codigo_ciudad, ciudad, departamento, pais,
       telefono, email, es_cliente, es_proveedor)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT (tipo_documento, numero_documento)
    DO UPDATE SET
      razon_social = EXCLUDED.razon_social,
      direccion = EXCLUDED.direccion,
      ciudad = EXCLUDED.ciudad,
      departamento = EXCLUDED.departamento,
      email = EXCLUDED.email,
      telefono = EXCLUDED.telefono,
      es_cliente = CASE WHEN EXCLUDED.es_cliente THEN true ELSE generales.terceros.es_cliente END,
      es_proveedor = CASE WHEN EXCLUDED.es_proveedor THEN true ELSE generales.terceros.es_proveedor END,
      updated_at = now()
    RETURNING id`;
  const vals = [
    tercero.tipo_documento || "31",
    tercero.numero_documento,
    tercero.digito_verificacion || null,
    tercero.tipo_persona || null,
    tercero.razon_social,
    tercero.direccion || null,
    tercero.codigo_ciudad || null,
    tercero.ciudad || null,
    tercero.departamento || null,
    tercero.pais || "CO",
    tercero.telefono || null,
    tercero.email || null,
    !!es_cliente,
    !!es_proveedor,
  ];
  const result = await client.query(q, vals);
  return result.rows[0].id;
}

function validarXml(data) {
  if (!data || typeof data !== "object") {
    throw new Error("No se pudo interpretar la nota crédito");
  }
  if (!data.emisor || !data.emisor.razon_social) {
    throw new Error("El XML no contiene el emisor de la nota crédito");
  }
  if (!data.receptor || !data.receptor.razon_social) {
    throw new Error("El XML no contiene el receptor de la nota crédito");
  }
  if (!data.emisor.numero_documento || !data.receptor.numero_documento) {
    throw new Error("El XML no contiene la identificación del emisor o del receptor");
  }
  if (!data.numero) {
    throw new Error("El XML no contiene el número de la nota crédito");
  }
  if (!data.fecha_emision) {
    throw new Error("El XML no contiene la fecha de emisión");
  }
  if (!Number.isFinite(Number(data.valor_total)) || Number(data.valor_total) <= 0) {
    throw new Error("El total de la nota crédito debe ser mayor que cero");
  }
  if (!Array.isArray(data.items) || data.items.length === 0) {
    throw new Error("La nota crédito no contiene ítems");
  }
}

async function resolverFacturaCompra(client, data) {
  if (data.ref_factura_cude) {
    const r = await client.query(
      `SELECT * FROM compras.facturas_compra
       WHERE codigo_unico_documento = $1 LIMIT 1`,
      [data.ref_factura_cude]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  if (data.ref_factura_numero) {
    const r = await client.query(
      `SELECT f.*
       FROM compras.facturas_compra f
       JOIN generales.terceros t ON t.id = f.proveedor_id
       WHERE f.numero_completo = $1
         AND t.numero_documento = $2
       ORDER BY f.fecha_emision DESC, f.id DESC LIMIT 1`,
      [data.ref_factura_numero, data.emisor.numero_documento]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  return null;
}

async function resolverFacturaVenta(client, data) {
  if (data.ref_factura_cude) {
    const r = await client.query(
      `SELECT * FROM facturacion.ventas WHERE cufe = $1 LIMIT 1`,
      [data.ref_factura_cude]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  if (data.ref_factura_numero) {
    const r = await client.query(
      `SELECT v.*
       FROM facturacion.ventas v
       JOIN generales.terceros t ON t.id = v.receptor_id
       WHERE v.numero_completo = $1
         AND t.numero_documento = $2
       ORDER BY v.fecha_emision DESC, v.id DESC LIMIT 1`,
      [data.ref_factura_numero, data.receptor.numero_documento]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  return null;
}

async function resolverProducto(client, item) {
  if (item.codigo_producto) {
    const r = await client.query(
      `SELECT * FROM inventario.productos
       WHERE upper(codigo) = upper($1) LIMIT 1`,
      [String(item.codigo_producto).trim()]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  if (item.descripcion) {
    const r = await client.query(
      `SELECT * FROM inventario.productos
       WHERE lower(trim(nombre)) = lower(trim($1)) LIMIT 1`,
      [item.descripcion]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  return null;
}

async function resolverVentaItem(client, ventaId, item) {
  if (!ventaId) return null;

  let r = await client.query(
    `SELECT * FROM facturacion.ventas_items
     WHERE venta_id = $1 AND numero_linea = $2 LIMIT 1`,
    [ventaId, item.numero_linea]
  );
  if (r.rows.length > 0) return r.rows[0];

  if (item.codigo_producto) {
    r = await client.query(
      `SELECT * FROM facturacion.ventas_items
       WHERE venta_id = $1
         AND upper(codigo_producto) = upper($2)
         AND abs(valor_linea - $3) < 0.01
       ORDER BY numero_linea LIMIT 1`,
      [ventaId, String(item.codigo_producto).trim(), item.valor_linea || 0]
    );
    if (r.rows.length > 0) return r.rows[0];
  }

  return null;
}

function advertenciaTotales(data) {
  const items = data.items.reduce((sum, item) => sum + Number(item.valor_linea || 0), 0);
  const impuestos = (data.impuestos || []).reduce((sum, imp) => sum + Number(imp.valor || 0), 0);
  const total = Number(data.valor_total || 0);
  if (Math.abs(items + impuestos - total) > 1) {
    return `La suma de ítems + impuestos (${(items + impuestos).toFixed(2)}) no coincide con el total del XML (${total.toFixed(2)}).`;
  }
  return null;
}

function validarFacturaAplicable(factura, data) {
  if (!factura) return;

  if (["anulada", "rechazada"].includes(factura.estado)) {
    throw new Error("La factura referenciada está anulada o rechazada; no se puede aplicar la nota crédito");
  }

  const totalNc = Number(factura.valor_notas_credito || 0) + Number(data.valor_total || 0);
  if (totalNc > Number(factura.valor_a_pagar || 0) + 1) {
    throw new Error(
      `La factura quedaría sobre-acreditada: valor factura ${Number(factura.valor_a_pagar).toFixed(2)}, ` +
      `notas crédito existentes ${Number(factura.valor_notas_credito || 0).toFixed(2)}, ` +
      `nueva nota ${Number(data.valor_total).toFixed(2)}`
    );
  }
}

async function construirPreview(req, res, tipo) {
  if (!req.file) {
    return res.status(400).json({ error: "Debes enviar un archivo XML en el campo 'archivo'" });
  }

  try {
    const data = parseCreditNoteXML(req.file.buffer.toString("utf8"));
    validarXml(data);

    const pool = getPool(req);
    const factura = tipo === "compra"
      ? await resolverFacturaCompra(pool, data)
      : await resolverFacturaVenta(pool, data);

    if (tipo === "venta" && factura && !factura.cufe) {
      return res.status(400).json({
        error: "Las ventas manuales no admiten notas crédito. Usa la opción Eliminar venta.",
      });
    }

    const advertencias = [];
    if (!factura) {
      advertencias.push(
        `La factura ${data.ref_factura_numero || data.ref_factura_cude || "referenciada"} no está registrada. ` +
        "La nota se guardará como SIN APLICAR hasta vincularla manualmente."
      );
    }

    const items = [];
    for (const item of data.items) {
      const producto = await resolverProducto(pool, item);
      const ventaItem = tipo === "venta"
        ? await resolverVentaItem(pool, factura && factura.id, item)
        : null;

      if (!producto && tipo === "compra") {
        advertencias.push(
          `El ítem ${item.numero_linea} (${item.codigo_producto || item.descripcion}) no coincide con un producto ` +
          "del inventario; el gasto se registrará como Operacional y no afectará stock."
        );
      }
      if (tipo === "venta" && !ventaItem) {
        advertencias.push(
          `El ítem ${item.numero_linea} no coincide con una línea de la factura; afectará cartera e ingreso, ` +
          "pero no la utilidad por línea."
        );
      }

      items.push({
        ...item,
        producto_id: (ventaItem && ventaItem.producto_id) || (producto && producto.id) || null,
        producto: producto ? { id: producto.id, codigo: producto.codigo, nombre: producto.nombre } : null,
        venta_item_id: ventaItem ? ventaItem.id : null,
      });
    }

    const warningTotales = advertenciaTotales(data);
    if (warningTotales) advertencias.push(warningTotales);

    if (factura) {
      try {
        validarFacturaAplicable(factura, data);
      } catch (error) {
        advertencias.push(error.message);
      }
    }

    return res.json({
      success: true,
      tipo,
      data: {
        ...data,
        items,
        factura_resuelta: factura
          ? {
              id: factura.id,
              numero_completo: factura.numero_completo,
              valor_a_pagar: factura.valor_a_pagar,
              valor_notas_credito: factura.valor_notas_credito || 0,
              estado: factura.estado,
            }
          : null,
        estado_sugerido: factura ? "aplicada" : "sin_aplicar",
        advertencias,
      },
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

async function parsearCompra(req, res) {
  return construirPreview(req, res, "compra");
}

async function parsearVenta(req, res) {
  return construirPreview(req, res, "venta");
}

async function crearCompra(req, res) {
  if (!req.file) {
    return res.status(400).json({ error: "Debes enviar un archivo XML en el campo 'archivo'" });
  }

  const pool = getPool(req);
  const client = await pool.connect();
  const xmlString = req.file.buffer.toString("utf8");

  try {
    const data = parseCreditNoteXML(xmlString);
    validarXml(data);

    await client.query("BEGIN");

    const factura = await resolverFacturaCompra(client, data);
    if (factura) validarFacturaAplicable(factura, data);

    const proveedorId = await upsertTercero(client, data.emisor, {
      es_proveedor: true,
      es_cliente: false,
    });
    const receptorId = await upsertTercero(client, data.receptor, {
      es_proveedor: false,
      es_cliente: false,
    });

    const result = await client.query(
      `INSERT INTO compras.notas_credito_compra
         (factura_compra_id, proveedor_id, receptor_id, numero, cude, tipo_nota_code,
          fecha_emision, hora_emision, moneda, motivo, response_code, response_description,
          ref_factura_numero, ref_factura_cude, valor_subtotal, valor_impuestos,
          valor_total, estado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       RETURNING id`,
      [
        factura ? factura.id : null,
        proveedorId,
        receptorId,
        data.numero,
        data.cude || null,
        data.tipo_nota_code || "91",
        data.fecha_emision,
        data.hora_emision || null,
        data.moneda || "COP",
        data.motivo || null,
        data.response_code || null,
        data.response_description || null,
        data.ref_factura_numero || null,
        data.ref_factura_cude || null,
        data.valor_subtotal || 0,
        data.valor_total_impuestos || 0,
        data.valor_total,
        factura ? "aplicada" : "sin_aplicar",
      ]
    );

    const notaId = result.rows[0].id;
    const gastosGenerados = [];

    for (const item of data.items) {
      const producto = await resolverProducto(client, item);
      let gastoId = null;

      if (factura) {
        const gasto = await client.query(
          `INSERT INTO gastos.gastos
             (factura_compra_id, proveedor_id, descripcion, codigo_producto,
              clasificacion, cantidad, valor_unitario, valor_total, fecha, producto_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING id`,
          [
            factura.id,
            proveedorId,
            `[NC ${data.numero}] ${item.descripcion || "Sin descripción"}`,
            item.codigo_producto || null,
            producto ? "Suministros" : "Operacional",
            -(Number(item.cantidad) || 1),
            Number(item.valor_unitario) || 0,
            -(Number(item.valor_linea) || 0),
            data.fecha_emision,
            producto ? producto.id : null,
          ]
        );
        gastoId = gasto.rows[0].id;
        gastosGenerados.push(gastoId);
      }

      await client.query(
        `INSERT INTO compras.notas_credito_compra_items
           (nota_credito_id, numero_linea, descripcion, codigo_producto,
            cantidad, unidad_medida, valor_unitario, valor_linea, producto_id, gasto_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          notaId,
          item.numero_linea,
          item.descripcion || null,
          item.codigo_producto || null,
          Number(item.cantidad) || 0,
          item.unidad_medida || "UND",
          Number(item.valor_unitario) || 0,
          Number(item.valor_linea) || 0,
          producto ? producto.id : null,
          gastoId,
        ]
      );
    }

    for (const imp of data.impuestos || []) {
      await client.query(
        `INSERT INTO compras.notas_credito_compra_impuestos
           (nota_credito_id, tipo_impuesto, nombre_impuesto, porcentaje, base_gravable, valor)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          notaId,
          imp.tipo_impuesto || null,
          imp.nombre_impuesto || null,
          imp.porcentaje || 0,
          imp.base_gravable || 0,
          imp.valor || 0,
        ]
      );
    }

    if (factura) {
      const subtotalTotal = data.items.reduce((sum, item) => sum + Number(item.valor_linea || 0), 0);
      for (const item of data.items) {
        for (const imp of data.impuestos || []) {
          const valor = Number(imp.valor || 0);
          if (valor <= 0 || subtotalTotal <= 0) continue;

          const itemImpValor = Number((valor * (Number(item.valor_linea || 0) / subtotalTotal)).toFixed(2));
          if (itemImpValor <= 0) continue;

          const gasto = await client.query(
            `INSERT INTO gastos.gastos
               (factura_compra_id, proveedor_id, descripcion, codigo_producto,
                clasificacion, cantidad, valor_unitario, valor_total, fecha, producto_id)
             VALUES ($1,$2,$3,NULL,'Operacional',1,$4,$5,$6,NULL)
             RETURNING id`,
            [
              factura.id,
              proveedorId,
              `[NC ${data.numero}] ${(imp.nombre_impuesto || `Impuesto ${imp.tipo_impuesto || ""}`).toLowerCase()} ` +
              `${item.numero_linea} (${imp.porcentaje || 0}%)`,
              -itemImpValor,
              -itemImpValor,
              data.fecha_emision,
            ]
          );
          gastosGenerados.push(gasto.rows[0].id);
        }
      }
    }

    await client.query(
      `UPDATE compras.notas_credito_compra SET gastos_generados = $1::integer[] WHERE id = $2`,
      [gastosGenerados, notaId]
    );

    await client.query(
      `INSERT INTO compras.notas_credito_compra_archivos
         (nota_credito_id, tipo_archivo, nombre_archivo, contenido_xml)
       VALUES ($1, 'xml_nota_credito', $2, $3)`,
      [notaId, req.file.originalname, xmlString]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      nota_credito_id: notaId,
      estado: factura ? "aplicada" : "sin_aplicar",
      factura_compra_id: factura ? factura.id : null,
      gastos_creados: gastosGenerados.length,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return res.status(409).json({ error: "Esta nota crédito ya está registrada (CUDE duplicado)" });
    }
    console.error("Error al crear nota crédito de compra:", error.message);
    const status = /sobre-acreditada|anulada|rechazada/i.test(error.message) ? 409 : 400;
    return res.status(status).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function crearVenta(req, res) {
  if (!req.file) {
    return res.status(400).json({ error: "Debes enviar un archivo XML en el campo 'archivo'" });
  }

  const pool = getPool(req);
  const client = await pool.connect();
  const xmlString = req.file.buffer.toString("utf8");

  try {
    const data = parseCreditNoteXML(xmlString);
    validarXml(data);

    await client.query("BEGIN");

    const factura = await resolverFacturaVenta(client, data);
    if (factura && !factura.cufe) {
      throw new Error("Las ventas manuales no admiten notas crédito. Usa la opción Eliminar venta.");
    }
    if (factura) validarFacturaAplicable(factura, data);

    const emisorId = await upsertTercero(client, data.emisor, {
      es_proveedor: false,
      es_cliente: false,
    });
    const receptorId = await upsertTercero(client, data.receptor, {
      es_proveedor: false,
      es_cliente: true,
    });

    const result = await client.query(
      `INSERT INTO facturacion.notas_credito_venta
         (venta_id, emisor_id, receptor_id, numero, cude, tipo_nota_code,
          fecha_emision, hora_emision, moneda, motivo, response_code, response_description,
          ref_factura_numero, ref_factura_cude, valor_subtotal, valor_impuestos,
          valor_total, estado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       RETURNING id`,
      [
        factura ? factura.id : null,
        emisorId,
        receptorId,
        data.numero,
        data.cude || null,
        data.tipo_nota_code || "91",
        data.fecha_emision,
        data.hora_emision || null,
        data.moneda || "COP",
        data.motivo || null,
        data.response_code || null,
        data.response_description || null,
        data.ref_factura_numero || null,
        data.ref_factura_cude || null,
        data.valor_subtotal || 0,
        data.valor_total_impuestos || 0,
        data.valor_total,
        factura ? "aplicada" : "sin_aplicar",
      ]
    );

    const notaId = result.rows[0].id;

    for (const item of data.items) {
      const ventaItem = await resolverVentaItem(client, factura && factura.id, item);
      const producto = ventaItem && ventaItem.producto_id
        ? { id: ventaItem.producto_id }
        : await resolverProducto(client, item);

      await client.query(
        `INSERT INTO facturacion.notas_credito_venta_items
           (nota_credito_id, venta_item_id, numero_linea, descripcion, codigo_producto,
            cantidad, unidad_medida, valor_unitario, valor_linea, producto_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          notaId,
          ventaItem ? ventaItem.id : null,
          item.numero_linea,
          item.descripcion || null,
          item.codigo_producto || null,
          Number(item.cantidad) || 0,
          item.unidad_medida || "UND",
          Number(item.valor_unitario) || 0,
          Number(item.valor_linea) || 0,
          producto ? producto.id : null,
        ]
      );
    }

    for (const imp of data.impuestos || []) {
      await client.query(
        `INSERT INTO facturacion.notas_credito_venta_impuestos
           (nota_credito_id, tipo_impuesto, nombre_impuesto, porcentaje, base_gravable, valor)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          notaId,
          imp.tipo_impuesto || null,
          imp.nombre_impuesto || null,
          imp.porcentaje || 0,
          imp.base_gravable || 0,
          imp.valor || 0,
        ]
      );
    }

    await client.query(
      `INSERT INTO facturacion.notas_credito_venta_archivos
         (nota_credito_id, tipo_archivo, nombre_archivo, contenido_xml)
       VALUES ($1, 'xml_nota_credito', $2, $3)`,
      [notaId, req.file.originalname, xmlString]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      nota_credito_id: notaId,
      estado: factura ? "aplicada" : "sin_aplicar",
      venta_id: factura ? factura.id : null,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return res.status(409).json({ error: "Esta nota crédito ya está registrada (CUDE duplicado)" });
    }
    console.error("Error al crear nota crédito de venta:", error.message);
    const status = /sobre-acreditada|anulada|rechazada/i.test(error.message) ? 409 : 400;
    return res.status(status).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function aplicarGastosCompra(client, nota, data, factura, proveedorId) {
  const gastosGenerados = [];

  for (const item of data.items) {
    const producto = await resolverProducto(client, item);
    const gasto = await client.query(
      `INSERT INTO gastos.gastos
         (factura_compra_id, proveedor_id, descripcion, codigo_producto,
          clasificacion, cantidad, valor_unitario, valor_total, fecha, producto_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id`,
      [
        factura.id,
        proveedorId,
        `[NC ${nota.numero}] ${item.descripcion || "Sin descripción"}`,
        item.codigo_producto || null,
        producto ? "Suministros" : "Operacional",
        -(Number(item.cantidad) || 1),
        Number(item.valor_unitario) || 0,
        -(Number(item.valor_linea) || 0),
        data.fecha_emision,
        producto ? producto.id : null,
      ]
    );
    const gastoId = gasto.rows[0].id;
    gastosGenerados.push(gastoId);

    await client.query(
      `UPDATE compras.notas_credito_compra_items
       SET producto_id = $1, gasto_id = $2
       WHERE nota_credito_id = $3 AND numero_linea = $4`,
      [producto ? producto.id : null, gastoId, nota.id, item.numero_linea]
    );
  }

  const subtotalTotal = data.items.reduce((sum, item) => sum + Number(item.valor_linea || 0), 0);
  for (const item of data.items) {
    for (const imp of data.impuestos || []) {
      const valor = Number(imp.valor || 0);
      if (valor <= 0 || subtotalTotal <= 0) continue;

      const itemImpValor = Number((valor * (Number(item.valor_linea || 0) / subtotalTotal)).toFixed(2));
      if (itemImpValor <= 0) continue;

      const gasto = await client.query(
        `INSERT INTO gastos.gastos
           (factura_compra_id, proveedor_id, descripcion, codigo_producto,
            clasificacion, cantidad, valor_unitario, valor_total, fecha, producto_id)
         VALUES ($1,$2,$3,NULL,'Operacional',1,$4,$5,$6,NULL)
         RETURNING id`,
        [
          factura.id,
          proveedorId,
          `[NC ${nota.numero}] ${(imp.nombre_impuesto || `Impuesto ${imp.tipo_impuesto || ""}`).toLowerCase()} ` +
          `${item.numero_linea} (${imp.porcentaje || 0}%)`,
          -itemImpValor,
          -itemImpValor,
          data.fecha_emision,
        ]
      );
      gastosGenerados.push(gasto.rows[0].id);
    }
  }

  await client.query(
    `UPDATE compras.notas_credito_compra SET gastos_generados = $1::integer[] WHERE id = $2`,
    [gastosGenerados, nota.id]
  );

  return gastosGenerados;
}

async function vincularCompra(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();
  const { id } = req.params;
  const { factura_compra_id } = req.body;

  try {
    if (!factura_compra_id) {
      return res.status(400).json({ error: "Debes indicar la factura de compra" });
    }

    await client.query("BEGIN");

    const notaResult = await client.query(
      `SELECT * FROM compras.notas_credito_compra WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (notaResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Nota crédito no encontrada" });
    }
    const nota = notaResult.rows[0];
    if (nota.estado !== "sin_aplicar") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "La nota crédito no está pendiente de vincular" });
    }

    const facturaResult = await client.query(
      `SELECT * FROM compras.facturas_compra WHERE id = $1 FOR UPDATE`,
      [factura_compra_id]
    );
    if (facturaResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Factura de compra no encontrada" });
    }
    const factura = facturaResult.rows[0];
    validarFacturaAplicable(factura, { valor_total: nota.valor_total });

    const itemsResult = await client.query(
      `SELECT * FROM compras.notas_credito_compra_items
       WHERE nota_credito_id = $1 ORDER BY numero_linea`,
      [id]
    );
    const impuestosResult = await client.query(
      `SELECT * FROM compras.notas_credito_compra_impuestos WHERE nota_credito_id = $1`,
      [id]
    );

    const data = {
      fecha_emision: nota.fecha_emision,
      items: itemsResult.rows,
      impuestos: impuestosResult.rows,
    };

    await client.query(
      `UPDATE compras.notas_credito_compra
       SET factura_compra_id = $1, estado = 'aplicada'
       WHERE id = $2`,
      [factura.id, id]
    );

    const gastos = await aplicarGastosCompra(
      client,
      nota,
      data,
      factura,
      nota.proveedor_id
    );

    await client.query("COMMIT");
    return res.json({ success: true, gastos_creados: gastos.length });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al vincular nota crédito de compra:", error.message);
    return res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function vincularVenta(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();
  const { id } = req.params;
  const { venta_id } = req.body;

  try {
    if (!venta_id) {
      return res.status(400).json({ error: "Debes indicar la factura de venta" });
    }

    await client.query("BEGIN");

    const notaResult = await client.query(
      `SELECT * FROM facturacion.notas_credito_venta WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (notaResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Nota crédito no encontrada" });
    }
    const nota = notaResult.rows[0];
    if (nota.estado !== "sin_aplicar") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "La nota crédito no está pendiente de vincular" });
    }

    const facturaResult = await client.query(
      `SELECT * FROM facturacion.ventas WHERE id = $1 FOR UPDATE`,
      [venta_id]
    );
    if (facturaResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Factura de venta no encontrada" });
    }
    const factura = facturaResult.rows[0];
    if (!factura.cufe) {
      throw new Error("Las ventas manuales no admiten notas crédito. Usa la opción Eliminar venta.");
    }
    validarFacturaAplicable(factura, { valor_total: nota.valor_total });

    const itemsResult = await client.query(
      `SELECT * FROM facturacion.notas_credito_venta_items
       WHERE nota_credito_id = $1 ORDER BY numero_linea`,
      [id]
    );

    for (const item of itemsResult.rows) {
      const ventaItem = await resolverVentaItem(client, factura.id, item);
      const producto = ventaItem && ventaItem.producto_id
        ? { id: ventaItem.producto_id }
        : await resolverProducto(client, item);

      await client.query(
        `UPDATE facturacion.notas_credito_venta_items
         SET venta_item_id = $1, producto_id = $2 WHERE id = $3`,
        [ventaItem ? ventaItem.id : null, producto ? producto.id : null, item.id]
      );
    }

    await client.query(
      `UPDATE facturacion.notas_credito_venta SET venta_id = $1, estado = 'aplicada' WHERE id = $2`,
      [factura.id, id]
    );

    await client.query("COMMIT");
    return res.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al vincular nota crédito de venta:", error.message);
    return res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function anularCompra(req, res) {
  const pool = getPool(req);
  const client = await pool.connect();
  const { id } = req.params;

  try {
    await client.query("BEGIN");

    const notaResult = await client.query(
      `SELECT * FROM compras.notas_credito_compra WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (notaResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Nota crédito no encontrada" });
    }
    const nota = notaResult.rows[0];
    if (nota.estado === "anulada") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "La nota crédito ya está anulada" });
    }

    if (nota.gastos_generados && nota.gastos_generados.length > 0) {
      await client.query(
        `DELETE FROM gastos.gastos WHERE id = ANY($1::integer[])`,
        [nota.gastos_generados]
      );
    }

    await client.query(
      `UPDATE compras.notas_credito_compra
       SET estado = 'anulada', gastos_generados = '{}'::integer[]
       WHERE id = $1`,
      [id]
    );

    await client.query("COMMIT");
    return res.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al anular nota crédito de compra:", error.message);
    return res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

async function anularVenta(req, res) {
  const pool = getPool(req);
  const { id } = req.params;

  try {
    const result = await pool.query(
      `UPDATE facturacion.notas_credito_venta
       SET estado = 'anulada'
       WHERE id = $1 AND estado <> 'anulada'
       RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(409).json({ error: "Nota crédito no encontrada o ya anulada" });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Error al anular nota crédito de venta:", error.message);
    return res.status(500).json({ error: error.message });
  }
}

async function listarCompra(req, res) {
  const pool = getPool(req);
  const { q = "", estado = "", desde = "", hasta = "", factura_id = "" } = req.query;

  try {
    const result = await pool.query(
      `SELECT nc.*,
              f.numero_completo AS factura_numero,
              f.valor_a_pagar AS factura_valor_a_pagar,
              p.razon_social AS proveedor,
              (SELECT COUNT(*)::int FROM compras.notas_credito_compra_items i
               WHERE i.nota_credito_id = nc.id) AS items_count
       FROM compras.notas_credito_compra nc
       JOIN generales.terceros p ON p.id = nc.proveedor_id
       LEFT JOIN compras.facturas_compra f ON f.id = nc.factura_compra_id
       WHERE ($1 = '' OR nc.numero ILIKE '%' || $1 || '%'
              OR nc.ref_factura_numero ILIKE '%' || $1 || '%'
              OR p.razon_social ILIKE '%' || $1 || '%')
         AND ($2 = '' OR nc.estado = $2)
         AND ($3::date IS NULL OR nc.fecha_emision >= $3::date)
         AND ($4::date IS NULL OR nc.fecha_emision <= $4::date)
         AND ($5::int IS NULL OR nc.factura_compra_id = $5::int)
       ORDER BY nc.fecha_emision DESC, nc.id DESC`,
      [q, estado, desde || null, hasta || null, factura_id ? Number(factura_id) : null]
    );
    return res.json(result.rows);
  } catch (error) {
    console.error("Error al listar notas crédito de compra:", error.message);
    return res.status(500).json({ error: error.message });
  }
}

async function listarVenta(req, res) {
  const pool = getPool(req);
  const { q = "", estado = "", desde = "", hasta = "", factura_id = "" } = req.query;

  try {
    const result = await pool.query(
      `SELECT nc.*,
              v.numero_completo AS factura_numero,
              v.valor_a_pagar AS factura_valor_a_pagar,
              t.razon_social AS cliente,
              (SELECT COUNT(*)::int FROM facturacion.notas_credito_venta_items i
               WHERE i.nota_credito_id = nc.id) AS items_count
       FROM facturacion.notas_credito_venta nc
       JOIN generales.terceros t ON t.id = nc.receptor_id
       LEFT JOIN facturacion.ventas v ON v.id = nc.venta_id
       WHERE ($1 = '' OR nc.numero ILIKE '%' || $1 || '%'
              OR nc.ref_factura_numero ILIKE '%' || $1 || '%'
              OR t.razon_social ILIKE '%' || $1 || '%')
         AND ($2 = '' OR nc.estado = $2)
         AND ($3::date IS NULL OR nc.fecha_emision >= $3::date)
         AND ($4::date IS NULL OR nc.fecha_emision <= $4::date)
         AND ($5::int IS NULL OR nc.venta_id = $5::int)
       ORDER BY nc.fecha_emision DESC, nc.id DESC`,
      [q, estado, desde || null, hasta || null, factura_id ? Number(factura_id) : null]
    );
    return res.json(result.rows);
  } catch (error) {
    console.error("Error al listar notas crédito de venta:", error.message);
    return res.status(500).json({ error: error.message });
  }
}

async function obtenerCompra(req, res) {
  const pool = getPool(req);
  const { id } = req.params;

  try {
    const header = await pool.query(
      `SELECT nc.*,
              f.numero_completo AS factura_numero,
              f.valor_a_pagar AS factura_valor_a_pagar,
              p.razon_social AS proveedor,
              r.razon_social AS receptor
       FROM compras.notas_credito_compra nc
       JOIN generales.terceros p ON p.id = nc.proveedor_id
       JOIN generales.terceros r ON r.id = nc.receptor_id
       LEFT JOIN compras.facturas_compra f ON f.id = nc.factura_compra_id
       WHERE nc.id = $1`,
      [id]
    );
    if (header.rows.length === 0) {
      return res.status(404).json({ error: "Nota crédito no encontrada" });
    }

    const [items, impuestos] = await Promise.all([
      pool.query(
        `SELECT i.*, pr.nombre AS producto_nombre, pr.codigo AS producto_codigo
         FROM compras.notas_credito_compra_items i
         LEFT JOIN inventario.productos pr ON pr.id = i.producto_id
         WHERE i.nota_credito_id = $1 ORDER BY i.numero_linea`,
        [id]
      ),
      pool.query(
        `SELECT * FROM compras.notas_credito_compra_impuestos WHERE nota_credito_id = $1`,
        [id]
      ),
    ]);

    return res.json({ ...header.rows[0], items: items.rows, impuestos: impuestos.rows });
  } catch (error) {
    console.error("Error al obtener nota crédito de compra:", error.message);
    return res.status(500).json({ error: error.message });
  }
}

async function obtenerVenta(req, res) {
  const pool = getPool(req);
  const { id } = req.params;

  try {
    const header = await pool.query(
      `SELECT nc.*,
              v.numero_completo AS factura_numero,
              v.valor_a_pagar AS factura_valor_a_pagar,
              e.razon_social AS emisor,
              t.razon_social AS receptor
       FROM facturacion.notas_credito_venta nc
       JOIN generales.terceros e ON e.id = nc.emisor_id
       JOIN generales.terceros t ON t.id = nc.receptor_id
       LEFT JOIN facturacion.ventas v ON v.id = nc.venta_id
       WHERE nc.id = $1`,
      [id]
    );
    if (header.rows.length === 0) {
      return res.status(404).json({ error: "Nota crédito no encontrada" });
    }

    const [items, impuestos] = await Promise.all([
      pool.query(
        `SELECT i.*, pr.nombre AS producto_nombre, pr.codigo AS producto_codigo,
                vi.numero_linea AS venta_item_numero_linea,
                vi.valor_linea AS venta_item_valor_linea
         FROM facturacion.notas_credito_venta_items i
         LEFT JOIN facturacion.ventas_items vi ON vi.id = i.venta_item_id
         LEFT JOIN inventario.productos pr ON pr.id = i.producto_id
         WHERE i.nota_credito_id = $1 ORDER BY i.numero_linea`,
        [id]
      ),
      pool.query(
        `SELECT * FROM facturacion.notas_credito_venta_impuestos WHERE nota_credito_id = $1`,
        [id]
      ),
    ]);

    return res.json({ ...header.rows[0], items: items.rows, impuestos: impuestos.rows });
  } catch (error) {
    console.error("Error al obtener nota crédito de venta:", error.message);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = {
  parsearCompra,
  parsearVenta,
  crearCompra,
  crearVenta,
  vincularCompra,
  vincularVenta,
  anularCompra,
  anularVenta,
  listarCompra,
  listarVenta,
  obtenerCompra,
  obtenerVenta,
};
