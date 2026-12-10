import { fechaCorta, formatCantidad } from "../lib/reportes";
import DocumentoImpresion, { DatoFila, Seccion } from "./DocumentoImpresion";

export interface CuentaCobroData {
  numero_completo: string;
  fecha_emision: string;
  fecha_vencimiento: string | null;
  receptor: string;
  nit_receptor: string;
  valor_a_pagar: string;
  valor_notas_credito: string;
  valor_neto: string;
  observaciones: string | null;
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

function moneda(v: string | number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(v) || 0);
}

export default function CuentaCobroDocumento({ data }: { data: CuentaCobroData }) {
  const notas = Number(data.valor_notas_credito) || 0;
  return (
    <DocumentoImpresion titulo="CUENTA DE COBRO" numero={data.numero_completo}>
      <div className="mt-6 border-t border-gray-100 pt-4">
        <table className="w-full border-collapse text-sm">
          <tbody>
            <DatoFila label="Cliente" valor={data.receptor} />
            <DatoFila label="NIT / Documento" valor={data.nit_receptor} />
            <DatoFila label="Fecha" valor={fechaCorta(data.fecha_emision)} />
            {data.fecha_vencimiento && (
              <DatoFila label="Fecha de vencimiento" valor={fechaCorta(data.fecha_vencimiento)} />
            )}
          </tbody>
        </table>
      </div>

      <Seccion titulo="Detalle">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase tracking-wide text-gray-500">
              <th className="text-left px-2 py-2">#</th>
              <th className="text-left px-2 py-2">Descripción</th>
              <th className="text-right px-2 py-2">Cant.</th>
              <th className="text-right px-2 py-2">Vr. unitario</th>
              <th className="text-right px-2 py-2">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((it) => (
              <tr key={it.id} className="border-b border-gray-100">
                <td className="px-2 py-2 text-gray-500">{it.numero_linea}</td>
                <td className="px-2 py-2 text-gray-900">{it.descripcion}</td>
                <td className="px-2 py-2 text-right">{formatCantidad(it.cantidad)}</td>
                <td className="px-2 py-2 text-right">{moneda(it.valor_unitario)}</td>
                <td className="px-2 py-2 text-right font-medium">{moneda(it.valor_linea)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 flex justify-end">
          <div className="w-72 space-y-1 text-sm">
            {data.impuestos.map((imp) => (
              <div key={imp.id} className="flex justify-between text-gray-700">
                <span>{imp.nombre_impuesto || `Impuesto ${imp.tipo_impuesto}`} ({imp.porcentaje}%)</span>
                <span>{moneda(imp.valor)}</span>
              </div>
            ))}
            {notas > 0 && (
              <>
                <div className="flex justify-between text-gray-700">
                  <span>Subtotal</span>
                  <span>{moneda(data.valor_a_pagar)}</span>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>Notas crédito</span>
                  <span>-{moneda(notas)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between font-bold text-base border-t border-gray-300 pt-1 mt-1">
              <span>TOTAL A PAGAR</span>
              <span>{moneda(data.valor_neto ?? data.valor_a_pagar)}</span>
            </div>
          </div>
        </div>
      </Seccion>

      {data.observaciones && data.observaciones.trim() && (
        <Seccion titulo="Observaciones">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{data.observaciones}</p>
        </Seccion>
      )}
    </DocumentoImpresion>
  );
}
