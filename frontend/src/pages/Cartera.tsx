import { useEffect, useState, useMemo, useCallback } from "react";
import { useApi } from "../context/ApiContext";
import BotonActualizar from "../components/BotonActualizar";
import { usePermiso } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";

interface CarteraItem {
  venta_id: number;
  numero_completo: string;
  fecha_emision: string;
  fecha_vencimiento: string | null;
  fecha_vencimiento_pago: string | null;
  valor_a_pagar: string;
  valor_notas_credito: string;
  valor_neto: string;
  total_pagado: string;
  saldo_pendiente: string;
  cliente_id: number;
  cliente: string;
  nit_cliente: string | null;
  estado: string;
  estado_cartera: string;
  dias_vencida: number;
}

interface MedioPago {
  id: number;
  nombre: string;
}

function formatCurrency(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n);
}

function formatDate(d: string): string {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("es-CO");
}

const estadoBadge: Record<string, string> = {
  "Al día": "bg-green-100 text-green-800",
  "Vencida": "bg-red-100 text-red-800",
  "Sin vencimiento": "bg-gray-100 text-gray-800",
  "Pagada": "bg-blue-100 text-blue-800",
  "Nota crédito": "bg-amber-100 text-amber-800",
};

const diasColor = (dias: number): string => {
  if (dias <= 0) return "text-green-600";
  if (dias <= 30) return "text-yellow-600";
  if (dias <= 60) return "text-orange-600";
  if (dias <= 90) return "text-red-500";
  return "text-red-700 font-bold";
};

