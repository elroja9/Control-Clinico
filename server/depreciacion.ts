// Depreciación de bienes de capital para el D-101 (sin BD ni red, se prueba aislada).
// Método de línea recta con prorrateo mensual: en el año en que el bien empieza a usarse se
// deprecia desde ese mes hasta diciembre; después, el año completo, sin pasar nunca del costo.
// Las tasas salen de la tabla activos_categorias (el contador las puede ajustar), no del código.

const redondear2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface EntradaDepreciacion {
  /** Costo depreciable: total de la compra menos el IVA acreditado, menos notas de crédito. */
  costo: number;
  /** Porcentaje anual (p. ej. 10 = 10 % por año). */
  tasaAnual: number;
  /** Fecha en que el bien empieza a usarse, 'YYYY-MM-DD'. */
  fechaInicioUso: string;
  anio: number;
}

/** Año y mes (1-12) de una fecha 'YYYY-MM-DD', o null si no es válida. */
function anioMes(fecha: string): { anio: number; mes: number } | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(fecha ?? ""));
  if (!m) return null;
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 ? { anio: Number(m[1]), mes } : null;
}

/** Depreciación acumulada al 31 de diciembre de `anio` (0 antes del año de inicio de uso). */
export function depreciacionAcumulada(e: EntradaDepreciacion): number {
  const inicio = anioMes(e.fechaInicioUso);
  if (!inicio || !(e.costo > 0) || !(e.tasaAnual > 0) || !Number.isInteger(e.anio) || e.anio < inicio.anio) return 0;
  const meses = (13 - inicio.mes) + 12 * (e.anio - inicio.anio);
  const mensual = (e.costo * e.tasaAnual) / 100 / 12;
  return redondear2(Math.min(e.costo, mensual * meses));
}

/** Depreciación que corresponde al año `anio`. */
export function depreciacionDelAnio(e: EntradaDepreciacion): number {
  return redondear2(depreciacionAcumulada(e) - depreciacionAcumulada({ ...e, anio: e.anio - 1 }));
}

/**
 * Costo del bien: lo que se pagó sin el IVA que ya se acreditó en el D-104, menos la base de las
 * notas de crédito del proveedor sobre esa compra. Nunca negativo.
 */
export function costoBienCapital(cuenta: {
  montoTotal: number;
  ivaAcreditable: number;
  notasCredito?: Array<{ montoTotal: number; ivaAcreditable: number }>;
}): number {
  const baseNotas = (cuenta.notasCredito || []).reduce((s, n) => s + (Number(n.montoTotal) - Number(n.ivaAcreditable)), 0);
  const costo = Number(cuenta.montoTotal) - (Number(cuenta.ivaAcreditable) || 0) - baseNotas;
  return Math.max(0, Math.round(costo * 100000) / 100000);
}

export type ClasificacionValidada =
  | { ok: true; esBienCapital: boolean; idCategoriaActivo: number | null; fechaInicioUso: string | null }
  | { ok: false; error: string };

/**
 * Valida la clasificación de una compra como bien de capital. Sin la marca se limpian categoría y
 * fecha; con ella la categoría debe existir y estar activa, y la fecha de inicio de uso (por omisión
 * la de la factura) debe ser una fecha real.
 */
export function validarClasificacionBienCapital(
  entrada: { esBienCapital?: unknown; idCategoriaActivo?: unknown; fechaInicioUso?: unknown },
  fechaRegistro: string,
  categorias: Array<{ id: number; activo: boolean }>
): ClasificacionValidada {
  if (!entrada.esBienCapital) return { ok: true, esBienCapital: false, idCategoriaActivo: null, fechaInicioUso: null };
  const idCategoria = Number(entrada.idCategoriaActivo);
  if (!Number.isInteger(idCategoria) || !categorias.some(c => c.id === idCategoria && c.activo)) {
    return { ok: false, error: "Seleccione una categoría de activo válida y activa para el bien de capital." };
  }
  const texto = entrada.fechaInicioUso == null ? "" : String(entrada.fechaInicioUso).trim();
  const fecha = texto || fechaRegistro;
  if (!anioMes(fecha)) return { ok: false, error: "La fecha de inicio de uso debe tener el formato AAAA-MM-DD y ser una fecha real." };
  const [a, m, d] = fecha.split("-").map(Number);
  const real = new Date(Date.UTC(a, m - 1, d));
  if (real.getUTCFullYear() !== a || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) {
    return { ok: false, error: "La fecha de inicio de uso debe tener el formato AAAA-MM-DD y ser una fecha real." };
  }
  return { ok: true, esBienCapital: true, idCategoriaActivo: idCategoria, fechaInicioUso: fecha };
}

export interface CuentaBienCapital {
  idCuentaPagar: number;
  proveedor: string;
  numeroFactura: string | null;
  fechaRegistro: string;
  /** Si falta, se usa la fecha de la factura. */
  fechaInicioUso: string | null;
  categoria: string | null;
  tasaAnual: number;
  montoTotal: number;
  ivaAcreditable: number;
  notasCredito?: Array<{ montoTotal: number; ivaAcreditable: number }>;
}

export interface BienCapitalD101 {
  idCuentaPagar: number;
  proveedor: string;
  numeroFactura: string | null;
  fecha: string;
  fechaInicioUso: string;
  categoria: string | null;
  costo: number;
  tasaAnual: number;
  depreciacionAnio: number;
  depreciacionAcumulada: number;
}

/** Bienes de capital que ya estaban en uso al cierre de `anio`, con su depreciación del año y acumulada. */
export function calcularBienesCapital(cuentas: CuentaBienCapital[], anio: number): BienCapitalD101[] {
  const bienes: BienCapitalD101[] = [];
  for (const c of cuentas) {
    const fechaInicioUso = c.fechaInicioUso || c.fechaRegistro;
    const inicio = anioMes(fechaInicioUso);
    if (!inicio || inicio.anio > anio) continue;
    const entrada = { costo: costoBienCapital(c), tasaAnual: Number(c.tasaAnual) || 0, fechaInicioUso, anio };
    bienes.push({
      idCuentaPagar: c.idCuentaPagar,
      proveedor: c.proveedor,
      numeroFactura: c.numeroFactura,
      fecha: c.fechaRegistro,
      fechaInicioUso,
      categoria: c.categoria,
      costo: redondear2(entrada.costo),
      tasaAnual: entrada.tasaAnual,
      depreciacionAnio: depreciacionDelAnio(entrada),
      depreciacionAcumulada: depreciacionAcumulada(entrada)
    });
  }
  return bienes.sort((a, b) => a.fechaInicioUso.localeCompare(b.fechaInicioUso) || a.idCuentaPagar - b.idCuentaPagar);
}
