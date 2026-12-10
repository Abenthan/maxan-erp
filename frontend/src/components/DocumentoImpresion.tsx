import type { ReactNode } from "react";
import { EMPRESA } from "../lib/reportes";

/**
 * Hoja imprimible estándar de Maxan: encabezado (logo, slogan, contacto, doble línea azul),
 * título del documento con su número, contenido y pie de firma.
 * Usar en TODOS los documentos que se impriman (reportes, cuentas de cobro, etc.).
 * El CSS de impresión (index.css) imprime solo el elemento #reporte-imprimir,
 * por eso debe haber un único DocumentoImpresion montado por página.
 */
export default function DocumentoImpresion({
  titulo,
  numero,
  children,
  pie,
  className = "",
}: {
  titulo: string;
  numero?: string | number | null;
  children: ReactNode;
  /** Reemplaza el pie de firma por defecto (p. ej. firmas de emisor y cliente). */
  pie?: ReactNode;
  className?: string;
}) {
  return (
    <div
      id="reporte-imprimir"
      className={`bg-white shadow-lg border border-gray-200 rounded-sm mx-auto w-full max-w-3xl px-10 py-9 print:shadow-none print:border-none ${className}`}
    >
      <header className="flex items-start justify-between gap-6">
        <img src="/logo-maxan.svg" alt="Maxan Sistemas" className="h-11 w-auto" />
        <div className="text-right">
          <p className="text-lg font-bold text-gray-900 leading-tight">{EMPRESA.slogan}</p>
          <p className="text-xs text-gray-500 mt-2">{EMPRESA.telefono} &nbsp;·&nbsp; {EMPRESA.website}</p>
        </div>
      </header>

      <div className="mt-3 border-t-[3px] border-blue-600" />
      <div className="mt-[3px] border-t border-blue-600" />

      <div className="mt-7 flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-bold text-gray-900">{titulo}</h2>
        {numero != null && numero !== "" && (
          <span className="text-xl font-bold text-blue-600">N° {numero}</span>
        )}
      </div>

      {children}

      {pie ?? (
        <footer className="mt-14 pt-6">
          <div className="w-64 border-t border-gray-300 pt-2">
            <p className="text-xs text-gray-600">{EMPRESA.nombre}</p>
            <p className="text-xs text-gray-500">{EMPRESA.telefono} · {EMPRESA.website}</p>
          </div>
        </footer>
      )}
    </div>
  );
}

export function DatoFila({ label, valor }: { label: string; valor?: string | null }) {
  return (
    <tr className="border-b border-gray-100">
      <td className="w-56 px-3 py-2 align-top bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </td>
      <td className="px-3 py-2 align-top text-sm text-gray-900">
        {valor && valor.trim() ? valor : "—"}
      </td>
    </tr>
  );
}

export function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="text-xs font-bold uppercase tracking-wide text-blue-600 border-b border-gray-200 pb-1 mb-3">
        {titulo}
      </h3>
      {children}
    </section>
  );
}