export default function Cartera() {
  const api = useApi();
  const navigate = useNavigate();
  const puedeGestionar = usePermiso("cartera.gestionar");

  const [items, setItems] = useState<CarteraItem[]>([]);
  const [mediosPago, setMediosPago] = useState<MedioPago[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filtroClienteTexto, setFiltroClienteTexto] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");

  const cargar = useCallback(() => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (filtroEstado) params.set("estado_cartera", filtroEstado);
    Promise.all([
      api.get<CarteraItem[]>(`/cartera/activa?${params.toString()}`),
      api.get<MedioPago[]>("/cartera/medios-pago"),
    ])
      .then(([cartera, mp]) => { setItems(cartera); setMediosPago(mp); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api, filtroEstado]);

  useEffect(() => { cargar(); }, [cargar]);

  const itemsFiltrados = useMemo(() => {
    if (!filtroClienteTexto) return items;
    const t = filtroClienteTexto.toLowerCase();
    return items.filter((i) => i.cliente.toLowerCase().includes(t) || (i.nit_cliente ?? "").includes(t));
  }, [items, filtroClienteTexto]);

  const totales = useMemo(() => {
    return itemsFiltrados.reduce(
      (acc, i) => ({
        valor: acc.valor + Number(i.valor_a_pagar),
        nc: acc.nc + Number(i.valor_notas_credito || 0),
        pagado: acc.pagado + Number(i.total_pagado),
        saldo: acc.saldo + Number(i.saldo_pendiente),
      }),
      { valor: 0, nc: 0, pagado: 0, saldo: 0 }
    );
  }, [itemsFiltrados]);

  const [showModal, setShowModal] = useState(false);
  const [modalClienteId, setModalClienteId] = useState<number | null>(null);
  const [modalClienteNombre, setModalClienteNombre] = useState("");
  const [facturasCliente, setFacturasCliente] = useState<any[]>([]);
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [pagoFecha, setPagoFecha] = useState(new Date().toISOString().slice(0, 10));
  const [pagoMedio, setPagoMedio] = useState("");
  const mediosPermitidos = useMemo(() => ["Efectivo", "Transferencia Bancaria"], []);
  const [pagoReferencia, setPagoReferencia] = useState("");
  const [pagoObservaciones, setPagoObservaciones] = useState("");
  const [pagoValor, setPagoValor] = useState("");
  const [pagoAplicaciones, setPagoAplicaciones] = useState<Record<number, string>>({});
  // Retención por factura: valor en pesos y porcentaje sobre la base (se calculan uno del otro)
  const [retenciones, setRetenciones] = useState<Record<number, string>>({});
  const [porcentajes, setPorcentajes] = useState<Record<number, string>>({});
  // Facturas que el usuario quitó de la distribución (no hacen parte de este pago)
  const [excluidas, setExcluidas] = useState<Set<number>>(new Set());
  const [guardando, setGuardando] = useState(false);

  const num = (v: string | number | null | undefined) => {
    const n = typeof v === "number" ? v : parseFloat(v ?? "");
    return isNaN(n) ? 0 : n;
  };
  const redondear = (n: number) => Math.round(n * 100) / 100;
  /** Saldo antes de retención: saldo_pendiente ya descuenta la retención registrada. */
  const saldoBruto = (f: any) => num(f.saldo_pendiente) + num(f.valor_retencion_fuente);
  const baseRetencion = (f: any) => num(f.base_retencion) || num(f.valor_neto);
  const retDe = (ventaId: number) => num(retenciones[ventaId]);
  const netoMax = (f: any, ret: number) => Math.max(redondear(saldoBruto(f) - ret), 0);
  const facturasIncluidas = useMemo(
    () => facturasCliente.filter((f) => !excluidas.has(f.venta_id)),
    [facturasCliente, excluidas]
  );

  function recalcularTotal(apps: Record<number, string>, excl: Set<number> = excluidas) {
    const total = facturasCliente
      .filter((f) => !excl.has(f.venta_id))
      .reduce((s, f) => s + num(apps[f.venta_id]), 0);
    setPagoValor(String(redondear(total)));
  }

  function abrirModal(clienteId: number, clienteNombre: string) {
    setModalClienteId(clienteId);
    setModalClienteNombre(clienteNombre);
    setPagoFecha(new Date().toISOString().slice(0, 10));
    const defaultMedio = mediosPago.find((m) => m.nombre === "Transferencia Bancaria");
    setPagoMedio(defaultMedio ? String(defaultMedio.id) : "");
    setPagoReferencia("");
    setPagoObservaciones("");
    setPagoValor("");
    setPagoAplicaciones({});
    setRetenciones({});
    setPorcentajes({});
    setExcluidas(new Set());
    setCargandoFacturas(true);
    api.get<any[]>(`/cartera/clientes-deuda/${clienteId}/facturas`)
      .then((facturas) => {
        setFacturasCliente(facturas);
        const apps: Record<number, string> = {};
        const rets: Record<number, string> = {};
        const pcts: Record<number, string> = {};
        let total = 0;
        facturas.forEach((f: any) => {
          const ret = num(f.valor_retencion_fuente);
          const base = num(f.base_retencion) || num(f.valor_neto);
          if (ret > 0) {
            rets[f.venta_id] = String(ret);
            if (base > 0) pcts[f.venta_id] = String(redondear((ret / base) * 100));
          }
          const neto = Math.max(num(f.saldo_pendiente), 0); // = saldo bruto - retención registrada
          apps[f.venta_id] = String(neto);
          total += neto;
        });
        setRetenciones(rets);
        setPorcentajes(pcts);
        setPagoAplicaciones(apps);
        setPagoValor(String(redondear(total)));
      })
      .catch((e) => setError(e.message))
      .finally(() => setCargandoFacturas(false));
    setShowModal(true);
  }

  /** Aplica una retención nueva a la factura y ajusta "A pagar" y el total. */
  function aplicarRetencion(f: any, retNueva: number) {
    const anterior = netoMax(f, retDe(f.venta_id));
    const nuevo = netoMax(f, retNueva);
    const actual = num(pagoAplicaciones[f.venta_id]);
    // Si pagaba el saldo completo sigue pagándolo completo; si era un abono, no superar el nuevo máximo
    const valor = actual >= anterior - 0.005 ? nuevo : Math.min(actual, nuevo);
    const apps = { ...pagoAplicaciones, [f.venta_id]: String(redondear(valor)) };
    setPagoAplicaciones(apps);
    recalcularTotal(apps);
  }

  function handlePorcentajeChange(ventaId: number, valor: string) {
    const f = facturasCliente.find((ff) => ff.venta_id === ventaId);
    if (!f) return;
    const pct = Math.min(Math.max(num(valor), 0), 100);
    const ret = Math.min(Math.round((baseRetencion(f) * pct) / 100), saldoBruto(f));
    setPorcentajes({ ...porcentajes, [ventaId]: valor });
    setRetenciones({ ...retenciones, [ventaId]: valor === "" ? "" : String(ret) });
    aplicarRetencion(f, valor === "" ? 0 : ret);
  }

  function handleRetencionChange(ventaId: number, valor: string) {
    const f = facturasCliente.find((ff) => ff.venta_id === ventaId);
    if (!f) return;
    const ret = Math.min(Math.max(num(valor), 0), saldoBruto(f));
    const base = baseRetencion(f);
    setRetenciones({ ...retenciones, [ventaId]: valor });
    setPorcentajes({ ...porcentajes, [ventaId]: valor === "" || base <= 0 ? "" : String(redondear((ret / base) * 100)) });
    aplicarRetencion(f, ret);
  }

  function handleAplicacionChange(ventaId: number, valor: string) {
    const f = facturasCliente.find((ff) => ff.venta_id === ventaId);
    if (!f) return;
    const v = Math.min(Math.max(num(valor), 0), netoMax(f, retDe(ventaId)));
    const nuevas = { ...pagoAplicaciones, [ventaId]: valor === "" ? "" : String(v) };
    setPagoAplicaciones(nuevas);
    recalcularTotal(nuevas);
  }

  function distribuirPorcentaje(pct: number) {
    const nuevas: Record<number, string> = { ...pagoAplicaciones };
    facturasIncluidas.forEach((f) => {
      nuevas[f.venta_id] = String(redondear((netoMax(f, retDe(f.venta_id)) * pct) / 100));
    });
    setPagoAplicaciones(nuevas);
    recalcularTotal(nuevas);
  }

  function quitarFactura(ventaId: number) {
    const excl = new Set(excluidas);
    excl.add(ventaId);
    setExcluidas(excl);
    recalcularTotal(pagoAplicaciones, excl);
  }

  function restaurarFacturas() {
    const excl = new Set<number>();
    setExcluidas(excl);
    recalcularTotal(pagoAplicaciones, excl);
  }

  async function handleGuardarPago(e: React.FormEvent) {
    e.preventDefault();
    if (!modalClienteId || !pagoValor) return;
    setGuardando(true);
    setError("");
    try {
      const aplicaciones = facturasIncluidas
        .filter((f) => num(pagoAplicaciones[f.venta_id]) > 0)
        .map((f) => ({
          venta_id: f.venta_id,
          valor_aplicado: num(pagoAplicaciones[f.venta_id]),
          // Siempre se envía (0 = sin retención): reemplaza la registrada en la factura
          retencion: retDe(f.venta_id),
        }));
      if (aplicaciones.length === 0) {
        setError("Indique el valor a pagar de al menos una factura");
        setGuardando(false);
        return;
      }

      await api.post("/cartera/pagos", {
        cliente_id: modalClienteId,
        medio_pago_id: pagoMedio ? parseInt(pagoMedio, 10) : null,
        referencia: pagoReferencia || null,
        fecha_pago: pagoFecha,
        valor_total: parseFloat(pagoValor),
        observaciones: pagoObservaciones || null,
        aplicaciones,
      });
      setShowModal(false);
      cargar();
    } catch (e: any) {
      setError(e.message || "Error al guardar pago");
    } finally {
      setGuardando(false);
    }
  }

  if (loading && items.length === 0) return <p className="text-gray-500">Cargando cartera...</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Cartera</h1>
        <div className="flex items-center gap-2">
        <BotonActualizar onClick={cargar} loading={loading} />
        {puedeGestionar && (
          <button
            onClick={() => navigate("/financiero/cartera/nuevo-pago")}
            className="px-4 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700"
          >
            + Nuevo Pago
          </button>
        )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Cliente</label>
            <input
              type="text"
              value={filtroClienteTexto}
              onChange={(e) => setFiltroClienteTexto(e.target.value)}
              placeholder="Buscar por nombre o NIT..."
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 w-64"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Estado</label>
            <select
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              <option value="">Todos</option>
              <option value="Al día">Al día</option>
              <option value="Vencida">Vencida</option>
              <option value="Sin vencimiento">Sin vencimiento</option>
              <option value="Nota crédito">Nota crédito</option>
            </select>
          </div>
          <button
            onClick={() => { setFiltroClienteTexto(""); setFiltroEstado(""); }}
            className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-8">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className="p-3 font-semibold text-gray-600">Factura</th>
                <th className="p-3 font-semibold text-gray-600">Cliente</th>
                <th className="p-3 font-semibold text-gray-600">Emisión</th>
                <th className="p-3 font-semibold text-gray-600">Vcto</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Original</th>
                <th className="p-3 font-semibold text-gray-600 text-right">NC</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Pagado</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Saldo</th>
                <th className="p-3 font-semibold text-gray-600 text-right">Días</th>
                <th className="p-3 font-semibold text-gray-600">Estado</th>
                <th className="p-3 font-semibold text-gray-600">Acción</th>
              </tr>
            </thead>
            <tbody>
              {itemsFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-gray-400">{items.length === 0 ? "No hay facturas pendientes" : "Ninguna factura coincide con el filtro"}</td>
                </tr>
              ) : (
                itemsFiltrados.map((it) => (
                  <tr key={it.venta_id} className={`border-b hover:bg-gray-50 ${it.dias_vencida > 0 ? "bg-red-50/30" : ""}`}>
                    <td className="p-3 font-medium">{it.numero_completo}</td>
                    <td className="p-3">
                      <div className="font-medium">{it.cliente}</div>
                      <div className="text-xs text-gray-500">{it.nit_cliente ?? ""}</div>
                    </td>
                    <td className="p-3 text-gray-600">{formatDate(it.fecha_emision)}</td>
                    <td className="p-3 text-gray-600">{it.fecha_vencimiento_pago ? formatDate(it.fecha_vencimiento_pago) : "-"}</td>
                    <td className="p-3 text-right">{formatCurrency(Number(it.valor_a_pagar))}</td>
                    <td className="p-3 text-right text-red-600">
                      {Number(it.valor_notas_credito) > 0 ? `-${formatCurrency(Number(it.valor_notas_credito))}` : "—"}
                    </td>
                    <td className="p-3 text-right text-green-600">{formatCurrency(Number(it.total_pagado))}</td>
                    <td className="p-3 text-right font-medium">{formatCurrency(Number(it.saldo_pendiente))}</td>
                    <td className={`p-3 text-right ${diasColor(it.dias_vencida)}`}>
                      {it.dias_vencida > 0 ? `${it.dias_vencida}d` : it.dias_vencida === 999 ? "90+" : "-"}
                    </td>
                    <td className="p-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${estadoBadge[it.estado_cartera] || "bg-gray-100 text-gray-800"}`}>
                        {it.estado_cartera}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex gap-1">
                        <button
                          onClick={() => window.open(`/financiero/factura/${it.venta_id}`, "_blank")}
                          className="px-3 py-1 text-xs font-medium text-blue-700 bg-blue-100 rounded-lg hover:bg-blue-200"
                        >
                          Ver
                        </button>
                        {Number(it.saldo_pendiente) > 0 && puedeGestionar && (
                          <button
                            onClick={() => abrirModal(it.cliente_id, it.cliente)}
                            className="px-3 py-1 text-xs font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700"
                          >
                            Pagar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {itemsFiltrados.length > 0 && (
              <tfoot className="bg-gray-50 border-t-2 border-gray-200">
                <tr>
                  <td colSpan={4} className="p-3 font-semibold text-gray-700">Totales</td>
                  <td className="p-3 text-right font-semibold">{formatCurrency(totales.valor)}</td>
                  <td className="p-3 text-right font-semibold text-red-600">
                    {totales.nc > 0 ? `-${formatCurrency(totales.nc)}` : "—"}
                  </td>
                  <td className="p-3 text-right font-semibold text-green-600">{formatCurrency(totales.pagado)}</td>
                  <td className="p-3 text-right font-semibold text-purple-700">{formatCurrency(totales.saldo)}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => !guardando && setShowModal(false)}>
          <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Registrar Pago - {modalClienteNombre}</h3>

            {cargandoFacturas ? (
              <p className="text-gray-500">Cargando facturas del cliente...</p>
            ) : (
              <form onSubmit={handleGuardarPago} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Fecha de pago</label>
                    <input
                      type="date"
                      autoFocus
                      value={pagoFecha}
                      onChange={(e) => setPagoFecha(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Medio de pago</label>
                    <select
                      value={pagoMedio}
                      onChange={(e) => setPagoMedio(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      {mediosPago.filter((mp) => mediosPermitidos.includes(mp.nombre)).map((mp) => (
                        <option key={mp.id} value={mp.id}>{mp.nombre}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Referencia</label>
                    <input
                      type="text"
                      value={pagoReferencia}
                      onChange={(e) => setPagoReferencia(e.target.value)}
                      placeholder="N° transferencia, cheque..."
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Valor total del pago</label>
                    <input
                      type="number"
                      step="0.01"
                      value={pagoValor}
                      onChange={(e) => setPagoValor(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Observaciones</label>
                  <input
                    type="text"
                    value={pagoObservaciones}
                    onChange={(e) => setPagoObservaciones(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div className="border-t pt-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-semibold text-gray-700">Distribución del pago</h4>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => distribuirPorcentaje(100)} className="px-2 py-1 text-xs bg-gray-100 rounded hover:bg-gray-200">Pagar todo</button>
                      <button type="button" onClick={() => distribuirPorcentaje(50)} className="px-2 py-1 text-xs bg-gray-100 rounded hover:bg-gray-200">50%</button>
                    </div>
                  </div>
                  {facturasCliente.length === 0 ? (
                    <p className="text-sm text-gray-400">Este cliente no tiene facturas pendientes</p>
                  ) : (
                    <>
                    {facturasIncluidas.length === 0 ? (
                      <p className="text-sm text-gray-400 py-2">Quitó todas las facturas de este pago.</p>
                    ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left border-b text-xs text-gray-500">
                          <th className="pb-2 font-medium">Factura</th>
                          <th className="pb-2 font-medium">Fecha</th>
                          <th className="pb-2 font-medium text-right">Vcto</th>
                          <th className="pb-2 font-medium text-right">Saldo</th>
                          <th className="pb-2 font-medium text-right" title="Porcentaje sobre la base (subtotal antes de IVA)">% retención</th>
                          <th className="pb-2 font-medium text-right">Retención</th>
                          <th className="pb-2 font-medium text-right">A pagar</th>
                          <th className="pb-2 w-8"><span className="sr-only">Quitar</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {facturasIncluidas.map((f: any) => (
                            <tr key={f.venta_id} className="border-b last:border-0">
                              <td className="py-2 text-gray-800">{f.numero_completo}</td>
                              <td className="py-2 text-gray-600">{formatDate(f.fecha_emision)}</td>
                              <td className="py-2 text-gray-600 text-right">{f.fecha_vencimiento_pago ? formatDate(f.fecha_vencimiento_pago) : "-"}</td>
                              <td className="py-2 text-right font-medium" title={`Base retención: ${formatCurrency(baseRetencion(f))}`}>
                                {formatCurrency(saldoBruto(f))}
                              </td>
                              <td className="py-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max="100"
                                  placeholder="0"
                                  aria-label={`Porcentaje de retención de ${f.numero_completo}`}
                                  value={porcentajes[f.venta_id] ?? ""}
                                  onChange={(e) => handlePorcentajeChange(f.venta_id, e.target.value)}
                                  className="w-16 px-2 py-1 text-xs border border-gray-300 rounded text-right focus:outline-none focus:ring-2 focus:ring-orange-500 text-orange-600"
                                />
                              </td>
                              <td className="py-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder="0"
                                  aria-label={`Valor de retención de ${f.numero_completo}`}
                                  value={retenciones[f.venta_id] ?? ""}
                                  onChange={(e) => handleRetencionChange(f.venta_id, e.target.value)}
                                  className="w-24 px-2 py-1 text-xs border border-gray-300 rounded text-right focus:outline-none focus:ring-2 focus:ring-orange-500 text-orange-600"
                                />
                              </td>
                              <td className="py-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={netoMax(f, retDe(f.venta_id))}
                                  aria-label={`Valor a pagar de ${f.numero_completo}`}
                                  value={pagoAplicaciones[f.venta_id] ?? ""}
                                  onChange={(e) => handleAplicacionChange(f.venta_id, e.target.value)}
                                  className="w-28 px-2 py-1 text-xs border border-gray-300 rounded text-right focus:outline-none focus:ring-2 focus:ring-purple-500"
                                />
                              </td>
                              <td className="py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => quitarFactura(f.venta_id)}
                                  title="Quitar esta factura del pago"
                                  aria-label={`Quitar ${f.numero_completo} del pago`}
                                  className="w-6 h-6 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 leading-none"
                                >
                                  ✕
                                </button>
                              </td>
                            </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t text-xs font-semibold text-gray-700">
                          <td className="pt-2" colSpan={3}>Total ({facturasIncluidas.length})</td>
                          <td className="pt-2 text-right">{formatCurrency(facturasIncluidas.reduce((s, f) => s + saldoBruto(f), 0))}</td>
                          <td />
                          <td className="pt-2 text-right text-orange-600">{formatCurrency(facturasIncluidas.reduce((s, f) => s + retDe(f.venta_id), 0))}</td>
                          <td className="pt-2 text-right text-purple-700">{formatCurrency(facturasIncluidas.reduce((s, f) => s + num(pagoAplicaciones[f.venta_id]), 0))}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                    )}
                    {excluidas.size > 0 && (
                      <button type="button" onClick={restaurarFacturas} className="mt-2 text-xs text-purple-700 hover:underline">
                        Volver a incluir {excluidas.size} factura{excluidas.size === 1 ? "" : "s"} quitada{excluidas.size === 1 ? "" : "s"}
                      </button>
                    )}
                    </>
                  )}
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    disabled={guardando}
                    className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardando || facturasIncluidas.length === 0}
                    className="px-6 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700 disabled:opacity-50"
                  >
                    {guardando ? "Guardando..." : "Confirmar Pago"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
