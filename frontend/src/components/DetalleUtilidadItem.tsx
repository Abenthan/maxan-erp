import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import { usePermiso } from "../context/AuthContext";
import { fechaDia } from "../lib/fechas";
import { formatCantidad } from "../lib/reportes";

/** GET /api/facturacion/utilidad/items/:id */
interface DetalleItem {
  item: {
    venta_item_id: number;
    venta_id: number;
    numero_completo: string;
    fecha_emision: string;
    es_factura: boolean;
    cliente: string | null;
    numero_linea: number;
    descripcion: string;
    codigo_producto: string | null;
    nombre_producto: string | null;
    cantidad: string;
    valor_unitario: string;
    ingreso_bruto: string;
    ingreso: string;
    notas_credito: string;
    retencion: string;
    costo_inventario: string;
    costo_directo: string;
    utilidad: string;
  };
  gastos: {
    id: number;
    fecha: string;
    descripcion: string;
    clasificacion: string | null;
    proveedor: string | null;
    cantidad: string;
    valor_unitario: string;
    valor_total: string;
  }[];
  inventario: {
    id: number;
    salida_id: number;
    codigo_producto: string | null;
    producto: string | null;
    cantidad: string;
    costo_unitario: string;
    costo: string;
    entrada_id: number;
    fecha_entrada: string;
    origen: string | null;
    referencia: string | null;
    gasto_id: number | null;
    gasto_descripcion: string | null;
    proveedor: string | null;
  }[];
}

const ORIGENES: Record<string, string> = { gasto: "Compra", inicial: "Stock inicial", ajuste: "Ajuste", otro: "Otro" };

function moneda(n: number | string): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(Number(n) || 0);
}

function Tarjeta({ titulo, children, nota }: { titulo: string; children: React.ReactNode; nota?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <div className="text-xs text-gray-500 mb-1">{titulo}</div>
      <div className="font-semibold">{children}</div>
      {nota && <div className="text-xs mt-1">{nota}</div>}
    </div>
  );
}

