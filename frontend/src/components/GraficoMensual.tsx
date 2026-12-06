import { useMemo, useState, type PointerEvent } from "react";

/**
 * Gráfico de líneas por mes (un solo eje en COP) para Ventas, Ingresos, Utilidad y Gastos.
 * - El usuario escoge qué líneas ver con los chips de la leyenda (se recuerda en localStorage).
 * - Colores: primeros 4 slots de la paleta categórica validada, fijos por serie
 *   (ocultar una serie no repinta las demás).
 * - Líneas de 2px, etiqueta directa al final de cada línea, crosshair por mes con tooltip
 *   de todas las series visibles, y vista de tabla como alternativa accesible.
 */
export interface PuntoMensual {
  mes: string; // YYYY-MM
  ventas: number;
  ingresos: number;
  utilidad: number;
  gastos: number;
}

type Clave = "ventas" | "ingresos" | "utilidad" | "gastos";

const SERIES: { key: Clave; label: string; color: string; nota: string }[] = [
  { key: "ventas", label: "Ventas", color: "#257de0", nota: "Facturado, neto de notas crédito" },
  { key: "ingresos", label: "Ingresos", color: "#f47230", nota: "Dinero recibido (pagos y anticipos)" },
  { key: "utilidad", label: "Utilidad", color: "#00b894", nota: "Utilidad de las facturas del mes" },
  { key: "gastos", label: "Gastos", color: "#f2a600", nota: "Gastos registrados en el mes" },
];

const STORAGE_KEY = "dashboard.grafico.series";
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function mesCorto(mes: string): string {
  const [y, m] = mes.split("-");
  return `${MESES[Number(m) - 1]} ${y.slice(2)}`;
}

function mesLargo(mes: string): string {
  const [y, m] = mes.split("-");
  return `${MESES[Number(m) - 1]} ${y}`;
}

function moneda(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
}

