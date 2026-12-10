import { fechaDia } from "./fechas";
export type TipoNotaCredito = "compra" | "venta";
export type EstadoNotaCredito = "aplicada" | "sin_aplicar" | "anulada";

export interface TerceroNotaCredito {
  tipo_documento: string;
  numero_documento: string;
  digito_verificacion?: string;
  razon_social: string;
  direccion?: string;
  ciudad?: string;
  departamento?: string;
}

export interface ItemNotaCredito {
  id?: number;
  numero_linea: number;
  descripcion: string;
  codigo_producto?: string | null;
  cantidad: number;
  unidad_medida: string;
  valor_unitario: number;
  valor_linea: number;
  producto_id?: number | null;
  producto?: { id: number; codigo: string; nombre: string } | null;
  venta_item_id?: number | null;
  gasto_id?: number | null;
  producto_nombre?: string | null;
  producto_codigo?: string | null;
}

export interface ImpuestoNotaCredito {
  id?: number;
  tipo_impuesto: string;
  nombre_impuesto?: string | null;
  porcentaje: number;
  base_gravable: number;
  valor: number;
}

export interface FacturaResueltaNC {
  id: number;
  numero_completo: string;
  valor_a_pagar: string | number;
  valor_notas_credito: string | number;
  estado: string;
}

export interface PreviewNotaCredito {
  cude: string;
  numero: string;
  numero_completo: string;
  tipo_nota_code: string;
  fecha_emision: string;
  hora_emision?: string;
  moneda: string;
  valor_subtotal: number;
  valor_total_impuestos: number;
  valor_total: number;
  motivo: string;
  response_code: string;
  response_description: string;
  ref_factura_numero: string;
  ref_factura_cude: string;
  ref_factura_fecha?: string;
  emisor: TerceroNotaCredito;
  receptor: TerceroNotaCredito;
  items: ItemNotaCredito[];
  impuestos: ImpuestoNotaCredito[];
  factura_resuelta: FacturaResueltaNC | null;
  estado_sugerido: EstadoNotaCredito;
  advertencias: string[];
}

export interface FilaNotaCredito {
  id: number;
  factura_compra_id?: number | null;
  venta_id?: number | null;
  numero: string;
  cude: string | null;
  fecha_emision: string;
  valor_total: string | number;
  estado: EstadoNotaCredito;
  factura_numero: string | null;
  factura_valor_a_pagar?: string | number | null;
  proveedor?: string;
  cliente?: string;
  emisor?: string;
  receptor?: string;
  items_count: number;
  motivo?: string | null;
  response_code?: string | null;
  response_description?: string | null;
  ref_factura_numero?: string | null;
  items?: ItemNotaCredito[];
  impuestos?: ImpuestoNotaCredito[];
}

export function formatMoneda(valor: string | number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 2,
  }).format(Number(valor || 0));
}

export function formatFecha(valor: string): string {
  if (!valor) return "-";
  return fechaDia(valor);
}

export function etiquetaEstado(estado: EstadoNotaCredito): string {
  switch (estado) {
    case "aplicada":
      return "Aplicada";
    case "sin_aplicar":
      return "Sin aplicar";
    case "anulada":
      return "Anulada";
    default:
      return estado;
  }
}

export function clasesEstado(estado: EstadoNotaCredito): string {
  switch (estado) {
    case "aplicada":
      return "bg-green-100 text-green-800";
    case "sin_aplicar":
      return "bg-amber-100 text-amber-800";
    case "anulada":
      return "bg-red-100 text-red-800";
    default:
      return "bg-gray-100 text-gray-800";
  }
}

export function etiquetaTipo(tipo: TipoNotaCredito): string {
  return tipo === "compra" ? "Compra" : "Venta";
}
