import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import { formatMoneda } from "../lib/anticipos";
import { hoyLocal } from "../lib/fechas";

interface Cliente {
  id: number;
  razon_social: string;
  numero_documento: string | null;
  tipo_documento?: string | null;
}

interface MedioPago {
  id: number;
  nombre: string;
}

export default function NuevoAnticipo() {
  const api = useApi();
  const navigate = useNavigate();

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [medios, setMedios] = useState<MedioPago[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [busqueda, setBusqueda] = useState("");
  const [clienteId, setClienteId] = useState<number | null>(null);
  const [clienteNombre, setClienteNombre] = useState("");
  const [mostrarLista, setMostrarLista] = useState(false);

  const [fecha, setFecha] = useState(hoyLocal());
  const [valor, setValor] = useState("");
  const [medioId, setMedioId] = useState("");
  const [referencia, setReferencia] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<Cliente[]>("/terceros", { tipo: "cliente" }),
      api.get<MedioPago[]>("/cartera/medios-pago"),
    ])
      .then(([c, m]) => {
        setClientes(c);
        setMedios(m);
        const def = m.find((x) => x.nombre === "Transferencia Bancaria");
        if (def) setMedioId(String(def.id));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api]);

  const filtrados = useMemo(() => {
    const t = busqueda.trim().toLowerCase();
    if (!t) return clientes.slice(0, 10);
    return clientes
      .filter(
        (c) =>
          c.razon_social.toLowerCase().includes(t) ||
          (c.numero_documento ?? "").toLowerCase().includes(t)
      )
      .slice(0, 10);
  }, [clientes, busqueda]);

  function seleccionar(c: Cliente) {
    setClienteId(c.id);
    setClienteNombre(c.razon_social);
    setBusqueda("");
    setMostrarLista(false);
  }

  function cambiarCliente() {
    setClienteId(null);
    setClienteNombre("");
    setBusqueda("");
    setMostrarLista(true);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!clienteId) {
      setError("Selecciona un cliente");
      return;
    }
    const v = parseFloat(valor);
    if (!v || v <= 0) {
      setError("El valor del anticipo debe ser mayor a 0");
      return;
    }

    setGuardando(true);
    setError("");
    try {
      await api.post("/cartera/anticipos", {
        cliente_id: clienteId,
        medio_pago_id: medioId ? parseInt(medioId, 10) : null,
        referencia: referencia || null,
        fecha_pago: fecha || null,
        valor_total: v,
        observaciones: observaciones || null,
      });
      navigate("/financiero/cartera/anticipos");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al guardar el anticipo");
    } finally {
      setGuardando(false);
    }
  }

  if (loading) return <p className="text-gray-500">Cargando...</p>;

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nuevo anticipo</h1>
          <p className="text-sm text-gray-500">
            El valor queda como saldo a favor del cliente y se aplica a facturas después.
          </p>
        </div>
        <button
          onClick={() => navigate("/financiero/cartera/anticipos")}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          ← Volver
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>
      )}

      <form onSubmit={guardar} className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Cliente *</label>
          {clienteId ? (
            <div className="flex items-center justify-between bg-purple-50 border border-purple-200 rounded-lg px-3 py-2">
              <span className="text-sm font-medium text-gray-800">{clienteNombre}</span>
              <button
                type="button"
                onClick={cambiarCliente}
                className="text-xs text-purple-700 hover:text-purple-900"
              >
                Cambiar
              </button>
            </div>
          ) : (
            <div className="relative">
              <input
                type="text"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setMostrarLista(true);
                }}
                onFocus={() => setMostrarLista(true)}
                placeholder="Buscar por nombre o NIT..."
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              {mostrarLista && filtrados.length > 0 && (
                <ul className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                  {filtrados.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => seleccionar(c)}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-purple-50"
                      >
                        <span className="font-medium">{c.razon_social}</span>
                        {c.numero_documento && (
                          <span className="ml-2 text-xs text-gray-500">
                            {c.tipo_documento ? `${c.tipo_documento} ` : ""}
                            {c.numero_documento}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Fecha *</label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Valor *</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
            {parseFloat(valor) > 0 && (
              <p className="mt-1 text-xs text-gray-500">{formatMoneda(parseFloat(valor))}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Medio de pago</label>
            <select
              value={medioId}
              onChange={(e) => setMedioId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              <option value="">Seleccionar...</option>
              {medios
                .filter((m) => ["Efectivo", "Transferencia Bancaria"].includes(m.nombre))
                .map((m) => (
                  <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Referencia</label>
            <input
              type="text"
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
              placeholder="N° transferencia, recibo..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Observaciones</label>
          <textarea
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            rows={2}
            placeholder="Opcional"
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2 border-t">
          <button
            type="button"
            onClick={() => navigate("/financiero/cartera/anticipos")}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="px-6 py-2 text-sm rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700 disabled:opacity-50"
          >
            {guardando ? "Guardando..." : "Guardar anticipo"}
          </button>
        </div>
      </form>
    </div>
  );
}
