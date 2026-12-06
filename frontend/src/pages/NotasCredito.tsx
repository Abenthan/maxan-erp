import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import BotonActualizar from "../components/BotonActualizar";
import { usePermiso } from "../context/AuthContext";
import {
  clasesEstado,
  etiquetaEstado,
  etiquetaTipo,
  formatFecha,
  formatMoneda,
  type FilaNotaCredito,
  type TipoNotaCredito,
} from "../lib/notasCredito";

interface FacturaOpcion {
  id: number;
  numero_completo: string;
  tercero: string;
}

export default function NotasCredito() {
  const api = useApi();
  const puedeGestionar = usePermiso("notas_credito.gestionar");
  const [searchParams, setSearchParams] = useSearchParams();

  const [tipo, setTipo] = useState<TipoNotaCredito>(
    searchParams.get("tipo") === "venta" ? "venta" : "compra"
  );
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [estado, setEstado] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [notas, setNotas] = useState<FilaNotaCredito[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [detalle, setDetalle] = useState<FilaNotaCredito | null>(null);
  const [detalleLoading, setDetalleLoading] = useState(false);
  const [detalleError, setDetalleError] = useState("");

  const [notaAVincular, setNotaAVincular] = useState<FilaNotaCredito | null>(null);
  const [facturas, setFacturas] = useState<FacturaOpcion[]>([]);
  const [facturaId, setFacturaId] = useState("");
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [accionError, setAccionError] = useState("");

  const cargar = useCallback(() => {
    setLoading(true);
    setError("");
    const params: Record<string, string> = {};
    if (q) params.q = q;
    if (estado) params.estado = estado;
    if (desde) params.desde = desde;
    if (hasta) params.hasta = hasta;

    api.get<FilaNotaCredito[]>(`/notas-credito/${tipo}`, params)
      .then(setNotas)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api, tipo, q, estado, desde, hasta]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const sinAplicar = useMemo(
    () => notas.filter((n) => n.estado === "sin_aplicar").length,
    [notas]
  );
  const totalAplicadas = useMemo(
    () => notas
      .filter((n) => n.estado === "aplicada")
      .reduce((sum, n) => sum + Number(n.valor_total || 0), 0),
    [notas]
  );

  function cambiarTipo(nuevoTipo: TipoNotaCredito) {
    setTipo(nuevoTipo);
    setQ("");
    setEstado("");
    setDesde("");
    setHasta("");
    setSearchParams({ tipo: nuevoTipo });
  }

  function limpiarFiltros() {
    setQ("");
    setEstado("");
    setDesde("");
    setHasta("");
  }

  async function verDetalle(nota: FilaNotaCredito) {
    setDetalle(null);
    setDetalleError("");
    setDetalleLoading(true);
    try {
      const data = await api.get<FilaNotaCredito>(`/notas-credito/${tipo}/${nota.id}`);
      setDetalle(data);
    } catch (e) {
      setDetalleError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setDetalleLoading(false);
    }
  }

  async function abrirVincular(nota: FilaNotaCredito) {
    setNotaAVincular(nota);
    setFacturaId("");
    setAccionError("");
    setCargandoFacturas(true);
    try {
      const data = tipo === "compra"
        ? await api.get<Array<{ id: number; numero_completo: string; proveedor: string }>>("/compras")
        : await api.get<Array<{ id: number; numero_completo: string; receptor: string }>>("/facturas");
      setFacturas(data.map((f) => ({
        id: f.id,
        numero_completo: f.numero_completo,
        tercero: tipo === "compra"
          ? (f as { proveedor: string }).proveedor
          : (f as { receptor: string }).receptor,
      })));
    } catch (e) {
      setAccionError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setCargandoFacturas(false);
    }
  }

  async function confirmarVinculo(e: React.FormEvent) {
    e.preventDefault();
    if (!notaAVincular || !facturaId) return;
    setGuardando(true);
    setAccionError("");
    try {
      await api.post(`/notas-credito/${tipo}/${notaAVincular.id}/vincular`,
        tipo === "compra" ? { factura_compra_id: Number(facturaId) } : { venta_id: Number(facturaId) });
      setNotaAVincular(null);
      await cargar();
    } catch (err) {
      setAccionError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setGuardando(false);
    }
  }

  async function anular(nota: FilaNotaCredito) {
    const confirmar = window.confirm(
      `¿Anular la nota crédito ${nota.numero}? ` +
      (tipo === "compra"
        ? "Se revertirán sus efectos sobre gastos e inventario."
        : "Se revertirán sus efectos sobre cartera e ingresos.")
    );
    if (!confirmar) return;
    setGuardando(true);
    setAccionError("");
    try {
      await api.post(`/notas-credito/${tipo}/${nota.id}/anular`);
      await cargar();
      if (detalle?.id === nota.id) setDetalle(null);
    } catch (e) {
      setAccionError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Notas crédito</h1>
          <p className="text-sm text-gray-500 mt-1">
            Registra, concilia y anula notas crédito de facturas de compra y venta.
          </p>
        </div>
        <div className="flex items-center gap-2">
        <BotonActualizar onClick={cargar} loading={loading} />
        {puedeGestionar && (
          <Link
            to={`/financiero/notas-credito/nueva?tipo=${tipo}`}
            className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors"
          >
            + Registrar NC
          </Link>
        )}
        </div>
      </div>

      <div className="flex gap-1 mb-5 border-b border-gray-200" role="tablist" aria-label="Tipo de nota crédito">
        {(["compra", "venta"] as TipoNotaCredito[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tipo === t}
            onClick={() => cambiarTipo(t)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
              tipo === t
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
          >
            {etiquetaTipo(t)}
          </button>
        ))}
      </div>

      {sinAplicar > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>{sinAplicar} {sinAplicar === 1 ? "nota crédito sin aplicar" : "notas crédito sin aplicar"}.</strong>{" "}
          Referencian facturas que aún no están registradas. Vincúlalas cuando cargues la factura.
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="nc-busqueda" className="block text-xs font-medium text-gray-500 mb-1">
              Buscar por número, factura o tercero
            </label>
            <input
              id="nc-busqueda"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="NCD4830, POB42676, proveedor..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="nc-estado" className="block text-xs font-medium text-gray-500 mb-1">Estado</label>
            <select
              id="nc-estado"
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Todos</option>
              <option value="aplicada">Aplicada</option>
              <option value="sin_aplicar">Sin aplicar</option>
              <option value="anulada">Anulada</option>
            </select>
          </div>
          <div>
            <label htmlFor="nc-desde" className="block text-xs font-medium text-gray-500 mb-1">Desde</label>
            <input
              id="nc-desde"
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="nc-hasta" className="block text-xs font-medium text-gray-500 mb-1">Hasta</label>
            <input
              id="nc-hasta"
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {(q || estado || desde || hasta) && (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="px-3 py-2 text-sm text-gray-500 hover:text-gray-800"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {accionError && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {accionError}
        </div>
      )}

      {loading && notas.length === 0 ? (
        <p className="text-gray-500 py-8 text-center">Cargando notas crédito...</p>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b text-left text-gray-600">
                  <th className="p-3 font-semibold">N° NC</th>
                  <th className="p-3 font-semibold">Fecha</th>
                  <th className="p-3 font-semibold">Factura</th>
                  <th className="p-3 font-semibold">{tipo === "compra" ? "Proveedor" : "Cliente"}</th>
                  <th className="p-3 font-semibold text-right">Valor</th>
                  <th className="p-3 font-semibold">Estado</th>
                  <th className="p-3 font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {notas.map((nota) => (
                  <tr key={nota.id} className="border-b hover:bg-gray-50 align-top">
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => verDetalle(nota)}
                        className="font-medium text-blue-700 hover:underline"
                      >
                        {nota.numero}
                      </button>
                      <div className="text-xs text-gray-400">{nota.items_count} ítem(s)</div>
                    </td>
                    <td className="p-3 text-gray-600 whitespace-nowrap">{formatFecha(nota.fecha_emision)}</td>
                    <td className="p-3">
                      <div className="font-medium">{nota.factura_numero || nota.ref_factura_numero || "—"}</div>
                      {!nota.factura_numero && (
                        <div className="text-xs text-amber-700">No registrada</div>
                      )}
                    </td>
                    <td className="p-3">{tipo === "compra" ? nota.proveedor : nota.cliente}</td>
                    <td className="p-3 text-right font-medium whitespace-nowrap">{formatMoneda(nota.valor_total)}</td>
                    <td className="p-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${clasesEstado(nota.estado)}`}>
                        {etiquetaEstado(nota.estado)}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => verDetalle(nota)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                        >
                          Ver
                        </button>
                        {puedeGestionar && nota.estado === "sin_aplicar" && (
                          <button
                            type="button"
                            onClick={() => abrirVincular(nota)}
                            className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-100 rounded-lg hover:bg-amber-200"
                          >
                            Vincular
                          </button>
                        )}
                        {puedeGestionar && nota.estado !== "anulada" && (
                          <button
                            type="button"
                            onClick={() => anular(nota)}
                            disabled={guardando}
                            className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
                          >
                            Anular
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {notas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-gray-400">
                      No hay notas crédito de {etiquetaTipo(tipo).toLowerCase()} con esos filtros.
                    </td>
                  </tr>
                )}
              </tbody>
              {notas.length > 0 && (
                <tfoot className="bg-gray-50 border-t text-xs text-gray-500">
                  <tr>
                    <td colSpan={4} className="p-3">{notas.length} registro(s)</td>
                    <td className="p-3 text-right font-semibold text-gray-700">
                      Aplicadas: {formatMoneda(totalAplicadas)}
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {detalleLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" role="dialog" aria-modal="true" aria-label="Cargando detalle">
          <div className="bg-white rounded-xl shadow-xl p-6 text-gray-600">Cargando detalle...</div>
        </div>
      )}

      {detalle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setDetalle(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="detalle-nc-title"
            className="bg-white rounded-xl shadow-xl border border-gray-200 w-full max-w-3xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 p-5">
              <div>
                <h2 id="detalle-nc-title" className="text-xl font-bold text-gray-900">NC {detalle.numero}</h2>
                <p className="text-sm text-gray-500 mt-1">
                  {etiquetaTipo(tipo)} · {formatFecha(detalle.fecha_emision)} · {formatMoneda(detalle.valor_total)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetalle(null)}
                aria-label="Cerrar detalle"
                className="text-gray-400 hover:text-gray-700 text-xl leading-none"
              >
                ×
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${clasesEstado(detalle.estado)}`}>
                  {etiquetaEstado(detalle.estado)}
                </span>
                {detalle.factura_numero && (
                  <span className="text-sm text-gray-600">Factura: <strong>{detalle.factura_numero}</strong></span>
                )}
                {!detalle.factura_numero && (
                  <span className="text-sm text-amber-800">Factura referenciada: {detalle.ref_factura_numero || "—"} (no registrada)</span>
                )}
              </div>

              {detalle.motivo && (
                <div className="rounded-lg bg-gray-50 border border-gray-200 p-3">
                  <p className="text-xs font-semibold text-gray-500 mb-1">MOTIVO</p>
                  <p className="text-sm text-gray-800 whitespace-pre-line">{detalle.motivo}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="border rounded-lg p-3">
                  <p className="text-xs font-semibold text-gray-500 mb-1">EMISOR</p>
                  <p className="font-medium">{detalle.emisor || detalle.proveedor || "—"}</p>
                </div>
                <div className="border rounded-lg p-3">
                  <p className="text-xs font-semibold text-gray-500 mb-1">RECEPTOR</p>
                  <p className="font-medium">{detalle.receptor || (tipo === "compra" ? detalle.proveedor : detalle.cliente) || "—"}</p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b text-left text-gray-600">
                      <th className="p-2 font-semibold">#</th>
                      <th className="p-2 font-semibold">Descripción</th>
                      <th className="p-2 font-semibold text-right">Cant.</th>
                      <th className="p-2 font-semibold text-right">Vr. unitario</th>
                      <th className="p-2 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detalle.items || []).map((item) => (
                      <tr key={item.id || item.numero_linea} className="border-b">
                        <td className="p-2">{item.numero_linea}</td>
                        <td className="p-2">
                          <div>{item.descripcion}</div>
                          <div className="text-xs text-gray-400">{item.producto_nombre || item.producto?.nombre || item.codigo_producto || "Sin producto asociado"}</div>
                        </td>
                        <td className="p-2 text-right">{item.cantidad}</td>
                        <td className="p-2 text-right">{formatMoneda(item.valor_unitario)}</td>
                        <td className="p-2 text-right font-medium">{formatMoneda(item.valor_linea)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ml-auto max-w-xs space-y-1 text-sm">
                {(detalle.impuestos || []).map((imp, idx) => (
                  <div key={imp.id || idx} className="flex justify-between text-gray-600">
                    <span>{imp.nombre_impuesto || imp.tipo_impuesto} ({imp.porcentaje}%)</span>
                    <span>{formatMoneda(imp.valor)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold border-t pt-2 mt-2">
                  <span>Total</span>
                  <span>{formatMoneda(detalle.valor_total)}</span>
                </div>
              </div>

              {detalle.cude && (
                <p className="text-xs text-gray-400 break-all">CUDE: {detalle.cude}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {detalleError && (
        <div role="alert" className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg bg-red-600 px-4 py-3 text-sm text-white shadow-lg">
          {detalleError}
        </div>
      )}

      {notaAVincular && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !guardando && setNotaAVincular(null)}>
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="vincular-nc-title"
            onSubmit={confirmarVinculo}
            className="bg-white rounded-xl shadow-xl border border-gray-200 w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="vincular-nc-title" className="text-lg font-bold text-gray-900 mb-2">
              Vincular NC {notaAVincular.numero}
            </h2>
            <p className="text-sm text-gray-500 mb-5">
              Selecciona la factura de {etiquetaTipo(tipo).toLowerCase()} a la que pertenece esta nota crédito.
              Al vincular se aplicarán sus efectos.
            </p>

            <label htmlFor="factura-vincular" className="block text-sm font-medium text-gray-700 mb-1">
              Factura
            </label>
            {cargandoFacturas ? (
              <p className="text-sm text-gray-500 py-2">Cargando facturas...</p>
            ) : (
              <select
                id="factura-vincular"
                value={facturaId}
                onChange={(e) => setFacturaId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Selecciona una factura</option>
                {facturas.map((f) => (
                  <option key={f.id} value={f.id}>{f.numero_completo} — {f.tercero}</option>
                ))}
              </select>
            )}

            {accionError && (
              <p role="alert" className="mt-3 text-sm text-red-600 whitespace-pre-line">{accionError}</p>
            )}

            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setNotaAVincular(null)}
                disabled={guardando}
                className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando || cargandoFacturas || !facturaId}
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {guardando ? "Vinculando..." : "Vincular y aplicar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
