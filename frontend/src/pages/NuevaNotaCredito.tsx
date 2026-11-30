import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import { usePermiso } from "../context/AuthContext";
import {
  etiquetaTipo,
  formatFecha,
  formatMoneda,
  type PreviewNotaCredito,
  type TipoNotaCredito,
} from "../lib/notasCredito";

interface RespuestaGuardado {
  success: boolean;
  nota_credito_id: number;
  estado: string;
  factura_compra_id?: number | null;
  venta_id?: number | null;
}

export default function NuevaNotaCredito() {
  const api = useApi();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const puedeGestionar = usePermiso("notas_credito.gestionar");
  const tipo: TipoNotaCredito = searchParams.get("tipo") === "venta" ? "venta" : "compra";
  const facturaPreseleccionada = searchParams.get("factura_id");
  const fileRef = useRef<File | null>(null);

  const [preview, setPreview] = useState<PreviewNotaCredito | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState<RespuestaGuardado | null>(null);

  function limpiar() {
    setPreview(null);
    setGuardado(null);
    setError("");
    fileRef.current = null;
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".xml")) {
      setError("Solo se permiten archivos XML.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("El archivo supera el límite de 10 MB.");
      return;
    }

    limpiar();
    fileRef.current = file;
    setLoading(true);

    const formData = new FormData();
    formData.append("archivo", file);

    try {
      const response = await api.upload<{ success: boolean; data: PreviewNotaCredito }>(
        `/notas-credito/${tipo}/parsear-xml`,
        formData
      );
      setPreview(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  }

  async function handleSave() {
    if (!fileRef.current) return;
    setSaving(true);
    setError("");

    const formData = new FormData();
    formData.append("archivo", fileRef.current);

    try {
      const response = await api.upload<RespuestaGuardado>(`/notas-credito/${tipo}`, formData);
      setGuardado(response);
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setSaving(false);
    }
  }

  if (!puedeGestionar) {
    return (
      <div className="max-w-4xl">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
          No tienes permiso para registrar notas crédito.
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-5">
        <Link
          to={`/financiero/notas-credito?tipo=${tipo}`}
          className="text-sm text-blue-600 hover:underline"
        >
          ← Volver a notas crédito
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 mt-2">
          Nueva nota crédito de {etiquetaTipo(tipo).toLowerCase()}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Sube el XML de la nota crédito. Primero verás una previsualización y luego podrás guardarla.
        </p>
        {facturaPreseleccionada && (
          <p className="mt-2 text-sm text-blue-700">
            Factura seleccionada: <strong>#{facturaPreseleccionada}</strong>. La vinculación se confirma contra la referencia del XML.
          </p>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-5 mb-5">
        <label htmlFor="nc-xml" className="block text-sm font-semibold text-gray-700 mb-2">
          Archivo XML de la nota crédito
        </label>
        <input
          id="nc-xml"
          type="file"
          accept=".xml"
          onChange={handleFileChange}
          disabled={loading || saving}
          className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
        />
        <p className="mt-2 text-xs text-gray-400">
          Acepta el CreditNote directo o el AttachedDocument que lo contiene. Tamaño máximo: 10 MB.
        </p>
        {loading && <p className="mt-3 text-sm font-medium text-blue-600">Procesando XML...</p>}
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-600 whitespace-pre-line">{error}</p>
        )}
      </div>

      {preview && !guardado && (
        <>
          <div className={`rounded-xl border px-4 py-3 mb-4 ${
            preview.factura_resuelta
              ? "border-green-200 bg-green-50 text-green-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}>
            {preview.factura_resuelta ? (
              <>
                <strong>Factura encontrada: {preview.factura_resuelta.numero_completo}.</strong>{" "}
                La nota crédito se guardará como <strong>Aplicada</strong> y actualizará los saldos.
              </>
            ) : (
              <>
                <strong>Factura {preview.ref_factura_numero || preview.ref_factura_cude || "referenciada"} no registrada.</strong>{" "}
                La nota se guardará como <strong>Sin aplicar</strong> hasta que la vincules manualmente.
              </>
            )}
          </div>

          {preview.advertencias.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 mb-4">
              <p className="text-sm font-semibold text-amber-900 mb-2">Advertencias</p>
              <ul className="list-disc pl-5 space-y-1 text-sm text-amber-900">
                {preview.advertencias.map((advertencia, idx) => (
                  <li key={idx}>{advertencia}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="bg-white rounded-xl border border-gray-200 p-6 mb-5">
            <div className="flex flex-wrap justify-between items-start gap-4 mb-5">
              <div>
                <p className="text-xs font-semibold text-gray-500 tracking-wide">NOTA CRÉDITO ELECTRÓNICA</p>
                <h2 className="text-xl font-bold text-gray-900 mt-1">{preview.numero}</h2>
                <p className="text-sm text-gray-500 mt-1">
                  {formatFecha(preview.fecha_emision)} · Tipo {preview.tipo_nota_code} · {preview.moneda}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-400">CUDE</p>
                <p className="font-mono text-xs text-gray-600 break-all max-w-xs">
                  {preview.cude ? `${preview.cude.slice(0, 28)}...` : "No informado"}
                </p>
              </div>
            </div>

            {preview.motivo && (
              <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 mb-5">
                <p className="text-xs font-semibold text-gray-500 mb-1">MOTIVO</p>
                <p className="text-sm text-gray-800 whitespace-pre-line">{preview.motivo}</p>
                {preview.response_code && (
                  <p className="text-xs text-gray-500 mt-2">
                    Código de respuesta: {preview.response_code}
                    {preview.response_description ? ` — ${preview.response_description}` : ""}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 text-sm">
              <div className="border rounded-lg p-3 bg-gray-50">
                <p className="text-xs font-bold text-gray-500 mb-1">EMISOR</p>
                <p className="font-semibold">{preview.emisor.razon_social}</p>
                <p className="text-xs text-gray-600">
                  {preview.emisor.tipo_documento === "31" ? "NIT" : "CC"} {preview.emisor.numero_documento}
                </p>
                {preview.emisor.ciudad && <p className="text-xs text-gray-500">{preview.emisor.ciudad}</p>}
              </div>
              <div className="border rounded-lg p-3 bg-gray-50">
                <p className="text-xs font-bold text-gray-500 mb-1">RECEPTOR</p>
                <p className="font-semibold">{preview.receptor.razon_social}</p>
                <p className="text-xs text-gray-600">
                  {preview.receptor.tipo_documento === "31" ? "NIT" : "CC"} {preview.receptor.numero_documento}
                </p>
                {preview.receptor.ciudad && <p className="text-xs text-gray-500">{preview.receptor.ciudad}</p>}
              </div>
            </div>

            <div className="overflow-x-auto mb-5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-100 border-b text-left text-gray-600">
                    <th className="p-2 font-semibold">#</th>
                    <th className="p-2 font-semibold">Código</th>
                    <th className="p-2 font-semibold">Descripción</th>
                    <th className="p-2 font-semibold text-right">Cant.</th>
                    <th className="p-2 font-semibold text-right">Vr. unitario</th>
                    <th className="p-2 font-semibold text-right">Total</th>
                    <th className="p-2 font-semibold">Producto</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.items.map((item) => (
                    <tr key={item.numero_linea} className="border-b align-top">
                      <td className="p-2">{item.numero_linea}</td>
                      <td className="p-2">{item.codigo_producto || "—"}</td>
                      <td className="p-2 max-w-sm">{item.descripcion}</td>
                      <td className="p-2 text-right">{item.cantidad} {item.unidad_medida}</td>
                      <td className="p-2 text-right whitespace-nowrap">{formatMoneda(item.valor_unitario)}</td>
                      <td className="p-2 text-right font-medium whitespace-nowrap">{formatMoneda(item.valor_linea)}</td>
                      <td className="p-2">
                        {item.producto ? (
                          <span className="inline-block rounded bg-green-50 px-2 py-0.5 text-xs text-green-800">
                            {item.producto.nombre}
                          </span>
                        ) : (
                          <span className="inline-block rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                            Sin producto
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ml-auto max-w-xs space-y-1 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span>{formatMoneda(preview.valor_subtotal)}</span>
              </div>
              {preview.impuestos.map((imp, idx) => (
                <div key={idx} className="flex justify-between text-gray-600">
                  <span>{imp.nombre_impuesto || imp.tipo_impuesto} ({imp.porcentaje}%)</span>
                  <span>{formatMoneda(imp.valor)}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold text-base border-t pt-2 mt-2">
                <span>Total</span>
                <span>{formatMoneda(preview.valor_total)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={limpiar}
              disabled={saving}
              className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cambiar XML
            </button>
            <button
              type="button"
              onClick={() => navigate(`/financiero/notas-credito?tipo=${tipo}`)}
              disabled={saving}
              className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Guardando..." : "Guardar nota crédito"}
            </button>
          </div>
        </>
      )}

      {guardado && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700" aria-hidden="true">
            ✓
          </div>
          <h2 className="text-lg font-bold text-green-900">Nota crédito registrada</h2>
          <p className="text-sm text-green-800 mt-1">
            {guardado.estado === "aplicada"
              ? "La nota se aplicó correctamente y los saldos fueron actualizados."
              : "La nota quedó pendiente de vincular a una factura."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/financiero/notas-credito?tipo=${tipo}`)}
              className="px-5 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
            >
              Ver notas crédito
            </button>
            <button
              type="button"
              onClick={limpiar}
              className="px-5 py-2 text-sm rounded-lg border border-green-300 text-green-800 hover:bg-green-100"
            >
              Registrar otra
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
