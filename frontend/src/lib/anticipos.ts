export type EstadoAnticipo = "Disponible" | "Parcial" | "Aplicado" | "Anulado";

export interface Anticipo {
  id: number;
  fecha_pago: string;
  valor_total: string | number;
  referencia: string | null;
  observaciones: string | null;
  anulado: boolean;
  medio_pago_id: number | null;
  medio_pago: string | null;
  cliente_id: number;
  cliente: string;
  nit_cliente: string | null;
  facturas_aplicadas: number;
  total_aplicado: string | number;
  disponible: string | number;
  estado: EstadoAnticipo;
}

export interface AplicacionAnticipo {
  id: number;
  venta_id: number;
  valor_aplicado: string | number;
  created_at: string;
  factura_numero: string;
  factura_fecha: string;
  valor_a_pagar: string | number;
  valor_notas_credito: string | number;
  saldo_pendiente: string | number;
  estado: string;
}

export interface AnticipoDetalle extends Anticipo {
  aplicaciones: AplicacionAnticipo[];
}

export interface FacturaPendienteAnticipo {
  venta_id: number;
  numero_completo: string;
  fecha_emision: string;
  fecha_vencimiento_pago: string | null;
  valor_a_pagar: string | number;
  valor_notas_credito: string | number;
  valor_neto: string | number;
  valor_retencion_fuente: string | number;
  saldo_pendiente: string | number;
}

export function formatMoneda(valor: string | number | null | undefined): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
  }).format(Number(valor || 0));
}

export function formatFecha(valor: string | null | undefined): string {
  if (!valor) return "-";
  const partes = valor.split("T")[0].split("-");
  if (partes.length !== 3) return valor;
  return new Date(
    parseInt(partes[0], 10),
    parseInt(partes[1], 10) - 1,
    parseInt(partes[2], 10)
  ).toLocaleDateString("es-CO");
}

export function clasesEstado(estado: EstadoAnticipo): string {
  switch (estado) {
    case "Disponible":
      return "bg-green-100 text-green-800";
    case "Parcial":
      return "bg-amber-100 text-amber-800";
    case "Aplicado":
      return "bg-blue-100 text-blue-800";
    case "Anulado":
      return "bg-red-100 text-red-800";
    default:
      return "bg-gray-100 text-gray-800";
  }
}
