import { useEffect, useState, useCallback, useMemo } from "react";
import { useApi } from "../context/ApiContext";
import BotonActualizar from "../components/BotonActualizar";
import SelectorPeriodo, { periodoInicial, rangoDePeriodo, etiquetaPeriodo, type Periodo } from "../components/SelectorPeriodo";
import TablaUtilidadItems, { type ItemUtilidad } from "../components/TablaUtilidadItems";
import DetalleUtilidadItem from "../components/DetalleUtilidadItem";
import { fechaDia } from "../lib/fechas";

type Vista = "factura" | "venta";
const VISTAS: { id: Vista; label: string }[] = [
  { id: "factura", label: "Por factura" },
  { id: "venta", label: "Por venta" },
];

interface FacturaUtilidad {
  id: number;
  numero_completo: string;
  fecha_emision: string;
  cliente: string;
  total_ingresos: number;
  total_notas_credito: number;
  total_costo_inventario: number;
  total_costo_directo: number;
  total_utilidad: number;
}

interface ResumenUtilidad {
  cantidad_facturas: number;
  total_ventas: number;
  total_notas_credito: number;
  total_costo_inventario: number;
  total_costo_directo: number;
  total_utilidad: number;
  margen_porcentaje: number;
}

interface LineaUtilidad {
  venta_item_id: number;
  descripcion: string;
  valor_linea: string;
  valor_linea_bruto: string;
  valor_notas_credito: string;
  producto_id: number | null;
  costo_inventario: string;
  costo_directo: string;
  utilidad: string;
}

interface UtilidadFactura {
  factura: {
    id: number;
    numero_completo: string;
    valor_subtotal: string;
    valor_total_impuestos: string;
    valor_a_pagar: string;
    valor_notas_credito: string;
    valor_neto: string;
  };
  resumen: {
    total_ingresos: number;
    total_costo_inventario: number;
    total_costo_directo: number;
    total_costos: number;
    total_utilidad: number;
    margen_porcentaje: number;
  };
  lineas: LineaUtilidad[];
}

function formatCurrency(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n);
}

