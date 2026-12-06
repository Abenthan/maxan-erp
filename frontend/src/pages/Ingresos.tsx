import { useCallback, useEffect, useMemo, useState } from "react";
import { useApi } from "../context/ApiContext";
import BotonActualizar from "../components/BotonActualizar";
import SelectorPeriodo, { periodoInicial, rangoDePeriodo, etiquetaPeriodo, type Periodo } from "../components/SelectorPeriodo";

/**
 * Ingresos = dinero recibido de clientes (pagos de cartera y anticipos, sin anulados),
 * por fecha de pago. Totalizador del periodo arriba y lista de ingresos abajo.
 */
interface Ingreso {
  id: number;
  fecha_pago: string;
  cliente_id: number;
  cliente: string;
  nit_cliente: string | null;
  medio_pago: string | null;
  referencia: string | null;
  valor_total: string;
  total_aplicado: string;
  sin_aplicar: string;
  facturas_aplicadas: number;
  es_anticipo: boolean;
}

interface ResumenIngresos {
  cantidad: number;
  clientes: number;
  total: number;
  total_pagos: number;
  total_anticipos: number;
  por_medio: { medio_pago: string; cantidad: number; total: number }[];
}

type SortKey = "fecha_pago" | "cliente" | "medio_pago" | "referencia" | "valor_total" | "total_aplicado";

function formatCurrency(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n);
}

