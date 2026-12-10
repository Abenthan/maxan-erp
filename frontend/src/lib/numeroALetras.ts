const UNIDADES = ["", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE"];
const ESPECIALES = ["DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE"];
const VEINTIS = ["VEINTE", "VEINTIUNO", "VEINTIDÓS", "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"];
const DECENAS = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const CENTENAS = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

/** Apócope ante sustantivo: "VEINTIUNO" → "VEINTIÚN", "UNO" → "UN" */
function apocope(t: string): string {
  return t.replace(/VEINTIUNO$/, "VEINTIÚN").replace(/UNO$/, "UN");
}

function decenas(n: number): string {
  if (n < 10) return UNIDADES[n];
  if (n < 20) return ESPECIALES[n - 10];
  if (n < 30) return VEINTIS[n - 20];
  const u = n % 10;
  return DECENAS[Math.floor(n / 10)] + (u ? ` Y ${UNIDADES[u]}` : "");
}

function centenas(n: number): string {
  if (n === 100) return "CIEN";
  const c = Math.floor(n / 100);
  const resto = n % 100;
  return [CENTENAS[c], decenas(resto)].filter(Boolean).join(" ");
}

/** Convierte 0..999.999 */
function miles(n: number): string {
  const m = Math.floor(n / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (m === 1) partes.push("MIL");
  else if (m > 1) partes.push(`${apocope(centenas(m))} MIL`);
  if (resto) partes.push(centenas(resto));
  return partes.join(" ");
}

/** Entero a letras en español (hasta 999.999.999.999). Ej: 95000 → "NOVENTA Y CINCO MIL" */
export function enteroALetras(valor: number): string {
  const n = Math.floor(Math.abs(valor));
  if (n === 0) return "CERO";
  const millones = Math.floor(n / 1_000_000);
  const resto = n % 1_000_000;
  const partes: string[] = [];
  if (millones === 1) partes.push("UN MILLÓN");
  else if (millones > 1) partes.push(`${apocope(miles(millones))} MILLONES`);
  if (resto) partes.push(miles(resto));
  return partes.join(" ");
}

/** Valor en pesos a letras: 95000 → "NOVENTA Y CINCO MIL PESOS M/CTE" */
export function pesosALetras(valor: number): string {
  const n = Math.round(Math.abs(valor));
  let texto = apocope(enteroALetras(n));
  // "UN MILLÓN PESOS" → "UN MILLÓN DE PESOS" (millones exactos)
  if (n >= 1_000_000 && n % 1_000_000 === 0) texto += " DE";
  return `${texto} PESOS M/CTE`;
}
