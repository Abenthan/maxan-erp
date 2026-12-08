import { useEffect, useState, useMemo, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import BotonActualizar from "../components/BotonActualizar";
import { usePermiso } from "../context/AuthContext";

interface Producto {
  id: number;
  codigo: string;
  nombre: string;
}

interface Categoria {
  id: number;
  nombre: string;
}

interface Clasificacion {
  id: number;
  nombre: string;
}

interface VentaItemInfo {
  id: number;
  venta_id: number;
  numero_linea: number;
  descripcion: string;
  valor_linea: string;
  producto_id: number | null;
  numero_completo: string;
  fecha_emision: string;
  cufe: string | null;
  cliente: string;
  nit_cliente: string;
  consumido: boolean;
}

interface Gasto {
  id: number;
  descripcion: string;
  clasificacion: string;
  cantidad: string;
  valor_unitario: string;
  valor_total: string;
  fecha: string;
  factura_compra_id: number | null;
  producto_id: number | null;
  codigo_producto: string | null;
  venta_item_id: number | null;
}

function formatCurrency(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n);
}

const clasifBadge: Record<string, string> = {
  Suministros: "bg-blue-100 text-blue-800",
  Operacional: "bg-amber-100 text-amber-800",
  Administrativo: "bg-purple-100 text-purple-800",
};

