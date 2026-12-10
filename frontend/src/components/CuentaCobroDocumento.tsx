import type { ReactNode } from "react";
import { formatCantidad } from "../lib/reportes";
import { pesosALetras } from "../lib/numeroALetras";
import DocumentoImpresion from "./DocumentoImpresion";
import { fechaDia } from "../lib/fechas";

export interface CuentaCobroData {
  numero_completo: string;
  fecha_emision: string;
  fecha_vencimiento: string | null;
  emisor: string;
  nit_emisor: string;
  receptor: string;
  nit_receptor: string;
  valor_a_pagar: string;
  valor_notas_credito: string;
  valor_neto: string;
  observaciones: string | null;
  valor_retencion_fuente?: string | null;
  valor_retencion_iva?: string | null;
  valor_retencion_ica?: string | null;
  emisor_tipo_documento?: string | null;
  emisor_dv?: string | null;
  emisor_direccion?: string | null;
  emisor_ciudad?: string | null;
  emisor_departamento?: string | null;
  emisor_telefono?: string | null;
  emisor_email?: string | null;
  receptor_tipo_documento?: string | null;
  receptor_dv?: string | null;
  receptor_direccion?: string | null;
  receptor_ciudad?: string | null;
  receptor_departamento?: string | null;
  receptor_telefono?: string | null;
  receptor_email?: string | null;
  forma_pago?: "contado" | "credito" | null;
  medio_pago?: string | null;
  items: {
    id: number;
    numero_linea: number;
    descripcion: string;
    codigo_producto: string;
    cantidad: string;
    unidad_medida: string;
    valor_unitario: string;
    valor_linea: string;
  }[];
  impuestos: {
    id: number;
    tipo_impuesto: string;
    nombre_impuesto: string;
    porcentaje: string;
    valor: string;
  }[];
}

/** Códigos DIAN de tipo de documento → sigla */
const TIPOS_DOC: Record<string, string> = {
  "11": "RC", "12": "TI", "13": "CC", "21": "TE", "22": "CE",
  "31": "NIT", "41": "PA", "42": "DE", "47": "PEP", "48": "PPT",
};

function documento(tipo?: string | null, numero?: string | null, dv?: string | null): string {
  if (!numero) return "";
  const sigla = (tipo && TIPOS_DOC[tipo]) || "NIT";
  return `${sigla} ${numero}${dv ? `-${dv}` : ""}`;
}

function lugar(ciudad?: string | null, departamento?: string | null): string {
  return [ciudad, departamento].filter((x) => x && x.trim()).join(", ");
}

function moneda(v: string | number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(v) || 0);
}

function Recuadro({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="border border-gray-300 rounded-sm break-inside-avoid">
      <div className="bg-blue-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white print:[print-color-adjust:exact]">
        {titulo}
      </div>
      <div className="px-3 py-2 text-xs text-gray-700 space-y-0.5">{children}</div>
    </div>
  );
}

function Linea({ label, valor }: { label: string; valor?: string | null }) {
  if (!valor || !valor.trim()) return null;
  return (
    <p>
      <span className="font-semibold text-gray-500">{label}: </span>
      <span className="text-gray-900">{valor}</span>
    </p>
  );
}

function FilaTotal({ label, valor, negativo }: { label: string; valor: number; negativo?: boolean }) {
  return (
    <div className="flex justify-between px-3 py-1 text-gray-700">
      <span>{label}</span>
      <span>{negativo ? "-" : ""}{moneda(valor)}</span>
    </div>
  );
}

