import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import BotonActualizar from "../components/BotonActualizar";
import { usePermiso } from "../context/AuthContext";
import {
  clasesEstado,
  formatFecha,
  formatMoneda,
  type Anticipo,
  type AnticipoDetalle,
  type FacturaPendienteAnticipo,
} from "../lib/anticipos";

export default function Anticipos() {
  const api = useApi();
  const navigate = useNavigate();
  const puedeGestionar = usePermiso("cartera.gestionar");

  const [anticipos, setAnticipos] = useState<Anticipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  const [filtroCliente, setFiltroCliente] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");

  const cargar = useCallback(() => {
    setLoading(true);
    setError("");
    const params: Record<string, string> = {};
    if (filtroEstado === "todos") {
      params.incluir_anulados = "true";
    } else if (filtroEstado) {
      params.estado = filtroEstado;
    }
    if (fechaDesde) params.fecha_desde = fechaDesde;
    if (fechaHasta) params.fecha_hasta = fechaHasta;

    api
      .get<Anticipo[]>("/cartera/anticipos", params)
      .then(setAnticipos)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api, filtroEstado, fechaDesde, fechaHasta]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filtrados = useMemo(() => {
    if (!filtroCliente) return anticipos;
    const t = filtroCliente.toLowerCase();
    return anticipos.filter(
      (a) =>
        a.cliente.toLowerCase().includes(t) ||
        (a.nit_cliente ?? "").toLowerCase().includes(t)
    );
  }, [anticipos, filtroCliente]);

  const totales = useMemo(() => {
    return filtrados.reduce(
      (acc, a) => ({
        disponible: acc.disponible + Number(a.disponible || 0),
        valor: acc.valor + Number(a.valor_total || 0),
        activos: acc.activos + (a.anulado ? 0 : 1),
      }),
      { disponible: 0, valor: 0, activos: 0 }
    );
  }, [filtrados]);

  // ---------------------------------------------------------------
  // Aplicar anticipo
  // ---------------------------------------------------------------
  const [aplicando, setAplicando] = useState<Anticipo | null>(null);
  const [facturas, setFacturas] = useState<FacturaPendienteAnticipo[]>([]);
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [montos, setMontos] = useState<Record<number, string>>({});
  const [guardando, setGuardando] = useState(false);

  const abrirAplicar = async (a: Anticipo) => {
    setAplicando(a);
    setFacturas([]);
    setMontos({});
    setError("");
    setCargandoFacturas(true);
    try {
      const data = await api.get<FacturaPendienteAnticipo[]>(
        `/cartera/clientes-deuda/${a.cliente_id}/facturas`
      );
      setFacturas(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al cargar facturas");
    } finally {
      setCargandoFacturas(false);
    }
  };

  const totalAplicar = useMemo(
    () => Object.values(montos).reduce((s, v) => s + (parseFloat(v) || 0), 0),
    [montos]
  );

  const disponible = Number(aplicando?.disponible || 0);
  const restante = disponible - totalAplicar;

  function handleMonto(ventaId: number, valor: string) {
    const f = facturas.find((ff) => ff.venta_id === ventaId);
    if (!f) return;
    const saldo = Math.max(Number(f.saldo_pendiente), 0);
    const v = Math.min(Math.max(parseFloat(valor) || 0, 0), saldo);
    setMontos((prev) => ({ ...prev, [ventaId]: v ? String(v) : "" }));
  }

  function aplicarTodo() {
    let restanteLocal = disponible;
    const nuevos: Record<number, string> = {};
    facturas.forEach((f) => {
      const saldo = Math.max(Number(f.saldo_pendiente), 0);
      const monto = Math.min(saldo, restanteLocal);
      if (monto > 0) {
        nuevos[f.venta_id] = monto.toFixed(2);
        restanteLocal -= monto;
      }
    });
    setMontos(nuevos);
  }

  async function confirmarAplicar(e: React.FormEvent) {
    e.preventDefault();
    if (!aplicando) return;
    const aplicaciones = Object.entries(montos)
      .map(([ventaId, valor]) => ({
        venta_id: parseInt(ventaId, 10),
        valor_aplicado: parseFloat(valor) || 0,
      }))
      .filter((a) => a.valor_aplicado > 0);

    if (aplicaciones.length === 0) {
      setError("Indica al menos un valor a aplicar");
      return;
    }
    if (totalAplicar > disponible + 0.01) {
      setError("El total a aplicar supera el disponible del anticipo");
      return;
    }

    setGuardando(true);
    setError("");
    try {
      await api.post(`/cartera/anticipos/${aplicando.id}/aplicar`, { aplicaciones });
      setAplicando(null);
      setMensaje("Anticipo aplicado correctamente");
      cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al aplicar el anticipo");
    } finally {
      setGuardando(false);
    }
  }

  // ---------------------------------------------------------------
  // Detalle / desaplicar / anular
  // ---------------------------------------------------------------
  const [detalle, setDetalle] = useState<AnticipoDetalle | null>(null);

  const abrirDetalle = async (id: number) => {
    setError("");
    try {
      const data = await api.get<AnticipoDetalle>(`/cartera/anticipos/${id}`);
      setDetalle(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al cargar el anticipo");
    }
  };

  async function desaplicar(aplicacionId: number) {
    if (!detalle) return;
    if (!confirm("¿Revertir esta aplicación? El saldo de la factura volverá a aumentar.")) return;
    setError("");
    try {
      await api.del(`/cartera/anticipos/${detalle.id}/aplicaciones/${aplicacionId}`);
      setMensaje("Aplicación revertida");
      const actualizado = await api.get<AnticipoDetalle>(`/cartera/anticipos/${detalle.id}`);
      setDetalle(actualizado);
      cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al desaplicar");
    }
  }

  async function anular(id: number) {
    if (!confirm("¿Anular este anticipo? Esta acción no se puede deshacer.")) return;
    setError("");
    try {
      await api.post(`/cartera/anticipos/${id}/anular`);
      setDetalle(null);
      setMensaje("Anticipo anulado");
      cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al anular el anticipo");
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Anticipos</h1>
          <p className="text-sm text-gray-500">Cobros recibidos pendientes de aplicar a facturas</p>
        </div>
        <div className="flex items-center gap-2">
        <BotonActualizar onClick={cargar} loading={loading} />
        {puedeGestionar && (
          <button
            onClick={() => navigate("/financiero/cartera/anticipos/nuevo")}
            className="px-4 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700"
          >
            + Nuevo anticipo
          </button>
        )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>
      )}
      {mensaje && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded text-sm text-green-700">{mensaje}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs font-medium text-gray-500 uppercase">Disponible</p>
          <p className="text-xl font-bold text-purple-700">{formatMoneda(totales.disponible)}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs font-medium text-gray-500 uppercase">Anticipos activos</p>
          <p className="text-xl font-bold text-gray-800">{totales.activos}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs font-medium text-gray-500 uppercase">Valor recibido</p>
          <p className="text-xl font-bold text-gray-800">{formatMoneda(totales.valor)}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Cliente</label>
            <input
              type="text"
              value={filtroCliente}
              onChange={(e) => setFiltroCliente(e.target.value)}
              placeholder="Nombre o NIT..."
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Estado</label>
            <select
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              <option value="">Activos</option>
              <option value="Disponible">Disponible</option>
              <option value="Parcial">Parcial</option>
              <option value="Aplicado">Aplicado</option>
              <option value="Anulado">Anulado</option>
              <option value="todos">Todos</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Fecha desde</label>
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Fecha hasta</label>
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <button
            onClick={() => {
              setFiltroCliente("");
              setFiltroEstado("");
              setFechaDesde("");
              setFechaHasta("");
            }}
            className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className="p-3 font-semibold text-gray-600">Fecha</th>
                <th className="p-3 font-semibold text-gray-600">Cliente</th>
                <th className="p-3 font-semibold text-gray-600">Medio</th>
                <th className="p-3 font-semibold text-gray-600">Referencia</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Valor</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Aplicado</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Disponible</th>
                <th className="p-3 font-semibold text-gray-600">Estado</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading && anticipos.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-400">Cargando...</td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-400">
                    {anticipos.length === 0 ? "No hay anticipos registrados" : "No se encontraron anticipos con esos filtros"}
                  </td>
                </tr>
              ) : (
                filtrados.map((a) => (
                  <tr key={a.id} className={`border-b hover:bg-gray-50 ${a.anulado ? "opacity-60" : ""}`}>
                    <td className="p-3">{formatFecha(a.fecha_pago)}</td>
                    <td className="p-3">
                      <div className="font-medium">{a.cliente}</div>
                      <div className="text-xs text-gray-500">{a.nit_cliente ?? ""}</div>
                    </td>
                    <td className="p-3 text-gray-600">{a.medio_pago || "-"}</td>
                    <td className="p-3 text-gray-500 text-xs">{a.referencia || "-"}</td>
                    <td className="p-3 text-right">{formatMoneda(a.valor_total)}</td>
                    <td className="p-3 text-right text-gray-600">{formatMoneda(a.total_aplicado)}</td>
                    <td className="p-3 text-right font-semibold text-purple-700">{formatMoneda(a.disponible)}</td>
                    <td className="p-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${clasesEstado(a.estado)}`}>
                        {a.estado}
                      </span>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => abrirDetalle(a.id)}
                        className="px-2 py-1 text-xs rounded border border-gray-300 text-gray-600 hover:bg-gray-50 mr-1"
                      >
                        Ver
                      </button>
                      {puedeGestionar && !a.anulado && Number(a.disponible) > 0 && (
                        <button
                          onClick={() => abrirAplicar(a)}
                          className="px-2 py-1 text-xs rounded bg-purple-600 text-white hover:bg-purple-700 mr-1"
                        >
                          Aplicar
                        </button>
                      )}
                      {puedeGestionar && !a.anulado && Number(a.facturas_aplicadas) === 0 && (
                        <button
                          onClick={() => anular(a.id)}
                          className="px-2 py-1 text-xs rounded border border-red-300 text-red-700 hover:bg-red-50"
                        >
                          Anular
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal aplicar */}
      {aplicando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setAplicando(null)}>
          <div
            className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-semibold text-gray-800">Aplicar anticipo</h2>
              <button onClick={() => setAplicando(null)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">
                &times;
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-1">{aplicando.cliente}</p>
            <p className="text-sm mb-4">
              Disponible: <span className="font-semibold text-purple-700">{formatMoneda(disponible)}</span>
              {" · "}A aplicar: <span className="font-semibold">{formatMoneda(totalAplicar)}</span>
              {" · "}Restante:{" "}
              <span className={`font-semibold ${restante < -0.01 ? "text-red-600" : "text-gray-800"}`}>
                {formatMoneda(restante)}
              </span>
            </p>

            {cargandoFacturas ? (
              <p className="p-6 text-center text-gray-400">Cargando facturas...</p>
            ) : facturas.length === 0 ? (
              <p className="p-6 text-center text-gray-400">El cliente no tiene facturas pendientes.</p>
            ) : (
              <form onSubmit={confirmarAplicar}>
                <div className="flex justify-end mb-2">
                  <button
                    type="button"
                    onClick={aplicarTodo}
                    className="text-xs text-purple-700 hover:text-purple-900 font-medium"
                  >
                    Aplicar todo lo posible
                  </button>
                </div>
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 border-b text-left">
                        <th className="p-2 font-semibold text-gray-600">Factura</th>
                        <th className="p-2 font-semibold text-gray-600">Vence</th>
                        <th className="p-2 font-semibold text-gray-600 text-right">Saldo</th>
                        <th className="p-2 font-semibold text-gray-600 text-right">Aplicar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {facturas.map((f) => (
                        <tr key={f.venta_id} className="border-b last:border-0">
                          <td className="p-2">{f.numero_completo}</td>
                          <td className="p-2 text-gray-500">{formatFecha(f.fecha_vencimiento_pago)}</td>
                          <td className="p-2 text-right">{formatMoneda(f.saldo_pendiente)}</td>
                          <td className="p-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              max={Number(f.saldo_pendiente)}
                              value={montos[f.venta_id] || ""}
                              onChange={(e) => handleMonto(f.venta_id, e.target.value)}
                              placeholder="0"
                              className="w-28 px-2 py-1 text-sm text-right border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-purple-500"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setAplicando(null)}
                    className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardando}
                    className="px-6 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700 disabled:opacity-50"
                  >
                    {guardando ? "Aplicando..." : "Aplicar"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal detalle */}
      {detalle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setDetalle(null)}>
          <div
            className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-800">Anticipo #{detalle.id}</h2>
              <button onClick={() => setDetalle(null)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">
                &times;
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm mb-4">
              <div>
                <p className="text-xs text-gray-500">Cliente</p>
                <p className="font-medium">{detalle.cliente}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Fecha</p>
                <p className="font-medium">{formatFecha(detalle.fecha_pago)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Valor</p>
                <p className="font-medium">{formatMoneda(detalle.valor_total)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Disponible</p>
                <p className="font-semibold text-purple-700">{formatMoneda(detalle.disponible)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Medio</p>
                <p className="font-medium">{detalle.medio_pago || "-"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Referencia</p>
                <p className="font-medium">{detalle.referencia || "-"}</p>
              </div>
            </div>

            <div className="border-t pt-3">
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Facturas aplicadas</h3>
              {detalle.aplicaciones.length === 0 ? (
                <p className="text-sm text-gray-400 py-3">Este anticipo aún no tiene aplicaciones.</p>
              ) : (
                <div className="space-y-2">
                  {detalle.aplicaciones.map((app) => (
                    <div key={app.id} className="flex items-center justify-between bg-gray-50 rounded p-2 text-sm">
                      <div>
                        <div className="font-medium">{app.factura_numero}</div>
                        <div className="text-xs text-gray-500">
                          {formatFecha(app.factura_fecha)} · saldo {formatMoneda(app.saldo_pendiente)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-medium">{formatMoneda(app.valor_aplicado)}</span>
                        {puedeGestionar && !detalle.anulado && (
                          <button
                            onClick={() => desaplicar(app.id)}
                            className="px-2 py-1 text-xs rounded border border-red-300 text-red-700 hover:bg-red-50"
                          >
                            Desaplicar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-4">
              {puedeGestionar && !detalle.anulado && detalle.aplicaciones.length === 0 && (
                <button
                  onClick={() => anular(detalle.id)}
                  className="px-4 py-2 text-sm rounded-lg border border-red-300 text-red-700 hover:bg-red-50 mr-auto"
                >
                  Anular anticipo
                </button>
              )}
              {puedeGestionar && !detalle.anulado && Number(detalle.disponible) > 0 && (
                <button
                  onClick={() => {
                    const a = detalle;
                    setDetalle(null);
                    abrirAplicar(a);
                  }}
                  className="px-4 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700"
                >
                  Aplicar
                </button>
              )}
              <button
                onClick={() => setDetalle(null)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