export default function Gestos() {
  const navigate = useNavigate();
  const api = useApi();
  const puedeGestionar = usePermiso("gastos.gestionar");
  const [searchParams, setSearchParams] = useSearchParams();
  const filtroProductoId = searchParams.get("producto_id") || "";
  const filtroProductoNombre = searchParams.get("nombre") || "";
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [clasificaciones, setClasificaciones] = useState<Clasificacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filtroDesc, setFiltroDesc] = useState("");
  const [filtroFechaDesde, setFiltroFechaDesde] = useState("");
  const [filtroFechaHasta, setFiltroFechaHasta] = useState("");

  const [editId, setEditId] = useState<number | null>(null);
  const [desc, setDesc] = useState("");
  const [clasif, setClasif] = useState("Administrativo");
  const [cant, setCant] = useState("1");
  const [vrUnit, setVrUnit] = useState("");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [productoId, setProductoId] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [sortKey, setSortKey] = useState<keyof Gasto>("fecha");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [prodCodigo, setProdCodigo] = useState("");
  const [prodNombre, setProdNombre] = useState("");
  const [prodCategoria, setProdCategoria] = useState("");
  const [prodUnidad, setProdUnidad] = useState("UND");
  const [prodInventariable, setProdInventariable] = useState(true);
  const [creandoProducto, setCreandoProducto] = useState(false);

  const [showClasifModal, setShowClasifModal] = useState(false);
  const [nuevaClasif, setNuevaClasif] = useState("");

  const [vinculoModalOpen, setVinculoModalOpen] = useState(false);
  const [vinculoGastoId, setVinculoGastoId] = useState<number | null>(null);
  const [ventaModalGasto, setVentaModalGasto] = useState<Gasto | null>(null);

  const cargar = useCallback(() => {
    setLoading(true);
    const params: Record<string, string> = {};
    if (filtroProductoId) params.producto_id = filtroProductoId;
    Promise.all([
      api.get<Gasto[]>("/gastos", params),
      api.get<Producto[]>("/productos"),
      api.get<Categoria[]>("/productos/categorias"),
      api.get<Clasificacion[]>("/gastos/clasificaciones"),
    ])
      .then(([g, p, c, cl]) => { setGastos(g); setProductos(p); setCategorias(c); setClasificaciones(cl); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api, filtroProductoId]);

  useEffect(() => { cargar(); }, [cargar]);

  function limpiarForm() {
    setEditId(null);
    setEditModalOpen(false);
    setDesc("");
    setClasif("Administrativo");
    setCant("1");
    setVrUnit("");
    setFecha(new Date().toISOString().slice(0, 10));
    setProductoId("");
  }

  function toggleSort(key: keyof Gasto) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function SortIcon({ column }: { column: keyof Gasto }) {
    if (sortKey !== column) return <span className="text-gray-300 ml-1">↕</span>;
    return <span className="text-blue-600 ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>;
  }

  const filtrados = useMemo(() => {
    const filtrados = gastos.filter((g) => {
      const matchDesc = !filtroDesc
        || g.descripcion.toLowerCase().includes(filtroDesc.toLowerCase());
      const matchDesde = !filtroFechaDesde || g.fecha >= filtroFechaDesde;
      const matchHasta = !filtroFechaHasta || g.fecha <= filtroFechaHasta;
      return matchDesc && matchDesde && matchHasta;
    });
    return [...filtrados].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "id":
          cmp = a.id - b.id;
          break;
        case "fecha":
          cmp = a.fecha.localeCompare(b.fecha);
          break;
        case "descripcion":
          cmp = a.descripcion.localeCompare(b.descripcion);
          break;
        case "clasificacion":
          cmp = a.clasificacion.localeCompare(b.clasificacion);
          break;
        case "cantidad":
          cmp = Number(a.cantidad) - Number(b.cantidad);
          break;
        case "valor_unitario":
          cmp = Number(a.valor_unitario) - Number(b.valor_unitario);
          break;
        case "valor_total":
          cmp = Number(a.valor_total) - Number(b.valor_total);
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [gastos, filtroDesc, filtroFechaDesde, filtroFechaHasta, sortKey, sortDir]);

  const totalCalculado = useMemo(() => {
    const c = parseFloat(cant) || 0;
    const u = parseFloat(vrUnit) || 0;
    return c * u;
  }, [cant, vrUnit]);

  function seleccionar(g: Gasto) {
    setEditId(g.id);
    setEditModalOpen(true);
    setDesc(g.descripcion);
    setClasif(g.clasificacion === "Suministros" ? "Administrativo" : g.clasificacion);
    setCant(Number(g.cantidad).toString());
    setVrUnit(Number(g.valor_unitario).toString());
    setFecha(g.fecha.slice(0, 10));
    setProductoId(g.producto_id ? String(g.producto_id) : "");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!desc.trim() || !vrUnit) return;

    setGuardando(true);
    setError("");
    try {
      const body: Record<string, unknown> = {
        descripcion: desc.trim(),
        clasificacion: clasif,
        cantidad: parseFloat(cant),
        valor_unitario: parseFloat(vrUnit),
        valor_total: totalCalculado,
        fecha,
      };
      if (productoId) {
        body.producto_id = parseInt(productoId, 10);
        body.clasificacion = undefined;
      }
      if (editId) {
        await api.put(`/gastos/${editId}`, body);
      } else {
        await api.post("/gastos", body);
      }
      limpiarForm();
      cargar();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setGuardando(false);
    }
  }

  async function handleDelete() {
    if (!editId) return;
    if (!confirm("¿Estás seguro de eliminar este gasto?")) return;
    setGuardando(true);
    setError("");
    try {
      await api.del(`/gastos/${editId}`);
      limpiarForm();
      cargar();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al eliminar");
    } finally {
      setGuardando(false);
    }
  }

  async function handleQuickCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!prodCodigo.trim() || !prodNombre.trim()) return;
    setCreandoProducto(true);
    setError("");
    try {
      const nuevo = await api.post<Producto>("/productos", {
        codigo: prodCodigo.trim(),
        nombre: prodNombre.trim(),
        categoria: prodCategoria || undefined,
        unidad_medida: prodUnidad,
        inventariable: prodInventariable,
      });
      const actualizados = [...productos, nuevo].sort((a, b) => a.nombre.localeCompare(b.nombre));
      setProductos(actualizados);
      setProductoId(String(nuevo.id));
      setShowModal(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al crear producto");
    } finally {
      setCreandoProducto(false);
    }
  }

  if (loading && gastos.length === 0) return <p className="text-gray-500">Cargando gastos...</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Gastos</h1>
        <div className="flex items-center gap-2">
        <BotonActualizar onClick={cargar} loading={loading} />
        {puedeGestionar && (
          <button
            onClick={() => navigate("/financiero/nuevo-gasto")}
            className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
          >
            + Nuevo Gasto
          </button>
        )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Buscar por descripción</label>
            <input
              type="text"
              value={filtroDesc}
              onChange={(e) => setFiltroDesc(e.target.value)}
              placeholder="Descripción..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Fecha desde</label>
            <input
              type="date"
              value={filtroFechaDesde}
              onChange={(e) => setFiltroFechaDesde(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Fecha hasta</label>
            <input
              type="date"
              value={filtroFechaHasta}
              onChange={(e) => setFiltroFechaHasta(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {(filtroDesc || filtroFechaDesde || filtroFechaHasta || filtroProductoId) && (
            <button
              onClick={() => { setFiltroDesc(""); setFiltroFechaDesde(""); setFiltroFechaHasta(""); setSearchParams({}); }}
              className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
            >
              Limpiar
            </button>
          )}
        </div>
        {filtroProductoId && (
          <div className="mt-3">
            <span className="inline-flex items-center gap-1 px-3 py-1 text-sm rounded-full bg-blue-100 text-blue-800">
              Gastos de: {filtroProductoNombre || `Producto #${filtroProductoId}`}
              <button
                onClick={() => setSearchParams({})}
                className="ml-1 text-blue-600 hover:text-blue-800 font-bold"
              >
                ×
              </button>
            </span>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-8">
        <div className="overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="bg-gray-50 border-b text-left">
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none" onClick={() => toggleSort("id")}>ID<SortIcon column="id" /></th>
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none" onClick={() => toggleSort("fecha")}>Fecha<SortIcon column="fecha" /></th>
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none" onClick={() => toggleSort("descripcion")}>Descripción<SortIcon column="descripcion" /></th>
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none" onClick={() => toggleSort("clasificacion")}>Clasificación<SortIcon column="clasificacion" /></th>
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none" onClick={() => toggleSort("cantidad")}>Cantidad<SortIcon column="cantidad" /></th>
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none text-right" onClick={() => toggleSort("valor_unitario")}>Vr Unitario<SortIcon column="valor_unitario" /></th>
                <th className="p-3 font-semibold text-gray-600 cursor-pointer select-none text-right" onClick={() => toggleSort("valor_total")}>Total<SortIcon column="valor_total" /></th>
                {puedeGestionar && <th className="p-3 font-semibold text-gray-600">Acción</th>}
              </tr>
            </thead>
            <tbody>
              {filtrados.length === 0 ? (
                <tr>
                  <td colSpan={puedeGestionar ? 8 : 7} className="p-8 text-center text-gray-400">
                    {gastos.length === 0 ? "No hay gastos registrados" : "No se encontraron gastos con esos filtros"}
                  </td>
                </tr>
              ) : (
                filtrados.map((g) => (
                    <tr
                      key={g.id}
                      className={`border-b hover:bg-gray-50 ${editId === g.id ? "bg-blue-50" : ""}`}
                    >
                      <td className="p-3 text-gray-500 font-mono text-xs">{g.id}</td>
                      <td className="p-3 text-gray-600">{new Date(g.fecha).toLocaleDateString("es-CO")}</td>
                      <td className="p-3 font-medium">{g.descripcion}</td>
                      <td className="p-3">
                        {g.producto_id ? (
                          <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${clasifBadge["Suministros"]}`}>Suministros</span>
                        ) : (
                          <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${clasifBadge[g.clasificacion] || "bg-gray-100 text-gray-800"}`}>
                            {g.clasificacion}
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-gray-600">{Number(g.cantidad).toLocaleString("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</td>
                      <td className="p-3 text-right">{formatCurrency(Number(g.valor_unitario))}</td>
                      <td className="p-3 text-right font-medium">{formatCurrency(Number(g.valor_total))}</td>
                      {puedeGestionar && (
                        <td className="p-3">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); seleccionar(g); }}
                              className="px-2.5 py-1.5 text-xs rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setVinculoGastoId(g.id); setVinculoModalOpen(true); }}
                              className={`px-2.5 py-1.5 text-xs rounded-lg ${
                                g.producto_id
                                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                  : "border border-emerald-600 text-emerald-600 hover:bg-emerald-50"
                              }`}
                            >
                              Producto
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setVentaModalGasto(g); }}
                              className={`px-2.5 py-1.5 text-xs rounded-lg ${
                                g.venta_item_id
                                  ? "bg-purple-600 text-white hover:bg-purple-700"
                                  : "border border-purple-600 text-purple-600 hover:bg-purple-50"
                              }`}
                            >
                              Venta
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {puedeGestionar && editId && editModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => limpiarForm()}>
          <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-gray-800 mb-4">Editar Gasto</h2>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Fecha</label>
                <input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "g") { e.preventDefault(); document.querySelector<HTMLButtonElement>("#guardar-gasto-modal")?.click(); }}}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-gray-500 mb-1">Descripción *</label>
                <input
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "g") { e.preventDefault(); document.querySelector<HTMLButtonElement>("#guardar-gasto-modal")?.click(); }}}
                  required
                  placeholder="Ej: Servicio de mensajería"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Valor Unitario *</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={vrUnit}
                  onChange={(e) => setVrUnit(e.target.value)}
                  onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "g") { e.preventDefault(); document.querySelector<HTMLButtonElement>("#guardar-gasto-modal")?.click(); }}}
                  required
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="max-w-28">
                <label className="block text-xs font-medium text-gray-500 mb-1">Cantidad</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={cant}
                  onChange={(e) => setCant(e.target.value)}
                  onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "g") { e.preventDefault(); document.querySelector<HTMLButtonElement>("#guardar-gasto-modal")?.click(); }}}
                  required
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Total (auto)</label>
                <div className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-gray-50 text-gray-700 font-medium">
                  {formatCurrency(totalCalculado)}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Clasificación</label>
                <div className="flex gap-1">
                  <select
                    value={clasif}
                    onChange={(e) => setClasif(e.target.value)}
                    onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "g") { e.preventDefault(); document.querySelector<HTMLButtonElement>("#guardar-gasto-modal")?.click(); }}}
                    disabled={!!productoId}
                    className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-gray-100 disabled:text-gray-400"
                  >
                    {clasificaciones.filter((c) => c.nombre !== "Suministros").map((c) => (
                      <option key={c.id} value={c.nombre}>{c.nombre}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowClasifModal(true)}
                    title="Administrar clasificaciones"
                    className="px-2.5 py-2 text-sm border border-gray-300 rounded-lg bg-white hover:bg-gray-50 text-gray-600 hover:text-blue-600 shrink-0"
                  >
                    ⚙
                  </button>
                </div>
              </div>
              <div className="hidden lg:block"></div>
              <div className="lg:col-span-4 flex justify-between gap-3">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={guardando}
                  className="px-4 py-2 text-sm rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {guardando ? "Eliminando..." : "Eliminar"}
                </button>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={limpiarForm}
                    className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                  >
                    Cancelar
                  </button>
                  <button
                    id="guardar-gasto-modal"
                    type="submit"
                    disabled={guardando || !desc.trim() || !vrUnit}
                    className="px-6 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    {guardando ? "Guardando..." : "Actualizar Gasto"} <span className="text-blue-200 text-xs ml-1">Ctrl+G</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {puedeGestionar && showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowModal(false)}>
          <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Nuevo Producto Rápido</h3>
            <form onSubmit={handleQuickCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Código *</label>
                <input
                  type="text"
                  value={prodCodigo}
                  onChange={(e) => setProdCodigo(e.target.value)}
                  required
                  placeholder="Ej: PROD-001"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Nombre *</label>
                <input
                  type="text"
                  value={prodNombre}
                  onChange={(e) => setProdNombre(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Categoría</label>
                <select
                  value={prodCategoria}
                  onChange={(e) => setProdCategoria(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Sin categoría --</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.nombre}>{c.nombre}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Unidad</label>
                <select
                  value={prodUnidad}
                  onChange={(e) => setProdUnidad(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="UND">Unidad (UND)</option>
                  <option value="NIU">Pieza (NIU)</option>
                  <option value="KGM">Kilogramo (KGM)</option>
                  <option value="LTR">Litro (LTR)</option>
                  <option value="MTR">Metro (MTR)</option>
                  <option value="MTK">Metro cuadrado (MTK)</option>
                  <option value="HUR">Hora (HUR)</option>
                  <option value="DAY">Día (DAY)</option>
                  <option value="MON">Mes (MON)</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="prodInventariable"
                  checked={prodInventariable}
                  onChange={(e) => setProdInventariable(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <label htmlFor="prodInventariable" className="text-sm text-gray-700">Inventariable</label>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creandoProducto || !prodCodigo.trim() || !prodNombre.trim()}
                  className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {creandoProducto ? "Creando..." : "Crear Producto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {puedeGestionar && showClasifModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowClasifModal(false)}>
          <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Administrar Clasificaciones de Gastos</h3>
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={nuevaClasif}
                onChange={(e) => setNuevaClasif(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    document.querySelector<HTMLButtonElement>("#btn-agregar-clasif")?.click();
                  }
                }}
                placeholder="Nueva clasificación..."
                className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                id="btn-agregar-clasif"
                type="button"
                disabled={!nuevaClasif.trim()}
                onClick={async () => {
                  if (!nuevaClasif.trim()) return;
                  try {
                    const creada = await api.post<Clasificacion>("/gastos/clasificaciones", { nombre: nuevaClasif.trim() });
                    setClasificaciones([...clasificaciones, creada].sort((a, b) => a.nombre.localeCompare(b.nombre)));
                    setNuevaClasif("");
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : "Error al crear clasificación");
                  }
                }}
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 shrink-0"
              >
                Agregar
              </button>
            </div>
            <ul className="space-y-2 max-h-60 overflow-y-auto">
              {clasificaciones.map((c) => (
                <li key={c.id} className="flex items-center justify-between px-3 py-2 bg-gray-50 rounded-lg">
                  <span className="text-sm font-medium text-gray-700">{c.nombre}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`¿Eliminar clasificación "${c.nombre}"?`)) return;
                      try {
                        await api.del(`/gastos/clasificaciones/${c.id}`);
                        setClasificaciones(clasificaciones.filter((x) => x.id !== c.id));
                      } catch (err: unknown) {
                        setError(err instanceof Error ? err.message : "Error al eliminar clasificación");
                      }
                    }}
                    className="text-sm text-red-600 hover:text-red-800 font-medium"
                  >
                    Eliminar
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex justify-end pt-4">
              <button
                type="button"
                onClick={() => setShowClasifModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {puedeGestionar && vinculoModalOpen && vinculoGastoId && (
        <VinculoProductoModal
          gastoId={vinculoGastoId}
          productos={productos}
          productoActual={gastos.find((g) => g.id === vinculoGastoId)?.producto_id ?? null}
          api={api}
          onClose={() => setVinculoModalOpen(false)}
          onVinculado={() => { setVinculoModalOpen(false); cargar(); }}
        />
      )}

      {ventaModalGasto && (
        <VentaGastoModal
          gasto={ventaModalGasto}
          productoNombre={productos.find((p) => p.id === ventaModalGasto.producto_id)?.nombre}
          api={api}
          onClose={() => setVentaModalGasto(null)}
          onCambio={(g) => { setVentaModalGasto(g); cargar(); }}
        />
      )}
    </div>
  );
}

function VinculoProductoModal({ gastoId, productos, productoActual, api, onClose, onVinculado }: {
  gastoId: number;
  productos: Producto[];
  productoActual: number | null;
  api: ReturnType<typeof useApi>;
  onClose: () => void;
  onVinculado: () => void;
}) {
  const [search, setSearch] = useState("");
  const [seleccionado, setSeleccionado] = useState<string>(productoActual ? String(productoActual) : "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const filtrados = useMemo(() => {
    if (!search) return productos;
    const q = search.toLowerCase();
    return productos.filter((p) =>
      p.nombre.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q)
    );
  }, [productos, search]);

  async function handleGuardar() {
    if (!seleccionado) return;
    setGuardando(true);
    setError("");
    try {
      await api.put(`/gastos/${gastoId}`, { producto_id: parseInt(seleccionado, 10) });
      onVinculado();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al vincular producto");
    } finally {
      setGuardando(false);
    }
  }

  async function handleDesvincular() {
    setGuardando(true);
    setError("");
    try {
      await api.put(`/gastos/${gastoId}`, { producto_id: null });
      onVinculado();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al desvincular producto");
    } finally {
      setGuardando(false);
    }
  }

  const prodSel = productos.find((p) => String(p.id) === seleccionado);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-lg mx-4 max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-gray-800 mb-2">Vincular Producto</h3>
        <p className="text-xs text-gray-400 mb-4">Gasto #{gastoId}</p>

        {error && (
          <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>
        )}

        {productoActual && (
          <div className="mb-3 flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <span className="text-sm text-blue-800">
              Producto actual: {productos.find((p) => p.id === productoActual)?.nombre || `#${productoActual}`}
            </span>
            <button
              type="button"
              onClick={handleDesvincular}
              disabled={guardando}
              className="text-xs text-red-600 hover:text-red-800 font-medium underline"
            >
              Desvincular
            </button>
          </div>
        )}

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar producto por nombre o código..."
          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 mb-3"
          autoFocus
        />

        <div className="flex-1 overflow-y-auto border border-gray-200 rounded-lg min-h-0 max-h-60">
          {filtrados.length === 0 ? (
            <p className="p-4 text-sm text-gray-400 text-center">No se encontraron productos</p>
          ) : (
            filtrados.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSeleccionado(String(p.id))}
                className={`w-full text-left px-4 py-2.5 text-sm border-b border-gray-100 hover:bg-emerald-50 transition-colors flex items-center gap-3 ${
                  String(p.id) === seleccionado ? "bg-emerald-100 font-semibold" : ""
                }`}
              >
                <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  String(p.id) === seleccionado ? "border-emerald-600 bg-emerald-600" : "border-gray-300"
                }`}>
                  {String(p.id) === seleccionado && (
                    <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </span>
                <span className="text-gray-500 font-mono text-xs">{p.codigo}</span>
                <span className="text-gray-800">{p.nombre}</span>
              </button>
            ))
          )}
        </div>

        {prodSel && (
          <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
            Seleccionado: <strong>{prodSel.codigo}</strong> — {prodSel.nombre}
          </div>
        )}

        <div className="flex justify-end gap-3 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleGuardar}
            disabled={!seleccionado || guardando}
            className="px-6 py-2 text-sm rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            {guardando ? "Guardando..." : "Vincular Producto"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Modal "Venta" de un gasto: muestra la línea de venta vinculada y permite
 * vincular el gasto a una línea, cambiarla o desvincularlo (PUT /gastos/:id/vincular).
 */
function VentaGastoModal({ gasto, productoNombre, api, onClose, onCambio }: {
  gasto: Gasto;
  productoNombre?: string;
  api: ReturnType<typeof useApi>;
  onClose: () => void;
  onCambio: (g: Gasto) => void;
}) {
  const [info, setInfo] = useState<VentaItemInfo | null>(null);
  const [cargandoInfo, setCargandoInfo] = useState(false);
  const [buscando, setBuscando] = useState(!gasto.venta_item_id);
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<VentaItemInfo[]>([]);
  const [cargandoLista, setCargandoLista] = useState(false);
  const [seleccion, setSeleccion] = useState<VentaItemInfo | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  // Línea vinculada actualmente
  useEffect(() => {
    if (!gasto.venta_item_id) { setInfo(null); return; }
    let vigente = true;
    setCargandoInfo(true);
    api.get<VentaItemInfo[]>("/ventas/items", { id: String(gasto.venta_item_id) })
      .then((items) => { if (vigente) setInfo(items[0] || null); })
      .catch(() => { if (vigente) setInfo(null); })
      .finally(() => { if (vigente) setCargandoInfo(false); });
    return () => { vigente = false; };
  }, [api, gasto.venta_item_id]);

  // Búsqueda de líneas de venta (con pausa para no consultar en cada tecla)
  useEffect(() => {
    if (!buscando) return;
    let vigente = true;
    const t = setTimeout(() => {
      setCargandoLista(true);
      const params: Record<string, string> = { limit: "50" };
      if (busqueda.trim()) params.q = busqueda.trim();
      api.get<VentaItemInfo[]>("/ventas/items", params)
        .then((items) => { if (vigente) setResultados(items); })
        .catch((e) => { if (vigente) setError(e.message || "Error al buscar ventas"); })
        .finally(() => { if (vigente) setCargandoLista(false); });
    }, 300);
    return () => { vigente = false; clearTimeout(t); };
  }, [api, buscando, busqueda]);

  async function guardarVinculo(ventaItemId: number | null) {
    setGuardando(true);
    setError("");
    try {
      const actualizado = await api.put<Gasto>(`/gastos/${gasto.id}/vincular`, { venta_item_id: ventaItemId });
      setSeleccion(null);
      setBusqueda("");
      setBuscando(ventaItemId === null);
      onCambio({ ...gasto, ...actualizado });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al guardar el vínculo");
    } finally {
      setGuardando(false);
    }
  }

  const fecha = (d: string) => (d ? new Date(d).toLocaleDateString("es-CO") : "");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => !guardando && onClose()}>
      <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-gray-800">Venta del gasto</h3>
        <p className="text-xs text-gray-500 mb-4">
          Gasto #{gasto.id} · {gasto.descripcion} · {formatCurrency(Number(gasto.valor_total))} · {fecha(gasto.fecha)}
        </p>

        {error && <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>}

        {/* Venta vinculada */}
        {gasto.venta_item_id && (
          cargandoInfo ? (
            <p className="p-4 text-center text-sm text-gray-400">Cargando información de la venta...</p>
          ) : !info ? (
            <p className="p-4 text-center text-sm text-red-500">No se pudo cargar la información de la venta.</p>
          ) : (
            <div className="p-4 bg-purple-50 border border-purple-200 rounded-lg space-y-2">
              <div className="flex justify-between"><span className="text-xs text-gray-500">Factura</span><span className="text-sm font-medium">{info.numero_completo}</span></div>
              <div className="flex justify-between"><span className="text-xs text-gray-500">Cliente</span><span className="text-sm font-medium">{info.cliente || ""}</span></div>
              <div className="flex justify-between"><span className="text-xs text-gray-500">NIT</span><span className="text-sm font-medium">{info.nit_cliente || ""}</span></div>
              <div className="flex justify-between"><span className="text-xs text-gray-500">Fecha</span><span className="text-sm font-medium">{fecha(info.fecha_emision)}</span></div>
              <hr className="border-purple-200" />
              <div className="flex justify-between"><span className="text-xs text-gray-500">Línea</span><span className="text-sm font-medium">#{info.numero_linea}</span></div>
              <div><span className="text-xs text-gray-500">Descripción</span><p className="text-sm font-medium mt-0.5">{info.descripcion}</p></div>
              <div className="flex justify-between"><span className="text-xs text-gray-500">Valor</span><span className="text-sm font-bold text-purple-700">{formatCurrency(Number(info.valor_linea || 0))}</span></div>
              {info.cufe && (
                <div className="flex justify-between">
                  <span className="text-xs text-gray-500">CUFE</span>
                  <span className="text-xs font-mono text-gray-500 truncate max-w-[200px]" title={info.cufe}>{info.cufe.slice(0, 20)}...</span>
                </div>
              )}
            </div>
          )
        )}
        {gasto.venta_item_id && !buscando && (
          <div className="flex gap-2 mt-3">
            <button type="button" onClick={() => setBuscando(true)} disabled={guardando}
              className="px-3 py-1.5 text-xs rounded-lg border border-purple-600 text-purple-700 hover:bg-purple-50 disabled:opacity-50">
              Cambiar venta
            </button>
            <button type="button" onClick={() => { if (confirm("¿Desvincular este gasto de la venta?")) guardarVinculo(null); }} disabled={guardando}
              className="px-3 py-1.5 text-xs rounded-lg border border-red-300 text-red-600 hover:bg-red-50 disabled:opacity-50">
              Desvincular
            </button>
          </div>
        )}

        {/* Buscar y asociar una venta */}
        {buscando && (
          <div className="flex flex-col min-h-0 mt-1">
            <p className="text-sm font-medium text-gray-700 mb-2">
              {gasto.venta_item_id ? "Cambiar a otra línea de venta" : "Asociar a una venta"}
            </p>
            {gasto.producto_id && (
              <p className="mb-2 p-2 text-xs bg-amber-50 border border-amber-200 rounded text-amber-800">
                Este gasto está asociado al producto {productoNombre ? <strong>{productoNombre}</strong> : `#${gasto.producto_id}`}. Al vincularlo a una venta se quita el producto (un gasto no puede tener ambos).
              </p>
            )}
            <input
              type="text"
              autoFocus
              value={busqueda}
              onChange={(e) => { setBusqueda(e.target.value); setSeleccion(null); }}
              placeholder="Buscar por N° de venta/factura, cliente, NIT o descripción..."
              aria-label="Buscar venta"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 mb-2"
            />
            <div className="overflow-y-auto border border-gray-200 rounded-lg min-h-0 max-h-72">
              {cargandoLista && resultados.length === 0 ? (
                <p className="p-4 text-sm text-gray-400 text-center">Buscando...</p>
              ) : resultados.length === 0 ? (
                <p className="p-4 text-sm text-gray-400 text-center">No se encontraron ventas</p>
              ) : (
                resultados.map((it) => {
                  const actual = it.id === gasto.venta_item_id;
                  const sel = seleccion?.id === it.id;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      disabled={actual}
                      onClick={() => setSeleccion(it)}
                      className={`w-full text-left px-3 py-2 text-sm border-b border-gray-100 last:border-0 flex items-start gap-3 transition-colors ${
                        sel ? "bg-purple-100" : actual ? "bg-gray-50 opacity-60 cursor-default" : "hover:bg-purple-50"
                      }`}
                    >
                      <span className={`mt-1 w-4 h-4 rounded-full border-2 shrink-0 ${sel ? "border-purple-600 bg-purple-600" : "border-gray-300"}`} />
                      <span className="flex-1 min-w-0">
                        <span className="flex justify-between gap-2">
                          <span className="font-medium text-gray-800">{it.numero_completo} <span className="text-gray-400 font-normal">· línea #{it.numero_linea}</span></span>
                          <span className="font-medium text-gray-800 whitespace-nowrap">{formatCurrency(Number(it.valor_linea || 0))}</span>
                        </span>
                        <span className="block text-xs text-gray-500 truncate">{fecha(it.fecha_emision)} · {it.cliente || "Sin cliente"}{actual ? " · (vinculada actualmente)" : ""}</span>
                        <span className="block text-xs text-gray-600 truncate">{it.descripcion}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <p className="text-xs text-gray-400 mt-1">Se muestran las 50 líneas más recientes que coinciden.</p>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-4">
          {buscando && gasto.venta_item_id && (
            <button type="button" onClick={() => { setBuscando(false); setSeleccion(null); setBusqueda(""); }} disabled={guardando}
              className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
              Cancelar cambio
            </button>
          )}
          <button type="button" onClick={onClose} disabled={guardando}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            Cerrar
          </button>
          {buscando && (
            <button type="button" onClick={() => seleccion && guardarVinculo(seleccion.id)} disabled={!seleccion || guardando}
              className="px-4 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700 disabled:opacity-50">
              {guardando ? "Guardando..." : "Asociar venta"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
