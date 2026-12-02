// Reglas puras de Cuentas por Pagar (sin BD ni red): análisis de la clave de 50 dígitos del
// comprobante electrónico del proveedor, abonos, notas de crédito, fechas y el neteo fiscal.
// Vive aparte de server.ts para poder probarlo sin levantar el servidor.

/** Montos con 5 decimales, la precisión de los comprobantes de Hacienda. */
export function redondear5(n: number): number {
  return Math.round(n * 100000) / 100000;
}

export type ClaveAnalizada =
  | { ok: true; fecha: string; cedulaEmisor: string; consecutivo: string; tipoDocumento: string }
  | { ok: false; error: string };

/** Quita ceros a la izquierda de un número de identificación ("0003101123456" → "3101123456"). */
function sinCerosIzquierda(valor: string): string {
  return valor.replace(/\D/g, "").replace(/^0+/, "");
}

/** true si "YYYY-MM-DD" es una fecha real del calendario. */
export function esFechaYmdReal(fecha: unknown): fecha is string {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const [a, m, d] = fecha.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Descompone la clave de 50 dígitos de Hacienda: país (3) + ddmmyy (6) + cédula del emisor (12) +
 * consecutivo (20, cuyos caracteres 8-9 son el tipo de documento) + situación (1) + seguridad (8).
 */
export function analizarClaveComprobante(clave: unknown): ClaveAnalizada {
  const texto = typeof clave === "string" ? clave.trim() : "";
  if (!/^\d{50}$/.test(texto)) {
    return { ok: false, error: "La clave del comprobante debe tener exactamente 50 dígitos numéricos." };
  }
  if (texto.slice(0, 3) !== "506") {
    return { ok: false, error: "La clave del comprobante no es de Costa Rica (debe empezar con 506)." };
  }
  const dd = texto.slice(3, 5);
  const mm = texto.slice(5, 7);
  const yy = texto.slice(7, 9);
  const fecha = `${2000 + Number(yy)}-${mm}-${dd}`;
  if (!esFechaYmdReal(fecha)) {
    return { ok: false, error: "La fecha incluida en la clave del comprobante no es válida." };
  }
  const consecutivo = texto.slice(21, 41);
  return {
    ok: true,
    fecha,
    cedulaEmisor: sinCerosIzquierda(texto.slice(9, 21)),
    consecutivo,
    tipoDocumento: consecutivo.slice(8, 10)
  };
}

/** ¿Son la misma identificación? Ignora guiones y ceros a la izquierda; un valor vacío nunca coincide. */
export function mismaIdentificacion(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = sinCerosIzquierda(String(a ?? ""));
  return x !== "" && x === sinCerosIzquierda(String(b ?? ""));
}

/** ¿La clave fue emitida por este proveedor? Compara las cédulas sin ceros a la izquierda ni guiones. */
export function claveEsDelProveedor(clave: { cedulaEmisor: string }, identificacionProveedor: string | null | undefined): boolean {
  const proveedor = sinCerosIzquierda(String(identificacionProveedor ?? ""));
  const emisor = sinCerosIzquierda(clave.cedulaEmisor);
  return proveedor !== "" && proveedor === emisor;
}

/**
 * Valida el monto de un abono contra el saldo. Un monto que coincide con el saldo (por menos de medio
 * céntimo) es el pago total y devuelve el saldo exacto —que puede traer 5 decimales—, para no dejar
 * residuos. Cualquier otro abono debe ser positivo, no superar el saldo y tener máximo 2 decimales.
 */
export function normalizarMontoAbono(monto: number, saldo: number): number | { error: string } {
  if (!Number.isFinite(monto) || monto <= 0) return { error: "El monto del abono debe ser mayor a cero." };
  if (Math.abs(monto - saldo) < 0.005) return saldo;
  if (monto > saldo) return { error: `El abono (₡${monto}) no puede superar el saldo pendiente (₡${saldo}).` };
  if (Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-6) return { error: "El abono admite como máximo 2 decimales." };
  return monto;
}

/** Cuánto de la nota de crédito rebaja el saldo, y cuánto sobra (ya se había pagado de más). */
export function aplicarNotaCredito(saldoPendiente: number, montoNota: number): { montoAplicado: number; saldoAFavor: number; nuevoSaldo: number } {
  const saldo = Math.max(0, saldoPendiente);
  const montoAplicado = redondear5(Math.min(saldo, montoNota));
  return {
    montoAplicado,
    saldoAFavor: redondear5(montoNota - montoAplicado),
    nuevoSaldo: redondear5(saldo - montoAplicado)
  };
}

/** Error si `fecha` no es una fecha real o es posterior a `hoy` (ambas "YYYY-MM-DD"); null si es válida. */
export function validarFechaNoFutura(fecha: unknown, hoy: string): string | null {
  if (!esFechaYmdReal(fecha)) return "La fecha debe tener el formato AAAA-MM-DD y ser una fecha real.";
  if (fecha > hoy) return "La fecha no puede ser futura.";
  return null;
}

/** Normaliza lo que devuelve el driver para una columna de fecha (string o Date) a "YYYY-MM-DD". */
export function fechaYmd(valor: unknown): string {
  if (valor instanceof Date) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${valor.getFullYear()}-${p(valor.getMonth() + 1)}-${p(valor.getDate())}`;
  }
  return String(valor ?? "").slice(0, 10);
}

/** Texto del 409 cuando una operación cae en un período del D-104 o D-101 ya cerrado. */
export function mensajePeriodoCerrado(tipo: "D104" | "D101", periodo: string): string {
  const declaracion = tipo === "D104" ? `el D-104 (IVA) de ${periodo}` : `el D-101 (renta) del ${periodo}`;
  return `La fecha del comprobante cae en un período ya cerrado: ${declaracion}. Si continúa, esa declaración quedará desactualizada y habrá que rectificarla con su contador.`;
}

/** D-104: crédito fiscal = IVA acreditable de las compras − IVA de las notas de crédito del período. */
export function creditoFiscalNeto(ivaCompras: number, ivaNotasCredito: number): number {
  return redondear5(ivaCompras - ivaNotasCredito);
}

/** D-101: compras deducibles = (total − IVA) de las compras − (total − IVA) de las notas de crédito. */
export function comprasDeduciblesNetas(
  comprasBase: number,
  notasCredito: Array<{ montoTotal: number; ivaAcreditable: number }>
): number {
  const baseNotas = notasCredito.reduce((s, n) => s + (n.montoTotal - n.ivaAcreditable), 0);
  return redondear5(comprasBase - baseNotas);
}
