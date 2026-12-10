/**
 * Fechas de "solo día" (columnas DATE de PostgreSQL: fecha de gasto, fecha_emision, fecha_pago...).
 *
 * El backend corre en UTC y node-pg serializa un DATE como medianoche UTC
 * ("2026-07-14T00:00:00.000Z"). Si se hace `new Date(valor).toLocaleDateString()`
 * el navegador (Colombia, UTC−5) lo pasa al día anterior (13/07 7 p. m.).
 * Por eso aquí se toma el día tal cual viene (YYYY-MM-DD) sin convertir zona horaria.
 * NO usar para timestamps reales (created_at, etc.): esos sí deben convertirse a hora local.
 */
export function fechaDia(valor?: string | null): string {
  if (!valor) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!m) return valor;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** Hoy en la zona horaria del navegador, como YYYY-MM-DD (para inputs type="date"). */
export function hoyLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