export default function Ingresos() {
  const api = useApi();
  const [periodo, setPeriodo] = useState<Periodo>(periodoInicial);
  const [resumen, setResumen] = useState<ResumenIngresos | null>(null);
  const [ingresos, setIngresos] = useState<Ingreso[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("fecha_pago");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const cargar = useCallback(() => {
    setLoading(true);
    setError("");
    api.get<{ resumen: ResumenIngresos; ingresos: Ingreso[] }>("/cartera/ingresos", rangoDePeriodo(periodo))
      .then((r) => { setResumen(r.resumen); setIngresos(r.ingresos); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api, periodo]);

  useEffect(() => { cargar(); }, [cargar]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column) return <span className="text-gray-300 ml-1">↕</span>;
    return <span className="text-blue-600 ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>;
  }

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = !q
      ? ingresos
      : ingresos.filter((i) =>
          i.cliente.toLowerCase().includes(q) ||
          (i.nit_cliente || "").toLowerCase().includes(q) ||
          (i.referencia || "").toLowerCase().includes(q) ||
          (i.medio_pago || "").toLowerCase().includes(q)
        );
    return [...lista].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "valor_total":
        case "total_aplicado":
          cmp = Number(a[sortKey]) - Number(b[sortKey]);
          break;
        default:
          cmp = String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""));
      }
      if (cmp === 0) cmp = a.id - b.id;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [ingresos, busqueda, sortKey, sortDir]);

  const totalFiltrado = useMemo(() => filtrados.reduce((s, i) => s + Number(i.valor_total), 0), [filtrados]);

  if (loading && !resumen) return <p className="text-gray-500">Cargando ingresos...</p>;

  const th = "p-3 font-semibold text-gray-600 cursor-pointer select-none hover:text-gray-900";

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Ingresos</h1>
          <p className="text-sm text-gray-500">Dinero recibido de clientes: pagos de cartera y anticipos (sin anulados)</p>
        </div>
        <BotonActualizar onClick={cargar} loading={loading} />
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <SelectorPeriodo value={periodo} onChange={setPeriodo} />
      </div>

      {resumen && (
        <div className="mb-6">
          <p className="text-sm text-gray-500 mb-2">
            Totales de <span className="font-medium text-gray-700">{etiquetaPeriodo(periodo)}</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Total recibido</div>
              <div className="text-2xl font-bold text-green-600">{formatCurrency(resumen.total)}</div>
              <div className="text-xs text-gray-400 mt-1">
                {resumen.cantidad} {resumen.cantidad === 1 ? "ingreso" : "ingresos"} · {resumen.clientes} {resumen.clientes === 1 ? "cliente" : "clientes"}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Pagos de facturas</div>
              <div className="text-2xl font-bold text-gray-900">{formatCurrency(resumen.total_pagos)}</div>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Anticipos</div>
              <div className="text-2xl font-bold text-purple-600">{formatCurrency(resumen.total_anticipos)}</div>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-2">Por medio de pago</div>
              {resumen.por_medio.length === 0 ? (
                <div className="text-sm text-gray-400">—</div>
              ) : (
                <div className="space-y-1">
                  {resumen.por_medio.map((m) => (
                    <div key={m.medio_pago} className="flex justify-between gap-2 text-sm">
                      <span className="text-gray-600 truncate">{m.medio_pago}</span>
                      <span className="font-medium text-gray-900 tabular-nums">{formatCurrency(m.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <h2 className="text-lg font-semibold text-gray-800 mb-3">Detalle de ingresos</h2>
      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px] max-w-md">
            <label className="block text-xs font-medium text-gray-500 mb-1">Buscar</label>
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Cliente, NIT, referencia o medio de pago..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {busqueda && (
            <button onClick={() => setBusqueda("")} className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700">
              Limpiar
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className={th} onClick={() => toggleSort("fecha_pago")}>Fecha<SortIcon column="fecha_pago" /></th>
                <th className={th} onClick={() => toggleSort("cliente")}>Cliente<SortIcon column="cliente" /></th>
                <th className={th} onClick={() => toggleSort("medio_pago")}>Medio<SortIcon column="medio_pago" /></th>
                <th className={th} onClick={() => toggleSort("referencia")}>Referencia<SortIcon column="referencia" /></th>
                <th className="p-3 font-semibold text-gray-600">Tipo</th>
                <th className={`${th} text-right`} onClick={() => toggleSort("total_aplicado")}>Aplicado<SortIcon column="total_aplicado" /></th>
                <th className={`${th} text-right`} onClick={() => toggleSort("valor_total")}>Valor<SortIcon column="valor_total" /></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-gray-400">
                    {ingresos.length === 0 ? "No hay ingresos en este periodo" : "No se encontraron ingresos con esa búsqueda"}
                  </td>
                </tr>
              ) : (
                filtrados.map((i) => (
                  <tr key={i.id} className="border-b hover:bg-gray-50">
                    <td className="p-3 text-gray-600 whitespace-nowrap">{new Date(i.fecha_pago + "T00:00:00").toLocaleDateString("es-CO")}</td>
                    <td className="p-3">
                      <div className="font-medium">{i.cliente}</div>
                      {i.nit_cliente && <div className="text-xs text-gray-400">{i.nit_cliente}</div>}
                    </td>
                    <td className="p-3 text-gray-600">{i.medio_pago || "—"}</td>
                    <td className="p-3 text-gray-600">{i.referencia || "—"}</td>
                    <td className="p-3">
                      {i.es_anticipo ? (
                        <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-800">Anticipo</span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                          Pago{i.facturas_aplicadas > 0 ? ` · ${i.facturas_aplicadas} fact.` : ""}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right text-gray-600">
                      {formatCurrency(Number(i.total_aplicado))}
                      {Number(i.sin_aplicar) > 0 && (
                        <div className="text-xs text-amber-600">Sin aplicar: {formatCurrency(Number(i.sin_aplicar))}</div>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold text-gray-900">{formatCurrency(Number(i.valor_total))}</td>
                  </tr>
                ))
              )}
            </tbody>
            {filtrados.length > 0 && (
              <tfoot>
                <tr className="bg-gray-50 border-t">
                  <td colSpan={6} className="p-3 text-right text-sm font-semibold text-gray-600">
                    Total ({filtrados.length})
                  </td>
                  <td className="p-3 text-right font-bold text-green-700">{formatCurrency(totalFiltrado)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
