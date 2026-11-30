function getPool(req) {
  return req.app.locals.pool;
}

async function utilidad(req, res) {
  const pool = getPool(req);
  const { factura_id } = req.params;

  try {
    const facturaResult = await pool.query(
      `SELECT id, numero_completo, valor_subtotal, valor_total_impuestos, valor_a_pagar,
              COALESCE(valor_notas_credito, 0) AS valor_notas_credito,
              (valor_a_pagar - COALESCE(valor_notas_credito, 0)) AS valor_neto
       FROM facturacion.ventas WHERE id = $1`,
      [factura_id]
    );
    if (facturaResult.rows.length === 0) {
      return res.status(404).json({ error: "Factura no encontrada" });
    }

    const utilidadResult = await pool.query(
      `SELECT v.*
       FROM facturacion.vw_utilidad_items v
       JOIN facturacion.ventas_items fi ON fi.id = v.venta_item_id
       WHERE fi.venta_id = $1
       ORDER BY fi.numero_linea`,
      [factura_id]
    );

    const lineas = utilidadResult.rows;
    const totalUtilidad = lineas.reduce((sum, l) => sum + parseFloat(l.utilidad || 0), 0);
    const totalCostoInventario = lineas.reduce((sum, l) => sum + parseFloat(l.costo_inventario || 0), 0);
    const totalCostoDirecto = lineas.reduce((sum, l) => sum + parseFloat(l.costo_directo || 0), 0);

    res.json({
      factura: facturaResult.rows[0],
      resumen: {
        total_ingresos: parseFloat(facturaResult.rows[0].valor_neto),
        total_costo_inventario: totalCostoInventario,
        total_costo_directo: totalCostoDirecto,
        total_costos: totalCostoInventario + totalCostoDirecto,
        total_utilidad: totalUtilidad,
        margen_porcentaje: facturaResult.rows[0].valor_neto > 0
          ? Math.round((totalUtilidad / facturaResult.rows[0].valor_neto) * 10000) / 100
          : 0,
      },
      lineas,
    });
  } catch (error) {
    console.error("Error al calcular utilidad:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function utilidadProductos(req, res) {
  const pool = getPool(req);
  try {
    const result = await pool.query(
      "SELECT * FROM inventario.vw_utilidad_productos ORDER BY nombre"
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al consultar utilidad por productos:", error.message);
    res.status(500).json({ error: error.message });
  }
}

async function utilidadFacturas(req, res) {
  const pool = getPool(req);
  const { q } = req.query;
  try {
    const result = await pool.query(
      `SELECT
        v.id,
        v.numero_completo,
        v.fecha_emision::text,
        t.razon_social AS cliente,
        (v.valor_a_pagar - COALESCE(v.valor_notas_credito, 0))::numeric AS total_ingresos,
        COALESCE(v.valor_notas_credito, 0)::numeric AS total_notas_credito,
        COALESCE(SUM(ui.costo_inventario), 0)::numeric AS total_costo_inventario,
        COALESCE(SUM(ui.costo_directo), 0)::numeric AS total_costo_directo,
        COALESCE(SUM(ui.utilidad), 0)::numeric AS total_utilidad
      FROM facturacion.ventas v
      LEFT JOIN generales.terceros t ON t.id = v.receptor_id
      LEFT JOIN facturacion.ventas_items fi ON fi.venta_id = v.id
      LEFT JOIN facturacion.vw_utilidad_items ui ON ui.venta_item_id = fi.id
      WHERE v.estado NOT IN ('anulada', 'rechazada')
        AND ($1 = '' OR v.numero_completo ILIKE '%' || $1 || '%' OR t.razon_social ILIKE '%' || $1 || '%')
      GROUP BY v.id, v.numero_completo, v.fecha_emision, t.razon_social, v.valor_a_pagar, v.valor_notas_credito
      ORDER BY v.fecha_emision DESC
      LIMIT 200`,
      [q || '']
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al consultar utilidad por facturas:", error.message);
    res.status(500).json({ error: error.message });
  }
}

module.exports = { utilidad, utilidadProductos, utilidadFacturas };