function monedaCorta(n: number): string {
  const abs = Math.abs(n);
  const signo = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${signo}$${(abs / 1_000_000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  if (abs >= 1_000) return `${signo}$${(abs / 1_000).toLocaleString("es-CO", { maximumFractionDigits: 0 })} mil`;
  return `${signo}$${abs.toLocaleString("es-CO")}`;
}

/** Paso "redondo" para las marcas del eje (1, 2, 2.5, 5 × 10^n). */
function pasoBonito(rango: number, marcas: number): number {
  const bruto = rango / marcas;
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const f = bruto / pot;
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return n * pot;
}

function seleccionInicial(): Clave[] {
  try {
    const guardado = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(guardado)) {
      const validas = SERIES.map((s) => s.key).filter((k) => guardado.includes(k));
      if (validas.length > 0) return validas;
    }
  } catch {
    // ignorar valor corrupto
  }
  return ["ventas", "ingresos", "utilidad"];
}

const W = 760;
const H = 280;
const M = { top: 14, right: 78, bottom: 28, left: 64 };

export default function GraficoMensual({ datos }: { datos: PuntoMensual[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [verTabla, setVerTabla] = useState(false);
  const [seleccion, setSeleccion] = useState<Clave[]>(seleccionInicial);

  const visibles = SERIES.filter((s) => seleccion.includes(s.key));

  function alternar(key: Clave) {
    setSeleccion((prev) => {
      const nueva = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nueva)); } catch { /* sin storage */ }
      return nueva;
    });
  }

  const anchoPlot = W - M.left - M.right;
  const n = datos.length;
  const pad = n > 1 ? Math.min(24, anchoPlot / (n * 2)) : 0;
  const x = (i: number) => (n > 1 ? M.left + pad + ((anchoPlot - pad * 2) * i) / (n - 1) : M.left + anchoPlot / 2);

  const escala = useMemo(() => {
    const valores = datos.flatMap((d) => visibles.map((s) => d[s.key]));
    const max = Math.max(0, ...valores);
    const min = Math.min(0, ...valores);
    const paso = pasoBonito(max - min || 1, 4);
    const top = Math.ceil(max / paso) * paso || paso;
    const bottom = Math.floor(min / paso) * paso;
    const marcas: number[] = [];
    for (let v = bottom; v <= top + paso / 2; v += paso) marcas.push(Math.round(v));
    const alto = H - M.top - M.bottom;
    const y = (v: number) => M.top + ((top - v) / (top - bottom)) * alto;
    return { y, marcas };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos, seleccion]);

  // Etiquetas directas al final de cada línea, separadas para que no choquen.
  const etiquetas = useMemo(() => {
    if (n === 0) return [];
    const ult = datos[n - 1];
    const items = visibles
      .map((s) => ({ key: s.key, label: s.label, color: s.color, y0: escala.y(ult[s.key]), y: escala.y(ult[s.key]) }))
      .sort((a, b) => a.y - b.y);
    const sep = 14;
    for (let i = 1; i < items.length; i++) {
      if (items[i].y - items[i - 1].y < sep) items[i].y = items[i - 1].y + sep;
    }
    const exceso = items.length ? items[items.length - 1].y - (H - M.bottom) : 0;
    if (exceso > 0) items.forEach((it) => (it.y -= exceso));
    // Si una etiqueta quedaría lejos de su línea (líneas que terminan juntas) no se ponen:
    // una etiqueta desplazada confunde más de lo que ayuda; los chips ya identifican las series.
    if (items.some((it) => Math.abs(it.y - it.y0) > 8)) return [];
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos, seleccion, escala]);

  const sinDatos = datos.every((d) => SERIES.every((s) => d[s.key] === 0));

  function onMove(e: PointerEvent<SVGSVGElement>) {
    if (n === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let mejor = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(mejor) - px)) mejor = i;
    setHover(mejor);
  }

  const puntoHover = hover !== null ? datos[hover] : null;
  const xHover = hover !== null ? x(hover) : 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Series a mostrar">
          {SERIES.map((s) => {
            const activa = seleccion.includes(s.key);
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => alternar(s.key)}
                aria-pressed={activa}
                title={s.nota}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${
                  activa ? "border-gray-300 bg-white text-gray-800" : "border-gray-200 bg-gray-50 text-gray-400"
                }`}
              >
                <span
                  className="inline-block w-3 h-0.5 rounded-full"
                  style={{ background: activa ? s.color : "#d1d5db" }}
                />
                {s.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setVerTabla((v) => !v)}
          className="text-xs text-blue-600 hover:text-blue-800 font-medium"
        >
          {verTabla ? "Ver gráfico" : "Ver tabla"}
        </button>
      </div>

      {sinDatos ? (
        <p className="text-gray-400 text-sm py-8 text-center">Sin datos en los últimos 12 meses</p>
      ) : visibles.length === 0 ? (
        <p className="text-gray-400 text-sm py-8 text-center">Selecciona al menos una serie para ver el gráfico</p>
      ) : verTabla ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-3 font-semibold text-gray-600">Mes</th>
                {visibles.map((s) => (
                  <th key={s.key} className="py-2 px-3 font-semibold text-gray-600 text-right">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {datos.map((d) => (
                <tr key={d.mes} className="border-b border-gray-100">
                  <td className="py-1.5 pr-3 text-gray-700">{mesLargo(d.mes)}</td>
                  {visibles.map((s) => (
                    <td key={s.key} className={`py-1.5 px-3 text-right tabular-nums ${d[s.key] < 0 ? "text-red-600" : "text-gray-800"}`}>
                      {moneda(d[s.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto touch-none"
            role="img"
            aria-label={`${visibles.map((s) => s.label).join(", ")} por mes, últimos 12 meses`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          >
            {/* cuadrícula y eje Y (recesivos) */}
            {escala.marcas.map((v) => (
              <g key={v}>
                <line
                  x1={M.left}
                  x2={W - M.right}
                  y1={escala.y(v)}
                  y2={escala.y(v)}
                  stroke={v === 0 ? "#9ca3af" : "#e5e7eb"}
                  strokeWidth={1}
                />
                <text x={M.left - 8} y={escala.y(v)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="#6b7280">
                  {monedaCorta(v)}
                </text>
              </g>
            ))}

            {datos.map((d, i) => (
              <text key={d.mes} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b7280">
                {mesCorto(d.mes)}
              </text>
            ))}

            {/* crosshair */}
            {hover !== null && (
              <line x1={xHover} x2={xHover} y1={M.top} y2={H - M.bottom} stroke="#9ca3af" strokeWidth={1} strokeDasharray="3 3" />
            )}

            {visibles.map((s) => (
              <polyline
                key={s.key}
                points={datos.map((d, i) => `${x(i)},${escala.y(d[s.key])}`).join(" ")}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {/* punto final de cada línea + marcadores del mes en hover (anillo blanco de 2px) */}
            {visibles.map((s) => {
              const idx = hover ?? n - 1;
              return (
                <circle
                  key={s.key}
                  cx={x(idx)}
                  cy={escala.y(datos[idx][s.key])}
                  r={4}
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
              );
            })}

            {/* etiquetas directas al final de cada línea */}
            {etiquetas.map((e) => (
              <text key={e.key} x={x(n - 1) + 10} y={e.y} dominantBaseline="middle" fontSize={11} fontWeight={500} fill="#374151">
                {e.label}
              </text>
            ))}
          </svg>

          {puntoHover && (
            <div
              className="pointer-events-none absolute top-2 z-10 bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-xs min-w-[180px]"
              style={{
                left: `${(xHover / W) * 100}%`,
                transform: xHover > W * 0.6 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
              }}
            >
              <div className="font-semibold text-gray-800 mb-1">{mesLargo(puntoHover.mes)}</div>
              {visibles.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-4 py-0.5">
                  <span className="inline-flex items-center gap-1.5 text-gray-500">
                    <span className="inline-block w-3 h-0.5 rounded-full" style={{ background: s.color }} />
                    {s.label}
                  </span>
                  <span className={`font-semibold tabular-nums ${puntoHover[s.key] < 0 ? "text-red-600" : "text-gray-900"}`}>
                    {moneda(puntoHover[s.key])}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