export default function DetalleUtilidadItem({
  itemId,
  onVolver,
  onVerVenta,
}: {
  itemId: number;
  onVolver: () => void;
  onVerVenta: (ventaId: number) => void;
}) {
  const api = useApi();
  const puedeVerGastos = usePermiso("gastos.ver");
  const [data, setData] = useState<DetalleItem | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let vigente = true;
    api.get<DetalleItem>(`/facturacion/utilidad/items/${itemId}`)
      .then((d) => { if (vigente) setData(d); })
      .catch((e) => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [api, itemId]);

  const encabezado = (titulo: string) => (
    <div className="flex items-center gap-3 mb-6">
      <button onClick={onVolver} className="text-sm text-blue-600 hover:text-blue-800 font-medium">← Volver</button>
      <h1 className="text-2xl font-bold text-gray-900">{titulo}</h1>
    </div>
  );

  if (error) return <div>{encabezado("Error")}<p className="text-red-600">{error}</p></div>;
  if (!data) return <div>{encabezado("Cargando...")}</div>;

  const { item, gastos, inventario } = data;
  const ingreso = Number(item.ingreso);
  const utilidad = Number(item.utilidad);
  const margen = ingreso > 0 ? Math.round((utilidad / ingreso) * 10000) / 100 : 0;
  const totalGastos = gastos.reduce((s, g) => s + (Number(g.valor_total) || 0), 0);
  const totalInventario = inventario.reduce((s, i) => s + (Number(i.costo) || 0), 0);

  return (
    <div>
      {encabezado(`Utilidad - ${item.numero_completo} · línea ${item.numero_linea}`)}

      {/* Datos del ítem */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-base font-semibold text-gray-900">{item.descripcion}</p>
          <p className="text-sm text-gray-500 mt-0.5">
            {item.codigo_producto ? `${item.codigo_producto} · ` : ""}
            {formatCantidad(item.cantidad)} × {moneda(item.valor_unitario)}
          </p>
          <p className="text-sm text-gray-500 mt-0.5">
            {item.es_factura ? "Factura" : "Cuenta de cobro"} {item.numero_completo} · {fechaDia(item.fecha_emision)} · {item.cliente || "Sin cliente"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onVerVenta(item.venta_id)}
            className="px-3 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            Ver venta completa
          </button>
          {puedeVerGastos && (
            <Link
              to={`/financiero/ventas-items/${item.venta_item_id}/gastos`}
              className="px-3 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              Vincular / desvincular gastos
            </Link>
          )}
        </div>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <Tarjeta
          titulo="Ingreso"
          nota={
            <>
              {Number(item.notas_credito) > 0 && <div className="text-red-500">NC: -{moneda(item.notas_credito)}</div>}
              {Number(item.retencion) > 0 && <div className="text-gray-400">Retención: -{moneda(item.retencion)}</div>}
            </>
          }
        >
          <span className="text-blue-600">{moneda(ingreso)}</span>
        </Tarjeta>
        <Tarjeta titulo="Costo inventario"><span className="text-orange-600">{moneda(item.costo_inventario)}</span></Tarjeta>
        <Tarjeta titulo="Gastos directos"><span className="text-orange-600">{moneda(item.costo_directo)}</span></Tarjeta>
        <Tarjeta titulo="Utilidad">
          <span className={utilidad >= 0 ? "text-green-600" : "text-red-600"}>{moneda(utilidad)}</span>
        </Tarjeta>
        <Tarjeta titulo="Margen">
          <span className={margen >= 0 ? "text-green-600" : "text-red-600"}>{margen}%</span>
        </Tarjeta>
      </div>

      {/* Gastos vinculados */}
      <h2 className="text-lg font-semibold text-gray-800 mb-1">Gastos vinculados a la venta</h2>
      <p className="text-xs text-gray-500 mb-3">Gastos asociados directamente a esta línea (transporte, IVA de la compra, servicios, etc.). Suman el costo directo.</p>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className="p-3 font-semibold text-gray-600">ID</th>
                <th className="p-3 font-semibold text-gray-600">Fecha</th>
                <th className="p-3 font-semibold text-gray-600">Descripción</th>
                <th className="p-3 font-semibold text-gray-600">Clasificación</th>
                <th className="p-3 font-semibold text-gray-600">Proveedor</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Cant.</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Vr. unitario</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {gastos.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-gray-400">No hay gastos vinculados a esta venta</td></tr>
              ) : (
                gastos.map((g) => (
                  <tr key={g.id} className="border-b">
                    <td className="p-3 text-gray-500">{g.id}</td>
                    <td className="p-3 text-gray-600 whitespace-nowrap">{fechaDia(g.fecha)}</td>
                    <td className="p-3">{g.descripcion}</td>
                    <td className="p-3 text-gray-600">{g.clasificacion || "-"}</td>
                    <td className="p-3 text-gray-600">{g.proveedor || "-"}</td>
                    <td className="p-3 text-right">{formatCantidad(g.cantidad)}</td>
                    <td className="p-3 text-right whitespace-nowrap">{moneda(g.valor_unitario)}</td>
                    <td className="p-3 text-right font-medium text-orange-600 whitespace-nowrap">{moneda(g.valor_total)}</td>
                  </tr>
                ))
              )}
            </tbody>
            {gastos.length > 0 && (
              <tfoot>
                <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                  <td className="p-3" colSpan={7}>Total gastos directos</td>
                  <td className="p-3 text-right text-orange-600 whitespace-nowrap">{moneda(totalGastos)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Consumo de inventario */}
      <h2 className="text-lg font-semibold text-gray-800 mb-1">Costo de inventario</h2>
      <p className="text-xs text-gray-500 mb-3">Unidades descontadas del inventario (FIFO) para esta venta y el gasto o ingreso de donde salieron.</p>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className="p-3 font-semibold text-gray-600">Producto</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Cant.</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Costo unit.</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Costo</th>
                <th className="p-3 font-semibold text-gray-600">Origen</th>
                <th className="p-3 font-semibold text-gray-600">Gasto / compra de origen</th>
              </tr>
            </thead>
            <tbody>
              {inventario.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-gray-400">Esta venta no consumió inventario</td></tr>
              ) : (
                inventario.map((i) => (
                  <tr key={i.id} className="border-b">
                    <td className="p-3">
                      <div>{i.producto || "-"}</div>
                      {i.codigo_producto && <div className="text-xs text-gray-400">{i.codigo_producto}</div>}
                    </td>
                    <td className="p-3 text-right">{formatCantidad(i.cantidad)}</td>
                    <td className="p-3 text-right whitespace-nowrap">{moneda(i.costo_unitario)}</td>
                    <td className="p-3 text-right font-medium text-orange-600 whitespace-nowrap">{moneda(i.costo)}</td>
                    <td className="p-3 text-gray-600 whitespace-nowrap">
                      <div>{ORIGENES[i.origen || ""] || i.origen || "-"}</div>
                      <div className="text-xs text-gray-400">Entrada #{i.entrada_id} · {fechaDia(i.fecha_entrada)}</div>
                    </td>
                    <td className="p-3 text-gray-600">
                      {i.gasto_id ? (
                        <>
                          <div>Gasto #{i.gasto_id} · {i.gasto_descripcion}</div>
                          {i.proveedor && <div className="text-xs text-gray-400">{i.proveedor}</div>}
                        </>
                      ) : (
                        <span>{i.referencia || "-"}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {inventario.length > 0 && (
              <tfoot>
                <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                  <td className="p-3" colSpan={3}>Total costo de inventario</td>
                  <td className="p-3 text-right text-orange-600 whitespace-nowrap">{moneda(totalInventario)}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
