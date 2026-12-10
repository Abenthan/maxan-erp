import { fechaCorta, type ReporteDocumentoData } from "../lib/reportes";
import DocumentoImpresion, { DatoFila, Seccion } from "./DocumentoImpresion";

export default function ReporteDocumento({ data }: { data: ReporteDocumentoData }) {
  return (
    <DocumentoImpresion titulo="REPORTE DE SERVICIO" numero={data.numeroReporte}>
      <div className="mt-6 border-t border-gray-100 pt-4">
        <table className="w-full border-collapse text-sm">
          <tbody>
            <DatoFila label="Cliente" valor={data.cliente_nombre} />
            <DatoFila label="Caso" valor={data.caso_numero} />
            <DatoFila label="Fecha del caso" valor={fechaCorta(data.caso_fecha)} />
            <DatoFila label="Servicio solicitado por" valor={data.contacto_nombre} />
            <DatoFila label="Técnico" valor={data.tecnico_nombre} />
          </tbody>
        </table>
      </div>

      <Seccion titulo="Descripción del caso">
        <p className="text-sm font-semibold text-gray-900 mb-1">{data.caso_titulo}</p>
        {data.caso_descripcion ? (
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{data.caso_descripcion}</p>
        ) : (
          <p className="text-sm text-gray-400">Sin descripción registrada</p>
        )}
      </Seccion>

      {data.recursos.length > 0 && (
        <Seccion titulo="Recursos involucrados">
          <ul className="space-y-1.5">
            {data.recursos.map((r) => (
              <li key={r.id} className="text-sm text-gray-700">
                • {r.nombre}
                {r.serial && <span className="font-mono text-gray-500"> (Serial {r.serial})</span>}
                {(r.marca || r.modelo) && (
                  <span className="text-gray-500"> — {[r.marca, r.modelo].filter(Boolean).join(" ")}</span>
                )}
                {r.ubicacion && <span className="text-gray-500"> · {r.ubicacion}</span>}
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      {data.detalles.length > 0 && (
        <Seccion titulo="Actuaciones">
            <ul className="space-y-1.5">
            {data.detalles.map((d) => (
              <li key={d.id} className="text-sm text-gray-700 whitespace-pre-wrap mt-0.5">
                • {d.contenido}
              </li>
            ))}
            </ul>
        </Seccion>
      )}

      {data.solucion && data.solucion.trim() && (
        <Seccion titulo="Solución">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{data.solucion}</p>
        </Seccion>
      )}

      {data.resumen && data.resumen.trim() && (
        <Seccion titulo="Resumen">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{data.resumen}</p>
        </Seccion>
      )}

    </DocumentoImpresion>
  );
}