export default function CuentaCobroDocumento({ data }: { data: CuentaCobroData }) {
  const subtotal = data.items.reduce((s, it) => s + (Number(it.valor_linea) || 0), 0);
  const notas = Number(data.valor_notas_credito) || 0;
  const retenciones = [
    { label: "Retención en la fuente", valor: Number(data.valor_retencion_fuente) || 0 },
    { label: "Retención de IVA", valor: Number(data.valor_retencion_iva) || 0 },
    { label: "Retención de ICA", valor: Number(data.valor_retencion_ica) || 0 },
  ].filter((r) => r.valor > 0);
  // valor_neto ya descuenta notas crédito; las retenciones se restan aparte (igual que el pago de contado)
  const total =
    (Number(data.valor_neto ?? data.valor_a_pagar) || 0) - retenciones.reduce((s, r) => s + r.valor, 0);

  const formaPago =
    data.forma_pago === "contado"
      ? `Contado${data.medio_pago ? ` · ${data.medio_pago}` : ""}`
      : data.forma_pago === "credito"
        ? "Crédito"
        : null;

  const firmas = (
    <footer className="mt-16 grid grid-cols-2 gap-16 break-inside-avoid">
      <div className="border-t border-gray-400 pt-2">
        <p className="text-xs font-semibold text-gray-800">{data.emisor}</p>
        <p className="text-[11px] text-gray-500">
          {documento(data.emisor_tipo_documento, data.nit_emisor, data.emisor_dv)}
        </p>
        <p className="text-[11px] text-gray-500">Firma del emisor</p>
      </div>
      <div className="border-t border-gray-400 pt-2">
        <p className="text-xs font-semibold text-gray-800">Recibido / Aceptado</p>
        <p className="text-[11px] text-gray-500">Nombre, documento y fecha</p>
      </div>
    </footer>
  );

  return (
    <DocumentoImpresion titulo="CUENTA DE COBRO" numero={data.numero_completo} pie={firmas}>
      {/* Emisor + datos del documento */}
      <div className="mt-6 grid grid-cols-[3fr_2fr] gap-4">
        <Recuadro titulo="Emisor">
          <p className="text-sm font-bold text-gray-900">{data.emisor}</p>
          <p className="font-semibold text-gray-700">
            {documento(data.emisor_tipo_documento, data.nit_emisor, data.emisor_dv)}
          </p>
          <Linea label="Dirección" valor={data.emisor_direccion} />
          <Linea label="Ciudad" valor={lugar(data.emisor_ciudad, data.emisor_departamento)} />
          <Linea label="Teléfono" valor={data.emisor_telefono} />
          <Linea label="Email" valor={data.emisor_email} />
        </Recuadro>
        <Recuadro titulo="Documento">
          <Linea label="Número" valor={data.numero_completo} />
          <Linea label="Fecha de emisión" valor={fechaDia(data.fecha_emision)} />
          {data.fecha_vencimiento && (
            <Linea label="Fecha de vencimiento" valor={fechaDia(data.fecha_vencimiento)} />
          )}
          <Linea label="Forma de pago" valor={formaPago} />
          <Linea label="Moneda" valor="COP" />
        </Recuadro>
      </div>

      {/* Cliente */}
      <div className="mt-4">
        <Recuadro titulo="Cliente / Adquiriente">
          <div className="grid grid-cols-2 gap-x-6">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-gray-900">{data.receptor}</p>
              <p className="font-semibold text-gray-700">
                {documento(data.receptor_tipo_documento, data.nit_receptor, data.receptor_dv) || "—"}
              </p>
              <Linea label="Dirección" valor={data.receptor_direccion} />
            </div>
            <div className="space-y-0.5">
              <Linea label="Ciudad" valor={lugar(data.receptor_ciudad, data.receptor_departamento)} />
              <Linea label="Teléfono" valor={data.receptor_telefono} />
              <Linea label="Email" valor={data.receptor_email} />
            </div>
          </div>
        </Recuadro>
      </div>

      {/* Ítems */}
      <table className="mt-6 w-full border-collapse text-xs">
        <thead>
          <tr className="bg-blue-600 text-white print:[print-color-adjust:exact]">
            <th className="border border-blue-600 px-2 py-1.5 text-center w-8">#</th>
            <th className="border border-blue-600 px-2 py-1.5 text-left w-20">Código</th>
            <th className="border border-blue-600 px-2 py-1.5 text-left">Descripción</th>
            <th className="border border-blue-600 px-2 py-1.5 text-center w-12">Und</th>
            <th className="border border-blue-600 px-2 py-1.5 text-right w-14">Cant.</th>
            <th className="border border-blue-600 px-2 py-1.5 text-right w-24">Vr. unitario</th>
            <th className="border border-blue-600 px-2 py-1.5 text-right w-24">Total</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((it, i) => (
            <tr key={it.id} className={i % 2 ? "bg-gray-50 print:[print-color-adjust:exact]" : ""}>
              <td className="border border-gray-300 px-2 py-1.5 text-center text-gray-500">{it.numero_linea}</td>
              <td className="border border-gray-300 px-2 py-1.5 text-gray-600">{it.codigo_producto || "—"}</td>
              <td className="border border-gray-300 px-2 py-1.5 text-gray-900">{it.descripcion}</td>
              <td className="border border-gray-300 px-2 py-1.5 text-center text-gray-600">{it.unidad_medida || "—"}</td>
              <td className="border border-gray-300 px-2 py-1.5 text-right">{formatCantidad(it.cantidad)}</td>
              <td className="border border-gray-300 px-2 py-1.5 text-right">{moneda(it.valor_unitario)}</td>
              <td className="border border-gray-300 px-2 py-1.5 text-right font-medium">{moneda(it.valor_linea)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Valor en letras + totales */}
      <div className="mt-4 grid grid-cols-[1fr_16rem] gap-4 items-start break-inside-avoid">
        <div className="space-y-3">
          <div className="border border-gray-300 rounded-sm px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Valor en letras</p>
            <p className="text-xs font-semibold text-gray-900 mt-0.5">{pesosALetras(total)}</p>
          </div>
          {data.observaciones && data.observaciones.trim() && (
            <div className="border border-gray-300 rounded-sm px-3 py-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Observaciones</p>
              <p className="text-xs text-gray-700 mt-0.5 whitespace-pre-wrap">{data.observaciones}</p>
            </div>
          )}
        </div>

        <div className="border border-gray-300 rounded-sm text-xs">
          <FilaTotal label="Subtotal" valor={subtotal} />
          {data.impuestos.map((imp) => (
            <FilaTotal
              key={imp.id}
              label={`${imp.nombre_impuesto || `Impuesto ${imp.tipo_impuesto}`} (${Number(imp.porcentaje)}%)`}
              valor={Number(imp.valor) || 0}
            />
          ))}
          {retenciones.map((r) => (
            <FilaTotal key={r.label} label={r.label} valor={r.valor} negativo />
          ))}
          {notas > 0 && <FilaTotal label="Notas crédito" valor={notas} negativo />}
          <div className="flex justify-between bg-blue-600 px-3 py-2 text-sm font-bold text-white print:[print-color-adjust:exact]">
            <span>TOTAL A PAGAR</span>
            <span>{moneda(total)}</span>
          </div>
        </div>
      </div>
    </DocumentoImpresion>
  );
}