export default function Utilidad() {
  const api = useApi();
  const [facturas, setFacturas] = useState<FacturaUtilidad[]>([]);
  // Tabla a mostrar: una fila por factura (documento) o una fila por venta (ítem / línea)
  const [vista, setVista] = useState<Vista>("factura");
  const [items, setItems] = useState<ItemUtilidad[]>([]);
  // Ítem abierto desde "Por venta" (detalle con sus gastos e inventario)
  const [itemSeleccionado, setItemSeleccionado] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [facturaData, setFacturaData] = useState<UtilidadFactura | null>(null);
  const [facturaLoading, setFacturaLoading] = useState(false);
  const [facturaError, setFacturaError] = useState("");
  const [sortKey, setSortKey] = useState("fecha_emision");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const sortedFacturas = useMemo(() => {
    const arr = [...facturas];
    arr.sort((a, b) => {
      const aVal = a[sortKey as keyof FacturaUtilidad] ?? "";
      const bVal = b[sortKey as keyof FacturaUtilidad] ?? "";
      let cmp = 0;
      if (typeof aVal === "string" && typeof bVal === "string") {
        cmp = aVal.localeCompare(bVal);
      } else {
        cmp = (aVal as number) - (bVal as number);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return arr;
  }, [facturas, sortKey, sortDir]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  function SortArrow({ col }: { col: string }) {
    if (sortKey !== col) return <span className="text-gray-300 ml-1">↕</span>;
    return <span className="text-blue-600 ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>;
  }

  const [busquedaAplicada, setBusquedaAplicada] = useState("");
  const [periodo, setPeriodo] = useState<Periodo>(periodoInicial);
  const [resumen, setResumen] = useState<ResumenUtilidad | null>(null);

  // Carga el totalizador del periodo y la lista de la vista elegida (periodo + búsqueda):
  // por factura → una fila por documento; por venta → una fila por ítem.
  const cargarFacturas = useCallback((q: string) => {
    setBusquedaAplicada(q);
    setLoading(true);
    setError("");
    const rango = rangoDePeriodo(periodo);
    const resumenP = api.get<ResumenUtilidad>("/facturacion/utilidad/resumen", rango);
    const listaP = vista === "venta"
      ? api.get<ItemUtilidad[]>("/facturacion/utilidad/items", { ...rango, q }).then((it) => { setItems(it); })
      : api.get<FacturaUtilidad[]>("/facturacion/utilidad/facturas", { ...rango, q }).then((f) => { setFacturas(f); });
    Promise.all([resumenP, listaP])
      .then(([r]) => setResumen(r))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api, periodo, vista]);

  // Al cambiar el periodo se recarga conservando la búsqueda aplicada.
  useEffect(() => {
    cargarFacturas(busquedaAplicada);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargarFacturas]);

  const seleccionarFactura = (id: number) => {
    setSelectedId(id);
    setFacturaLoading(true);
    setFacturaError("");
    setFacturaData(null);
    api.get<UtilidadFactura>(`/facturacion/${id}/utilidad`)
      .then(setFacturaData)
      .catch((e) => setFacturaError(e.message))
      .finally(() => setFacturaLoading(false));
  };

  const volver = () => {
    setSelectedId(null);
    setFacturaData(null);
  };

  if (itemSeleccionado) {
    return (
      <DetalleUtilidadItem
        itemId={itemSeleccionado}
        onVolver={() => setItemSeleccionado(null)}
        onVerVenta={(ventaId) => { setItemSeleccionado(null); seleccionarFactura(ventaId); }}
      />
    );
  }

  if (selectedId) {
    if (facturaLoading) {
      return (
        <div>
          <div className="flex items-center gap-3 mb-6">
            <button onClick={volver} className="text-sm text-blue-600 hover:text-blue-800 font-medium">← Volver</button>
            <h1 className="text-2xl font-bold text-gray-900">Cargando...</h1>
          </div>
        </div>
      );
    }
    if (facturaError) {
      return (
        <div>
          <div className="flex items-center gap-3 mb-6">
            <button onClick={volver} className="text-sm text-blue-600 hover:text-blue-800 font-medium">← Volver</button>
            <h1 className="text-2xl font-bold text-gray-900">Error</h1>
          </div>
          <p className="text-red-600">{facturaError}</p>
        </div>
      );
    }
    if (!facturaData) return null;

    const { factura, resumen, lineas } = facturaData;
    return (
      <div>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={volver} className="text-sm text-blue-600 hover:text-blue-800 font-medium">← Volver</button>
          <h1 className="text-2xl font-bold text-gray-900">Utilidad - {factura.numero_completo}</h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-4">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-xs text-gray-500 mb-1">Factura</div>
            <div className="font-semibold">{factura.numero_completo}</div>
            <div className="text-xs text-gray-400">{facturaData.factura.id}</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-xs text-gray-500 mb-1">Ingresos</div>
            <div className="font-semibold text-blue-600">{formatCurrency(resumen.total_ingresos)}</div>
            {Number(factura.valor_notas_credito) > 0 && (
              <div className="text-xs text-red-500 mt-1">NC: -{formatCurrency(Number(factura.valor_notas_credito))}</div>
            )}
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-xs text-gray-500 mb-1">Costos</div>
            <div className="font-semibold text-orange-600">
              {formatCurrency(resumen.total_costo_inventario)} + {formatCurrency(resumen.total_costo_directo)}
            </div>
            <div className="text-xs text-gray-400">Inv. + Directos</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-xs text-gray-500 mb-1">Utilidad</div>
            <div className={`font-semibold ${resumen.total_utilidad >= 0 ? "text-green-600" : "text-red-600"}`}>
              {formatCurrency(resumen.total_utilidad)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-xs text-gray-500 mb-1">Margen</div>
            <div className={`font-semibold ${resumen.margen_porcentaje >= 0 ? "text-green-600" : "text-red-600"}`}>
              {resumen.margen_porcentaje}%
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b text-left">
                  <th className="p-3 font-semibold text-gray-600">#</th>
                  <th className="p-3 font-semibold text-gray-600">Descripción</th>
                  <th className="p-3 font-semibold text-gray-600 text-right">Ingreso</th>
                  <th className="p-3 font-semibold text-gray-600 text-right">Costo Inventario</th>
                  <th className="p-3 font-semibold text-gray-600 text-right">Costo Directo</th>
                  <th className="p-3 font-semibold text-gray-600 text-right">Utilidad</th>
                </tr>
              </thead>
              <tbody>
                {lineas.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-gray-400">Sin datos</td></tr>
                ) : (
                  lineas.map((l, i) => {
                    const util = Number(l.utilidad);
                    return (
                      <tr key={l.venta_item_id} className="border-b hover:bg-gray-50">
                        <td className="p-3 text-gray-500">{i + 1}</td>
                        <td className="p-3">{l.descripcion}</td>
                        <td className="p-3 text-right">
                          <div>{formatCurrency(Number(l.valor_linea))}</div>
                          {Number(l.valor_notas_credito) > 0 && (
                            <div className="text-xs text-red-500">NC: -{formatCurrency(Number(l.valor_notas_credito))}</div>
                          )}
                        </td>
                        <td className="p-3 text-right">{formatCurrency(Number(l.costo_inventario))}</td>
                        <td className="p-3 text-right">{formatCurrency(Number(l.costo_directo))}</td>
                        <td className={`p-3 text-right font-semibold ${util >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {formatCurrency(util)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Utilidad</h1>
        <BotonActualizar onClick={() => cargarFacturas(busquedaAplicada)} loading={loading} />
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <SelectorPeriodo value={periodo} onChange={setPeriodo} />
      </div>

      {resumen && (
        <div className="mb-6">
          <p className="text-sm text-gray-500 mb-2">
            Totales de <span className="font-medium text-gray-700">{etiquetaPeriodo(periodo)}</span>
            {" · "}{resumen.cantidad_facturas} {resumen.cantidad_facturas === 1 ? "factura" : "facturas"}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Ventas</div>
              <div className="text-2xl font-bold text-gray-900">{formatCurrency(resumen.total_ventas)}</div>
              {resumen.total_notas_credito > 0 && (
                <div className="text-xs text-red-500 mt-1">NC: -{formatCurrency(resumen.total_notas_credito)}</div>
              )}
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Costos</div>
              <div className="text-2xl font-bold text-orange-600">
                {formatCurrency(resumen.total_costo_inventario + resumen.total_costo_directo)}
              </div>
              <div className="text-xs text-gray-400 mt-1">
                Inv. {formatCurrency(resumen.total_costo_inventario)} · Directo {formatCurrency(resumen.total_costo_directo)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Utilidad</div>
              <div className={`text-2xl font-bold ${resumen.total_utilidad >= 0 ? "text-green-600" : "text-red-600"}`}>
                {formatCurrency(resumen.total_utilidad)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="text-xs text-gray-500 mb-1">Margen</div>
              <div className={`text-2xl font-bold ${resumen.margen_porcentaje >= 0 ? "text-green-600" : "text-red-600"}`}>
                {resumen.margen_porcentaje}%
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-lg font-semibold text-gray-800">
          {vista === "factura" ? "Utilidad por factura" : "Utilidad por venta"}
        </h2>
        <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden" role="group" aria-label="Ver utilidad por">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={vista === v.id}
              onClick={() => setVista(v.id)}
              className={`px-3 py-2 text-sm border-l first:border-l-0 border-gray-300 ${
                vista === v.id ? "bg-blue-600 text-white font-semibold" : "bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="flex items-end gap-3">
          <div className="flex-1 max-w-sm">
            <label className="block text-xs font-medium text-gray-500 mb-1">
              {vista === "factura" ? "Buscar factura" : "Buscar venta"}
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && cargarFacturas(search)}
              placeholder={vista === "factura" ? "N° de factura o cliente..." : "N° de venta, cliente o descripción..."}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            onClick={() => cargarFacturas(search)}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            Buscar
          </button>
        </div>
      </div>

      {loading && (vista === "factura" ? facturas.length === 0 : items.length === 0) ? (
        <p className="text-gray-500">Cargando...</p>
      ) : error ? (
        <p className="text-red-600">{error}</p>
      ) : vista === "venta" ? (
        <TablaUtilidadItems
          items={items}
          vacio={`No hay ventas en este periodo${busquedaAplicada ? " con esa búsqueda" : ""}`}
          onSeleccionar={setItemSeleccionado}
        />
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b text-left">
                  <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("numero_completo")}>N° Factura <SortArrow col="numero_completo" /></th>
                  <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("fecha_emision")}>Fecha <SortArrow col="fecha_emision" /></th>
                  <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("cliente")}>Cliente <SortArrow col="cliente" /></th>
                  <th className="p-3 font-semibold text-gray-600 text-right cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("total_ingresos")}>Ingresos <SortArrow col="total_ingresos" /></th>
                  <th className="p-3 font-semibold text-gray-600 text-right cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("total_costo_inventario")}>Costo Inv. <SortArrow col="total_costo_inventario" /></th>
                  <th className="p-3 font-semibold text-gray-600 text-right cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("total_costo_directo")}>Costo Directo <SortArrow col="total_costo_directo" /></th>
                  <th className="p-3 font-semibold text-gray-600 text-right cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("total_utilidad")}>Utilidad <SortArrow col="total_utilidad" /></th>
                  <th className="p-3 font-semibold text-gray-600 text-right cursor-pointer select-none hover:text-gray-900" onClick={() => toggleSort("margen")}>Margen <SortArrow col="margen" /></th>
                </tr>
              </thead>
              <tbody>
                {sortedFacturas.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-gray-400">No hay facturas en este periodo{busquedaAplicada ? " con esa búsqueda" : ""}</td></tr>
                ) : (
                  sortedFacturas.map((f) => {
                    const util = Number(f.total_utilidad);
                    const margen = f.total_ingresos > 0 ? Math.round((util / f.total_ingresos) * 10000) / 100 : 0;
                    return (
                      <tr
                        key={f.id}
                        className="border-b hover:bg-blue-50 cursor-pointer"
                        onClick={() => seleccionarFactura(f.id)}
                      >
                        <td className="p-3 font-medium text-blue-600">{f.numero_completo}</td>
                        <td className="p-3 text-gray-500">{fechaDia(f.fecha_emision)}</td>
                        <td className="p-3">{f.cliente || "-"}</td>
                        <td className="p-3 text-right">
                          <div>{formatCurrency(f.total_ingresos)}</div>
                          {f.total_notas_credito > 0 && (
                            <div className="text-xs text-red-500">NC: -{formatCurrency(f.total_notas_credito)}</div>
                          )}
                        </td>
                        <td className="p-3 text-right text-orange-600">{formatCurrency(f.total_costo_inventario)}</td>
                        <td className="p-3 text-right text-orange-600">{formatCurrency(f.total_costo_directo)}</td>
                        <td className={`p-3 text-right font-semibold ${util >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {formatCurrency(util)}
                        </td>
                        <td className={`p-3 text-right font-semibold ${margen >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {margen}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
