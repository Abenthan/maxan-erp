/**
 * Consumo FIFO de inventario para ítems de venta, dentro de una transacción ya abierta.
 *
 * Ojo: inventario.salidas.factura_item_id → ventas_items(id) es ON DELETE CASCADE.
 * Borrar un ítem de venta borra su salida (y su salida_detalle) pero NO devuelve las
 * unidades a inventario.entradas.cantidad_disponible. Por eso, antes de borrar ítems
 * de venta (editar o eliminar una venta) hay que llamar revertirConsumos().
 */

class StockInsuficienteError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 400;
  }
}

/**
 * Descuenta `cantidad` del producto por FIFO (fecha, id) y registra la salida con su detalle.
 * Lanza StockInsuficienteError (statusCode 400) si no hay existencias suficientes.
 */
async function consumirFIFO(client, { factura_item_id, producto_id, cantidad, etiqueta }) {
  const cant = Number(cantidad);
  const lotesResult = await client.query(
    `SELECT id, cantidad_disponible, costo_unitario
     FROM inventario.entradas
     WHERE producto_id = $1 AND cantidad_disponible > 0
     ORDER BY fecha ASC, id ASC
     FOR UPDATE`,
    [producto_id]
  );
  const lotes = lotesResult.rows;
  const totalDisponible = lotes.reduce((sum, l) => sum + parseFloat(l.cantidad_disponible), 0);
  if (totalDisponible < cant) {
    throw new StockInsuficienteError(
      `${etiqueta ? etiqueta + ": " : ""}Stock insuficiente. Disponible: ${totalDisponible}, solicitado: ${cant}`
    );
  }

  let pendiente = cant;
  const detalle = [];
  for (const lote of lotes) {
    if (pendiente <= 0) break;
    const aConsumir = Math.min(parseFloat(lote.cantidad_disponible), pendiente);
    await client.query(
      `UPDATE inventario.entradas SET cantidad_disponible = cantidad_disponible - $1 WHERE id = $2`,
      [aConsumir, lote.id]
    );
    detalle.push({ entrada_id: lote.id, cantidad_consumida: aConsumir, costo_unitario: parseFloat(lote.costo_unitario) });
    pendiente -= aConsumir;
  }

  const costoTotal = detalle.reduce((sum, d) => sum + d.cantidad_consumida * d.costo_unitario, 0);
  const salidaResult = await client.query(
    `INSERT INTO inventario.salidas (factura_item_id, producto_id, cantidad, costo_total)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [factura_item_id, producto_id, cant, costoTotal]
  );
  const salidaId = salidaResult.rows[0].id;
  for (const d of detalle) {
    await client.query(
      `INSERT INTO inventario.salida_detalle (salida_id, entrada_id, cantidad_consumida, costo_unitario)
       VALUES ($1, $2, $3, $4)`,
      [salidaId, d.entrada_id, d.cantidad_consumida, d.costo_unitario]
    );
  }
  return { salidaId, costoTotal, detalle };
}

/**
 * Devuelve al inventario lo consumido por los ítems de venta indicados y borra sus salidas.
 * Retorna cuántas unidades se devolvieron por producto: [{ producto_id, cantidad }].
 */
async function revertirConsumos(client, itemIds) {
  if (!itemIds || itemIds.length === 0) return [];
  const consumos = await client.query(
    `SELECT sd.entrada_id, SUM(sd.cantidad_consumida) AS cantidad
     FROM inventario.salidas s
     JOIN inventario.salida_detalle sd ON sd.salida_id = s.id
     WHERE s.factura_item_id = ANY($1::int[])
     GROUP BY sd.entrada_id`,
    [itemIds]
  );
  for (const c of consumos.rows) {
    await client.query(
      `UPDATE inventario.entradas SET cantidad_disponible = cantidad_disponible + $1 WHERE id = $2`,
      [c.cantidad, c.entrada_id]
    );
  }
  const borradas = await client.query(
    `DELETE FROM inventario.salidas WHERE factura_item_id = ANY($1::int[])
     RETURNING producto_id, cantidad`,
    [itemIds]
  );
  return borradas.rows;
}

module.exports = { consumirFIFO, revertirConsumos, StockInsuficienteError };
