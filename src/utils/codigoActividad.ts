// Único punto de verdad del formato del código de actividad económica (servidor y cliente).

/**
 * Código de actividad económica de Hacienda (CAECR, basado en CIIU 4): "NNNN.N" (6 caracteres con
 * el punto), ej. "8610.0". Se envía tal cual en <CodigoActividadEmisor> y <CodigoActividadReceptor>.
 * Por compatibilidad con datos viejos también se acepta el formato anterior de 6 dígitos ("861001").
 * Nunca se convierte uno en otro, ni se rellena con ceros, ni se quita el punto.
 */
export const RE_CODIGO_ACTIVIDAD = /^(\d{4}\.\d|\d{6})$/;

/** Código válido (sin espacios alrededor) o null. */
export function normalizarCodigoActividad(valor: unknown): string | null {
  const texto = String(valor ?? '').trim();
  return RE_CODIGO_ACTIVIDAD.test(texto) ? texto : null;
}

/**
 * Primer código de actividad dentro de un texto libre, ej. "8610.0 (Actividades de hospitales)" o
 * "869001 Fisioterapia". Prefiere el formato NNNN.N; si no hay, busca 6 dígitos. null si no hay.
 */
export function extraerCodigoActividad(texto: unknown): string | null {
  const t = String(texto ?? '');
  const nuevo = t.match(/(?<![\d.])\d{4}\.\d(?![\d.])/);
  if (nuevo) return nuevo[0];
  const viejo = t.match(/(?<![\d.])\d{6}(?![\d.])/);
  return viejo ? viejo[0] : null;
}
