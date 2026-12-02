// Reglas puras de Cuentas por Cobrar y del saldo a favor de los clientes (sin BD ni red):
// ajuste de una cuenta por una Nota de Crédito, saldo a favor que nace al anular una factura con
// abonos, aplicación y devolución del saldo a favor, y la fecha de los abonos.
// Vive aparte de server.ts para poder probarlo sin levantar el servidor.

import { normalizarMontoAbono, redondear5, validarFechaNoFutura } from "./cxpReglas";

export type EstadoCuentaCobrarRegla = "PENDIENTE" | "PAGADA" | "ANULADA";
export type EstadoSaldoFavor = "DISPONIBLE" | "AGOTADO" | "REVERTIDO";

/** Diferencia máxima (medio céntimo) para tratar dos montos como iguales. */
const TOLERANCIA = 0.005;

/** Saldo a favor que deja anular una factura cuya cuenta por cobrar ya recibió abonos: su suma. */
export function saldoFavorPorAnulacion(pagos: Array<{ monto: number }>): number {
  return Math.max(0, redondear5(pagos.reduce((suma, p) => suma + (Number(p.monto) || 0), 0)));
}

export interface CuentaParaAjuste {
  montoTotal: number;
  saldoPendiente: number;
  estado: EstadoCuentaCobrarRegla;
}

export interface ResultadoCredito {
  montoTotal: number;
  saldoPendiente: number;
  estado: EstadoCuentaCobrarRegla;
  /** Lo acreditado que excede lo que el cliente todavía debía: queda como saldo a favor. */
  saldoAFavor: number;
}

/**
 * Efecto de una Nota de Crédito sobre una cuenta por cobrar. Solo una cuenta PENDIENTE se rebaja, y
 * solo hasta su saldo: el total baja lo mismo que el saldo, así que nunca queda por debajo de lo ya
 * cobrado ni con saldo negativo. Lo que sobra (y todo el monto si la cuenta ya estaba PAGADA) es
 * dinero del cliente: saldo a favor. Una cuenta ANULADA no cambia.
 */
export function aplicarCreditoACuenta(cuenta: CuentaParaAjuste, montoNota: number): ResultadoCredito {
  const monto = Math.max(0, redondear5(montoNota));
  if (cuenta.estado === "ANULADA") {
    return { montoTotal: cuenta.montoTotal, saldoPendiente: cuenta.saldoPendiente, estado: cuenta.estado, saldoAFavor: 0 };
  }
  if (cuenta.estado === "PAGADA") {
    return { montoTotal: cuenta.montoTotal, saldoPendiente: cuenta.saldoPendiente, estado: "PAGADA", saldoAFavor: monto };
  }
  const saldo = Math.max(0, cuenta.saldoPendiente);
  const aplicado = redondear5(Math.min(saldo, monto));
  const saldoPendiente = redondear5(saldo - aplicado);
  return {
    montoTotal: Math.max(0, redondear5(cuenta.montoTotal - aplicado)),
    saldoPendiente,
    estado: saldoPendiente <= 0 ? "PAGADA" : "PENDIENTE",
    saldoAFavor: redondear5(monto - aplicado)
  };
}

/** Estado del saldo a favor según lo que le queda disponible (un saldo revertido no cambia). */
export function estadoSaldoFavor(saldoDisponible: number, estadoActual: EstadoSaldoFavor = "DISPONIBLE"): EstadoSaldoFavor {
  if (estadoActual === "REVERTIDO") return "REVERTIDO";
  return saldoDisponible <= 0 ? "AGOTADO" : "DISPONIBLE";
}

/** ¿Se puede revertir (anular) el saldo a favor de una Nota rechazada? Solo si nadie lo ha usado. */
export function puedeRevertirSaldoFavor(saldo: { monto: number; saldoDisponible: number; estado: EstadoSaldoFavor }): boolean {
  return saldo.estado === "DISPONIBLE" && Math.abs(saldo.saldoDisponible - saldo.monto) < TOLERANCIA / 1000;
}

/**
 * Monto a aplicar de un saldo a favor a una cuenta por cobrar: positivo, sin superar el saldo a
 * favor disponible ni el saldo de la cuenta, y con máximo 2 decimales salvo que cubra exactamente
 * uno de los dos saldos (que pueden traer 5 decimales). Devuelve el monto exacto a usar.
 */
export function montoAplicacionSaldoFavor(monto: number, saldoDisponible: number, saldoCuenta: number): number | { error: string } {
  if (!Number.isFinite(monto) || monto <= 0) return { error: "El monto a aplicar debe ser mayor a cero." };
  const usaTodoElSaldoFavor = Math.abs(monto - saldoDisponible) < TOLERANCIA;
  if (!usaTodoElSaldoFavor && monto > saldoDisponible) {
    return { error: `El monto (₡${monto}) supera el saldo a favor disponible (₡${saldoDisponible}).` };
  }
  const tope = Math.min(saldoDisponible, saldoCuenta);
  // Si el monto coincide con uno de los dos saldos se usa el exacto, sin exigir 2 decimales.
  if (usaTodoElSaldoFavor || Math.abs(monto - saldoCuenta) < TOLERANCIA) return tope;
  return normalizarMontoAbono(monto, saldoCuenta);
}

/** Monto a devolver de un saldo a favor: positivo, máximo 2 decimales y sin superar lo disponible. */
export function montoDevolucionSaldoFavor(monto: number, saldoDisponible: number): number | { error: string } {
  if (!Number.isFinite(monto) || monto <= 0) return { error: "El monto a devolver debe ser mayor a cero." };
  const r = normalizarMontoAbono(monto, saldoDisponible);
  if (typeof r === "number") return r;
  if (monto > saldoDisponible) return { error: `La devolución (₡${monto}) no puede superar el saldo a favor disponible (₡${saldoDisponible}).` };
  return { error: "La devolución admite como máximo 2 decimales." };
}

/**
 * Error si la fecha de un abono o devolución no es real, es futura o es anterior a la fecha de la
 * factura (`desde`, opcional); null si es válida. Todas "YYYY-MM-DD".
 */
export function errorFechaMovimiento(fecha: string, hoy: string, desde?: string | null): string | null {
  const error = validarFechaNoFutura(fecha, hoy);
  if (error) return error;
  if (desde && fecha < desde) return `La fecha no puede ser anterior a la fecha de la factura (${desde}).`;
  return null;
}
