import { useMemo, useState } from "react";
import { fechaDia } from "../lib/fechas";
import { formatCantidad } from "../lib/reportes";

/** Una fila por ítem (línea de venta) — GET /api/facturacion/utilidad/items */
export interface ItemUtilidad {
  venta_item_id: number;
  venta_id: number;
  numero_completo: string;
  fecha_emision: string;
  es_factura: boolean;
  cliente: string | null;
  numero_linea: number;
  descripcion: string;
  codigo_producto: string | null;
  cantidad: string;
  ingreso: string;
  notas_credito: string;
  retencion: string;
  costo_inventario: string;
  costo_directo: string;
  utilidad: string;
}

type ColItem =
  | "numero_completo" | "fecha_emision" | "cliente" | "descripcion" | "cantidad"
  | "ingreso" | "costo_inventario" | "costo_directo" | "utilidad" | "margen";

const NUMERICAS: ColItem[] = ["cantidad", "ingreso", "costo_inventario", "costo_directo", "utilidad", "margen"];

function moneda(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n);
}

function margenDe(it: ItemUtilidad): number {
  const ingreso = Number(it.ingreso);
  return ingreso > 0 ? Math.round((Number(it.utilidad) / ingreso) * 10000) / 100 : 0;
}

function valorOrden(it: ItemUtilidad, col: ColItem): string | number {
  if (col === "margen") return margenDe(it);
  if (NUMERICAS.includes(col)) return Number(it[col as keyof ItemUtilidad]) || 0;
  return String(it[col as keyof ItemUtilidad] ?? "");
}

function Flecha({ activa, dir }: { activa: boolean; dir: "asc" | "desc" }) {
  if (!activa) return <span className="text-gray-300 ml-1">↕</span>;
  return <span className="text-blue-600 ml-1">{dir === "asc" ? "↑" : "↓"}</span>;
}

export default function TablaUtilidadItems({
  items,
  vacio,
  onSeleccionar,
}: {
  items: ItemUtilidad[];
  vacio: string;
  /** Clic en una fila: abre el detalle del ítem (gastos e inventario que componen su costo) */
  onSeleccionar: (ventaItemId: number) => void;
}) {
  const [col, setCol] = useState<ColItem>("fecha_emision");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const ordenados = useMemo(() => {
    return [...items].sort((a, b) => {
      const va = valorOrden(a, col);
      const vb = valorOrden(b, col);
      let cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      // Desempate estable: misma venta → por número de línea
      if (cmp === 0) cmp = a.venta_id - b.venta_id || a.numero_linea - b.numero_linea;
      return dir === "asc" ? cmp : -cmp;
    });
  }, [items, col, dir]);

  const totales = useMemo(() => {
    const t = { ingreso: 0, costo_inventario: 0, costo_directo: 0, utilidad: 0 };
    for (const it of items) {
      t.ingreso += Number(it.ingreso) || 0;
      t.costo_inventario += Number(it.costo_inventario) || 0;
      t.costo_directo += Number(it.costo_directo) || 0;
      t.utilidad += Number(it.utilidad) || 0;
    }
    return { ...t, margen: t.ingreso > 0 ? Math.round((t.utilidad / t.ingreso) * 10000) / 100 : 0 };
  }, [items]);

  const ordenar = (c: ColItem) => {
    if (col === c) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setCol(c); setDir("asc"); }
  };

  const th = (c: ColItem, label: string, derecha = false) => (
    <th
      className={`p-3 font-semibold text-gray-600 cursor-pointer select-none hover:text-gray-900 whitespace-nowrap ${derecha ? "text-right" : ""}`}
      onClick={() => ordenar(c)}
    >
      {label} <Flecha activa={col === c} dir={dir} />
    </th>
  );

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b text-left">
              {th("numero_completo", "Venta")}
              {th("fecha_emision", "Fecha")}
              {th("cliente", "Cliente")}
              {th("descripcion", "Descripción")}
              {th("cantidad", "Cant.", true)}
              {th("ingreso", "Ingreso", true)}
              {th("costo_inventario", "Costo Inv.", true)}
              {th("costo_directo", "Costo Directo", true)}
              {th("utilidad", "Utilidad", true)}
              {th("margen", "Margen", true)}
            </tr>
          </thead>
          <tbody>
            {ordenados.length === 0 ? (
              <tr><td colSpan={10} className="p-8 text-center text-gray-400">{vacio}</td></tr>
            ) : (
              ordenados.map((it) => {
                const util = Number(it.utilidad);
                const margen = margenDe(it);
                return (
                  <tr
                    key={it.venta_item_id}
                    className="border-b hover:bg-blue-50 cursor-pointer"
                    onClick={() => onSeleccionar(it.venta_item_id)}
                    title="Ver gastos relacionados con esta venta"
                  >
                    <td className="p-3 font-medium text-blue-600 whitespace-nowrap">{it.numero_completo}</td>
                    <td className="p-3 text-gray-500 whitespace-nowrap">{fechaDia(it.fecha_emision)}</td>
                    <td className="p-3">{it.cliente || "-"}</td>
                    <td className="p-3">
                      <div>{it.descripcion}</div>
                      {it.codigo_producto && <div className="text-xs text-gray-400">{it.codigo_producto}</div>}
                    </td>
                    <td className="p-3 text-right">{formatCantidad(it.cantidad)}</td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <div>{moneda(Number(it.ingreso))}</div>
                      {Number(it.notas_credito) > 0 && (
                        <div className="text-xs text-red-500">NC: -{moneda(Number(it.notas_credito))}</div>
                      )}
                      {Number(it.retencion) > 0 && (
                        <div className="text-xs text-gray-400">Ret.: -{moneda(Number(it.retencion))}</div>
                      )}
                    </td>
                    <td className="p-3 text-right text-orange-600 whitespace-nowrap">{moneda(Number(it.costo_inventario))}</td>
                    <td className="p-3 text-right text-orange-600 whitespace-nowrap">{moneda(Number(it.costo_directo))}</td>
                    <td className={`p-3 text-right font-semibold whitespace-nowrap ${util >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {moneda(util)}
                    </td>
                    <td className={`p-3 text-right font-semibold ${margen >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {margen}%
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {ordenados.length > 0 && (
            <tfoot>
              <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                <td className="p-3" colSpan={5}>
                  Total · {items.length} {items.length === 1 ? "ítem" : "ítems"}
                </td>
                <td className="p-3 text-right whitespace-nowrap">{moneda(totales.ingreso)}</td>
                <td className="p-3 text-right text-orange-600 whitespace-nowrap">{moneda(totales.costo_inventario)}</td>
                <td className="p-3 text-right text-orange-600 whitespace-nowrap">{moneda(totales.costo_directo)}</td>
                <td className={`p-3 text-right whitespace-nowrap ${totales.utilidad >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {moneda(totales.utilidad)}
                </td>
                <td className={`p-3 text-right ${totales.margen >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {totales.margen}%
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
