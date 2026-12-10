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

// Filtro de periodo por fecha de emisión (ambos extremos inclusivos, formato YYYY-MM-DD).
function filtroPeriodo(desde, hasta, params) {
  const conds = [];
  if (desde) { params.push(desde); conds.push(`v.fecha_emision >= $${params.length}::date`); }
  if (hasta) { params.push(hasta); conds.push(`v.fecha_emision <= $${params.length}::date`); }
  return conds.length ? " AND " + conds.join(" AND ") : "";
}

async function utilidadFacturas(req, res) {
  const pool = getPool(req);
  const { q, desde, hasta } = req.query;
  try {
    const params = [q || ""];
    const periodo = filtroPeriodo(desde, hasta, params);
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
        ${periodo}
      GROUP BY v.id, v.numero_completo, v.fecha_emision, t.razon_social, v.valor_a_pagar, v.valor_notas_credito
      ORDER BY v.fecha_emision DESC
      LIMIT 1000`,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al consultar utilidad por facturas:", error.message);
    res.status(500).json({ error: error.message });
  }
}

// Utilidad por venta: una fila por ítem (línea) de las ventas válidas del periodo.
// q busca en N° de venta, cliente o descripción del ítem.
async function utilidadItems(req, res) {
  const pool = getPool(req);
  const { q, desde, hasta } = req.query;
  try {
    const params = [q || ""];
    const periodo = filtroPeriodo(desde, hasta, params);
    const result = await pool.query(
      `SELECT
        fi.id AS venta_item_id,
        v.id AS venta_id,
        v.numero_completo,
        v.fecha_emision::text,
        (v.cufe IS NOT NULL) AS es_factura,
        t.razon_social AS cliente,
        fi.numero_linea,
        ui.descripcion,
        p.codigo AS codigo_producto,
        fi.cantidad::numeric AS cantidad,
        ui.valor_linea::numeric AS ingreso,
        COALESCE(ui.valor_notas_credito, 0)::numeric AS notas_credito,
        COALESCE(ui.valor_retencion_fuente, 0)::numeric AS retencion,
        COALESCE(ui.costo_inventario, 0)::numeric AS costo_inventario,
        COALESCE(ui.costo_directo, 0)::numeric AS costo_directo,
        COALESCE(ui.utilidad, 0)::numeric AS utilidad
      FROM facturacion.ventas_items fi
      JOIN facturacion.ventas v ON v.id = fi.venta_id
      JOIN facturacion.vw_utilidad_items ui ON ui.venta_item_id = fi.id
      LEFT JOIN generales.terceros t ON t.id = v.receptor_id
      LEFT JOIN inventario.productos p ON p.id = fi.producto_id
      WHERE v.estado NOT IN ('anulada', 'rechazada')
        AND ($1 = '' OR v.numero_completo ILIKE '%' || $1 || '%'
             OR t.razon_social ILIKE '%' || $1 || '%'
             OR ui.descripcion ILIKE '%' || $1 || '%')
        ${periodo}
      ORDER BY v.fecha_emision DESC, v.id DESC, fi.numero_linea
      LIMIT 3000`,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Error al consultar utilidad por venta:", error.message);
    res.status(500).json({ error: error.message });
  }
}

// Detalle de utilidad de un ítem de venta: datos de la línea + costos que la explican:
// - gastos: gastos vinculados directamente a la línea (costo directo)
// - inventario: consumo FIFO de inventario (costo de inventario), con la entrada y el gasto/compra de origen
async function utilidadItem(req, res) {
  const pool = getPool(req);
  const { id } = req.params;
  try {
    const itemResult = await pool.query(
      `SELECT fi.id AS venta_item_id, v.id AS venta_id, v.numero_completo, v.fecha_emision::text,
              (v.cufe IS NOT NULL) AS es_factura, t.razon_social AS cliente, fi.numero_linea,
              ui.descripcion, p.codigo AS codigo_producto, p.nombre AS nombre_producto,
              fi.cantidad::numeric AS cantidad, fi.valor_unitario::numeric AS valor_unitario,
              ui.valor_linea_bruto::numeric AS ingreso_bruto,
              ui.valor_linea::numeric AS ingreso,
              COALESCE(ui.valor_notas_credito, 0)::numeric AS notas_credito,
              COALESCE(ui.valor_retencion_fuente, 0)::numeric AS retencion,
              COALESCE(ui.costo_inventario, 0)::numeric AS costo_inventario,
              COALESCE(ui.costo_directo, 0)::numeric AS costo_directo,
              COALESCE(ui.utilidad, 0)::numeric AS utilidad
       FROM facturacion.ventas_items fi
       JOIN facturacion.ventas v ON v.id = fi.venta_id
       JOIN facturacion.vw_utilidad_items ui ON ui.venta_item_id = fi.id
       LEFT JOIN generales.terceros t ON t.id = v.receptor_id
       LEFT JOIN inventario.productos p ON p.id = fi.producto_id
       WHERE fi.id = $1`,
      [id]
    );
    if (itemResult.rows.length === 0) {
      return res.status(404).json({ error: "Ítem de venta no encontrado" });
    }

    const gastosResult = await pool.query(
      `SELECT g.id, g.fecha::text, g.descripcion, g.clasificacion, pr.razon_social AS proveedor,
              g.cantidad::numeric AS cantidad, g.valor_unitario::numeric AS valor_unitario,
              g.valor_total::numeric AS valor_total
       FROM gastos.gastos g
       LEFT JOIN generales.terceros pr ON pr.id = g.proveedor_id
       WHERE g.venta_item_id = $1
       ORDER BY g.fecha, g.id`,
      [id]
    );

    const inventarioResult = await pool.query(
      `SELECT sd.id, s.id AS salida_id, s.created_at AS fecha_salida,
              p.codigo AS codigo_producto, p.nombre AS producto,
              sd.cantidad_consumida::numeric AS cantidad, sd.costo_unitario::numeric AS costo_unitario,
              ROUND(sd.cantidad_consumida * sd.costo_unitario, 2)::numeric AS costo,
              e.id AS entrada_id, e.fecha::text AS fecha_entrada, e.origen, e.referencia,
              g.id AS gasto_id, g.descripcion AS gasto_descripcion, pr.razon_social AS proveedor
       FROM inventario.salidas s
       JOIN inventario.salida_detalle sd ON sd.salida_id = s.id
       JOIN inventario.entradas e ON e.id = sd.entrada_id
       LEFT JOIN inventario.productos p ON p.id = s.producto_id
       LEFT JOIN gastos.gastos g ON g.id = e.gasto_id
       LEFT JOIN generales.terceros pr ON pr.id = g.proveedor_id
       WHERE s.factura_item_id = $1
       ORDER BY s.id, sd.id`,
      [id]
    );

    res.json({ item: itemResult.rows[0], gastos: gastosResult.rows, inventario: inventarioResult.rows });
  } catch (error) {
    console.error("Error al consultar utilidad del ítem:", error.message);
    res.status(500).json({ error: error.message });
  }
}

// Totalizador de utilidad de un periodo: todas las facturas válidas, sin búsqueda ni límite.
async function utilidadResumen(req, res) {
  const pool = getPool(req);
  const { desde, hasta } = req.query;
  try {
    const params = [];
    const periodo = filtroPeriodo(desde, hasta, params);
    const result = await pool.query(
      `WITH lineas AS (
        SELECT fi.venta_id,
               SUM(ui.costo_inventario) AS costo_inventario,
               SUM(ui.costo_directo) AS costo_directo,
               SUM(ui.utilidad) AS utilidad
        FROM facturacion.ventas_items fi
        JOIN facturacion.vw_utilidad_items ui ON ui.venta_item_id = fi.id
        GROUP BY fi.venta_id
      )
      SELECT COUNT(*)::int AS cantidad_facturas,
             COALESCE(SUM(v.valor_a_pagar - COALESCE(v.valor_notas_credito, 0)), 0)::numeric AS total_ventas,
             COALESCE(SUM(COALESCE(v.valor_notas_credito, 0)), 0)::numeric AS total_notas_credito,
             COALESCE(SUM(l.costo_inventario), 0)::numeric AS total_costo_inventario,
             COALESCE(SUM(l.costo_directo), 0)::numeric AS total_costo_directo,
             COALESCE(SUM(l.utilidad), 0)::numeric AS total_utilidad
      FROM facturacion.ventas v
      LEFT JOIN lineas l ON l.venta_id = v.id
      WHERE v.estado NOT IN ('anulada', 'rechazada') ${periodo}`,
      params
    );
    const r = result.rows[0];
    const ventas = parseFloat(r.total_ventas);
    const utilidad = parseFloat(r.total_utilidad);
    res.json({
      cantidad_facturas: r.cantidad_facturas,
      total_ventas: ventas,
      total_notas_credito: parseFloat(r.total_notas_credito),
      total_costo_inventario: parseFloat(r.total_costo_inventario),
      total_costo_directo: parseFloat(r.total_costo_directo),
      total_utilidad: utilidad,
      margen_porcentaje: ventas > 0 ? Math.round((utilidad / ventas) * 10000) / 100 : 0,
    });
  } catch (error) {
    console.error("Error al calcular resumen de utilidad:", error.message);
    res.status(500).json({ error: error.message });
  }
}

module.exports = { utilidad, utilidadProductos, utilidadFacturas, utilidadItems, utilidadItem, utilidadResumen };
