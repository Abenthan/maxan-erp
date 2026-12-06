/**
 * Selector de periodo compartido (Utilidad, Ingresos):
 * - "Mes": un mes calendario completo.
 * - "Rango": fecha desde / hasta (ambas inclusivas, cualquiera puede quedar vacía).
 * - "Todo": sin filtro de fechas.
 */
export type ModoPeriodo = "mes" | "rango" | "todo";

export interface Periodo {
  modo: ModoPeriodo;
  mes: string; // YYYY-MM
  desde: string; // YYYY-MM-DD
  hasta: string; // YYYY-MM-DD
}

function mesActual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function periodoInicial(): Periodo {
  return { modo: "mes", mes: mesActual(), desde: "", hasta: "" };
}

/** Rango de fechas (YYYY-MM-DD) listo para enviar al backend como ?desde=&hasta= */
export function rangoDePeriodo(p: Periodo): Record<string, string> {
  if (p.modo === "todo") return {};
  if (p.modo === "mes") {
    if (!p.mes) return {};
    const [y, m] = p.mes.split("-").map(Number);
    const ultimo = new Date(y, m, 0).getDate();
    return { desde: `${p.mes}-01`, hasta: `${p.mes}-${String(ultimo).padStart(2, "0")}` };
  }
  const r: Record<string, string> = {};
  if (p.desde) r.desde = p.desde;
  if (p.hasta) r.hasta = p.hasta;
  return r;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function fechaCorta(f: string): string {
  const [y, m, d] = f.split("-");
  return `${Number(d)} ${MESES[Number(m) - 1].slice(0, 3)} ${y}`;
}

/** Texto legible del periodo, p. ej. "diciembre 2026" o "1 ene 2026 – 31 mar 2026". */
export function etiquetaPeriodo(p: Periodo): string {
  if (p.modo === "todo") return "Todo el historial";
  if (p.modo === "mes") {
    if (!p.mes) return "Todo el historial";
    const [y, m] = p.mes.split("-");
    return `${MESES[Number(m) - 1]} ${y}`;
  }
  if (p.desde && p.hasta) return `${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}`;
  if (p.desde) return `Desde ${fechaCorta(p.desde)}`;
  if (p.hasta) return `Hasta ${fechaCorta(p.hasta)}`;
  return "Todo el historial";
}

const inputCls = "px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white";

export default function SelectorPeriodo({ value, onChange }: { value: Periodo; onChange: (p: Periodo) => void }) {
  const modos: { id: ModoPeriodo; label: string }[] = [
    { id: "mes", label: "Mes" },
    { id: "rango", label: "Rango" },
    { id: "todo", label: "Todo" },
  ];

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Periodo</label>
        <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden" role="group" aria-label="Tipo de periodo">
          {modos.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={value.modo === m.id}
              onClick={() => onChange({ ...value, modo: m.id, mes: value.mes || mesActual() })}
              className={`px-3 py-2 text-sm border-l first:border-l-0 border-gray-300 ${
                value.modo === m.id ? "bg-blue-600 text-white font-semibold" : "bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {value.modo === "mes" && (
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Mes</label>
          <input
            type="month"
            value={value.mes}
            onChange={(e) => onChange({ ...value, mes: e.target.value })}
            className={inputCls}
          />
        </div>
      )}

      {value.modo === "rango" && (
        <>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Desde</label>
            <input
              type="date"
              value={value.desde}
              max={value.hasta || undefined}
              onChange={(e) => onChange({ ...value, desde: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Hasta</label>
            <input
              type="date"
              value={value.hasta}
              min={value.desde || undefined}
              onChange={(e) => onChange({ ...value, hasta: e.target.value })}
              className={inputCls}
            />
          </div>
        </>
      )}
    </div>
  );
}
