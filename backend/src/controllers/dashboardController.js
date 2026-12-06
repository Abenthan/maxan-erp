function getPool(req) {
  return req.app.locals.pool;
}

async function dashboard(req, res) {
  const pool = getPool(req);
  const { mes, cliente_id, factura_id } = req.query;

  try {
    const ventasFilter = ["v.estado NOT IN ('anulada', 'rechazada')"];
    const gastosFilter = [];
    const params = [];
    let idx = 1;

    if (mes) {
      ventasFilter.push(`v.fecha_emision >= $${idx} AND v.fecha_emision < $${idx + 1}`);
      gastosFilter.push(`g.fecha >= $${idx} AND g.fecha < $${idx + 1}`);
      const [year, month] = mes.split("-");
      params.push(`${year}-${month}-01`, `${+month === 12 ? +year + 1 : year}-${+month === 12 ? "01" : String(+month + 1).padStart(2, "0")}-01`);
      idx += 2;
    }

    if (cliente_id) {
      ventasFilter.push(`v.receptor_id = $${idx}`);
      params.push(cliente_id);
      idx++;
    }

    if (factura_id) {
      ventasFilter.push(`v.id = $${idx}`);
      params.push(factura_id);
      idx++;
    }

    // Los gastos solo se filtran por mes (los primeros 2 parámetros); cliente/factura no aplican.
    const gastosParams = params.slice(0, mes ? 2 : 0);
    const ventasWhere = ventasFilter.length > 0 ? "WHERE " + ventasFilter.join(" AND ") : "";
    const gastosWhere = gastosFilter.length > 0 ? "WHERE " + gastosFilter.join(" AND ") : "";

    const [ventasRes, gastosRes, ventasMesRes, gastosMesRes, clasifRes, topClientesRes, ultimasRes, clientesRes, productosRes, carteraRes, vencidoRes, proximosRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cantidad,
                         COALESCE(SUM(valor_a_pagar - COALESCE(valor_notas_credito,0)),0) AS total,
                         COALESCE(SUM(valor_notas_credito),0) AS total_notas_credito
                  FROM facturacion.ventas v ${ventasWhere}`, params),
      pool.query(`SELECT COUNT(*)::int AS cantidad, COALESCE(SUM(valor_total),0) AS total FROM gastos.gastos g ${gastosWhere}`, gastosParams),
      pool.query(`
        SELECT to_char(v.fecha_emision, 'YYYY-MM') AS mes,
               COUNT(*)::int AS cantidad,
               COALESCE(SUM(valor_a_pagar - COALESCE(valor_notas_credito,0)),0) AS total,
               COALESCE(SUM(valor_notas_credito),0) AS total_notas_credito
        FROM facturacion.ventas v ${ventasWhere}
        GROUP BY mes ORDER BY mes
      `, params),
      pool.query(`
        SELECT to_char(g.fecha, 'YYYY-MM') AS mes,
               COUNT(*)::int AS cantidad,
               COALESCE(SUM(valor_total),0) AS total
        FROM gastos.gastos g ${gastosWhere}
        GROUP BY mes ORDER BY mes
      `, gastosParams),
      pool.query(`
        SELECT clasificacion, COUNT(*)::int AS cantidad, COALESCE(SUM(valor_total),0) AS total
        FROM gastos.gastos g ${gastosWhere}
        GROUP BY clasificacion ORDER BY total DESC
      `, gastosParams),
      pool.query(`
        SELECT v.receptor_id AS cliente_id, t.razon_social,
               COUNT(*)::int AS cantidad_facturas,
               COALESCE(SUM(v.valor_a_pagar - COALESCE(v.valor_notas_credito,0)),0) AS total_ventas
        FROM facturacion.ventas v
        JOIN generales.terceros t ON t.id = v.receptor_id
        ${ventasWhere}
        GROUP BY v.receptor_id, t.razon_social ORDER BY total_ventas DESC LIMIT 10
      `, params),
      pool.query(`
        SELECT v.id, v.numero_completo, v.fecha_emision, t.razon_social AS cliente,
               v.valor_a_pagar,
               COALESCE(v.valor_notas_credito,0) AS valor_notas_credito,
               (v.valor_a_pagar - COALESCE(v.valor_notas_credito,0)) AS valor_neto
        FROM facturacion.ventas v
        JOIN generales.terceros t ON t.id = v.receptor_id
        ${ventasWhere}
        ORDER BY v.fecha_emision DESC LIMIT 10
      `, params),
      pool.query(`
        SELECT id, razon_social, numero_documento FROM generales.terceros
        WHERE es_cliente = true OR id IN (SELECT DISTINCT receptor_id FROM facturacion.ventas)
        ORDER BY razon_social
      `),
      pool.query(`SELECT * FROM inventario.vw_utilidad_productos ORDER BY ingreso_ventas DESC LIMIT 10`),
      pool.query(`
        SELECT COUNT(*)::int AS cantidad_facturas,
               COUNT(*) FILTER (WHERE COALESCE(saldo_pendiente, valor_a_pagar - COALESCE(valor_notas_credito,0)) > 0)::int AS con_saldo,
               COALESCE(SUM(COALESCE(saldo_pendiente, valor_a_pagar - COALESCE(valor_notas_credito,0))),0) AS saldo_total
        FROM facturacion.ventas
        WHERE estado NOT IN ('anulada', 'rechazada', 'pagada', 'nota_credito_total')
      `),
      pool.query(`
        SELECT COALESCE(SUM(COALESCE(saldo_pendiente, valor_a_pagar - COALESCE(valor_notas_credito,0))),0) AS total_vencido,
               COUNT(*)::int AS cantidad_vencidas
        FROM facturacion.ventas
        WHERE estado NOT IN ('anulada', 'rechazada', 'pagada', 'nota_credito_total')
          AND fecha_vencimiento_pago IS NOT NULL
          AND CURRENT_DATE > fecha_vencimiento_pago
          AND COALESCE(saldo_pendiente, valor_a_pagar - COALESCE(valor_notas_credito,0)) > 0
      `),
      pool.query(`
        SELECT COUNT(*)::int AS cantidad_por_vencer,
               COALESCE(SUM(COALESCE(saldo_pendiente, valor_a_pagar - COALESCE(valor_notas_credito,0))),0) AS total_por_vencer
        FROM facturacion.ventas
        WHERE estado NOT IN ('anulada', 'rechazada', 'pagada', 'nota_credito_total')
          AND fecha_vencimiento_pago IS NOT NULL
          AND CURRENT_DATE <= fecha_vencimiento_pago
          AND fecha_vencimiento_pago <= CURRENT_DATE + INTERVAL '30 days'
          AND COALESCE(saldo_pendiente, valor_a_pagar - COALESCE(valor_notas_credito,0)) > 0
      `),
    ]);

    // Ventas, ingresos (dinero recibido), utilidad y gastos por mes, últimos 12 meses.
    // Respeta el filtro de cliente; ignora el de mes/factura (una serie de un solo mes no tiene sentido).
    const mParams = [];
    let mCliVentas = "";
    let mCliPagos = "";
    if (cliente_id) {
      mParams.push(cliente_id);
      mCliVentas = " AND v.receptor_id = $1";
      mCliPagos = " AND p.cliente_id = $1";
    }
    const mensualRes = await pool.query(`
      WITH meses AS (
        SELECT to_char(m, 'YYYY-MM') AS mes
        FROM generate_series(date_trunc('month', CURRENT_DATE) - INTERVAL '11 months',
                             date_trunc('month', CURRENT_DATE), INTERVAL '1 month') AS m
      ),
      ventas AS (
        SELECT to_char(v.fecha_emision, 'YYYY-MM') AS mes,
               SUM(v.valor_a_pagar - COALESCE(v.valor_notas_credito, 0)) AS total
        FROM facturacion.ventas v
        WHERE v.estado NOT IN ('anulada', 'rechazada')
          AND v.fecha_emision >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'${mCliVentas}
        GROUP BY 1
      ),
      utilidad AS (
        SELECT to_char(v.fecha_emision, 'YYYY-MM') AS mes, SUM(ui.utilidad) AS total
        FROM facturacion.ventas v
        JOIN facturacion.ventas_items fi ON fi.venta_id = v.id
        JOIN facturacion.vw_utilidad_items ui ON ui.venta_item_id = fi.id
        WHERE v.estado NOT IN ('anulada', 'rechazada')
          AND v.fecha_emision >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'${mCliVentas}
        GROUP BY 1
      ),
      ingresos AS (
        SELECT to_char(p.fecha_pago, 'YYYY-MM') AS mes, SUM(p.valor_total) AS total
        FROM cartera.pagos p
        WHERE NOT p.anulado
          AND p.fecha_pago >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'${mCliPagos}
        GROUP BY 1
      ),
      gastos AS (
        -- Los gastos no pertenecen a un cliente: esta serie no aplica el filtro de cliente.
        SELECT to_char(g.fecha, 'YYYY-MM') AS mes, SUM(g.valor_total) AS total
        FROM gastos.gastos g
        WHERE g.fecha >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'
        GROUP BY 1
      )
      SELECT meses.mes,
             COALESCE(ventas.total, 0)::float AS ventas,
             COALESCE(ingresos.total, 0)::float AS ingresos,
             COALESCE(utilidad.total, 0)::float AS utilidad,
             COALESCE(gastos.total, 0)::float AS gastos
      FROM meses
      LEFT JOIN ventas ON ventas.mes = meses.mes
      LEFT JOIN ingresos ON ingresos.mes = meses.mes
      LEFT JOIN utilidad ON utilidad.mes = meses.mes
      LEFT JOIN gastos ON gastos.mes = meses.mes
      ORDER BY meses.mes
    `, mParams);

    const totalVentas = parseFloat(ventasRes.rows[0].total);
    const totalGastos = parseFloat(gastosRes.rows[0].total);
    const utilidad = totalVentas - totalGastos;

    res.json({
      resumen: {
        total_ventas: totalVentas,
        total_notas_credito: parseFloat(ventasRes.rows[0].total_notas_credito || 0),
        cantidad_ventas: ventasRes.rows[0].cantidad,
        total_gastos: totalGastos,
        cantidad_gastos: gastosRes.rows[0].cantidad,
        utilidad,
        margen_porcentaje: totalVentas > 0 ? Math.round((utilidad / totalVentas) * 10000) / 100 : 0,
      },
      mensual: mensualRes.rows,
      ventas_por_mes: ventasMesRes.rows,
      gastos_por_mes: gastosMesRes.rows,
      gastos_por_clasificacion: clasifRes.rows,
      top_clientes: topClientesRes.rows,
      ultimas_facturas: ultimasRes.rows,
      clientes: clientesRes.rows,
      productos_utilidad: productosRes.rows,
      cartera: {
        total_cartera: parseFloat(carteraRes.rows[0].saldo_total),
        facturas_en_cartera: carteraRes.rows[0].cantidad_facturas,
        facturas_con_saldo: carteraRes.rows[0].con_saldo,
        total_vencido: parseFloat(vencidoRes.rows[0].total_vencido),
        facturas_vencidas: vencidoRes.rows[0].cantidad_vencidas,
        proximos_a_vencer: proximosRes.rows[0].cantidad_por_vencer,
        total_por_vencer: parseFloat(proximosRes.rows[0].total_por_vencer),
      },
    });
  } catch (error) {
    console.error("Error en dashboard:", error.message);
    res.status(500).json({ error: error.message });
  }
}

module.exports = { dashboard };
