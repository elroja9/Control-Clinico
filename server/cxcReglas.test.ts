import { describe, expect, it } from "vitest";
import {
  aplicarCreditoACuenta,
  errorFechaMovimiento,
  estadoSaldoFavor,
  montoAplicacionSaldoFavor,
  montoDevolucionSaldoFavor,
  puedeRevertirSaldoFavor,
  saldoFavorPorAnulacion
} from "./cxcReglas";

describe("saldoFavorPorAnulacion", () => {
  it("suma los abonos", () => {
    expect(saldoFavorPorAnulacion([{ monto: 100.5 }, { monto: 49.5 }])).toBe(150);
  });
  it("sin abonos es 0", () => {
    expect(saldoFavorPorAnulacion([])).toBe(0);
  });
});

describe("aplicarCreditoACuenta", () => {
  it("nota menor al saldo: baja total y saldo igual", () => {
    expect(aplicarCreditoACuenta({ montoTotal: 100, saldoPendiente: 100, estado: "PENDIENTE" }, 30))
      .toEqual({ montoTotal: 70, saldoPendiente: 70, estado: "PENDIENTE", saldoAFavor: 0 });
  });
  it("nota mayor al saldo con abonos: el total no baja de lo cobrado y el exceso es saldo a favor", () => {
    // total 100, cobrado 60, saldo 40, nota 70 -> aplica 40, sobran 30; total = 60 (lo cobrado)
    expect(aplicarCreditoACuenta({ montoTotal: 100, saldoPendiente: 40, estado: "PENDIENTE" }, 70))
      .toEqual({ montoTotal: 60, saldoPendiente: 0, estado: "PAGADA", saldoAFavor: 30 });
  });
  it("cuenta PAGADA: todo lo acreditado es saldo a favor y la cuenta no cambia", () => {
    expect(aplicarCreditoACuenta({ montoTotal: 100, saldoPendiente: 0, estado: "PAGADA" }, 25))
      .toEqual({ montoTotal: 100, saldoPendiente: 0, estado: "PAGADA", saldoAFavor: 25 });
  });
  it("cuenta ANULADA no cambia", () => {
    expect(aplicarCreditoACuenta({ montoTotal: 100, saldoPendiente: 0, estado: "ANULADA" }, 25).saldoAFavor).toBe(0);
  });
});

describe("estadoSaldoFavor / puedeRevertirSaldoFavor", () => {
  it("agotado en cero", () => {
    expect(estadoSaldoFavor(0)).toBe("AGOTADO");
    expect(estadoSaldoFavor(10)).toBe("DISPONIBLE");
    expect(estadoSaldoFavor(0, "REVERTIDO")).toBe("REVERTIDO");
  });
  it("solo se revierte si nadie lo usó", () => {
    expect(puedeRevertirSaldoFavor({ monto: 50, saldoDisponible: 50, estado: "DISPONIBLE" })).toBe(true);
    expect(puedeRevertirSaldoFavor({ monto: 50, saldoDisponible: 20, estado: "DISPONIBLE" })).toBe(false);
    expect(puedeRevertirSaldoFavor({ monto: 50, saldoDisponible: 0, estado: "AGOTADO" })).toBe(false);
  });
});

describe("montoAplicacionSaldoFavor", () => {
  it("aplica un monto parcial de 2 decimales", () => {
    expect(montoAplicacionSaldoFavor(10.25, 50, 80)).toBe(10.25);
  });
  it("rechaza más que el saldo a favor", () => {
    expect(montoAplicacionSaldoFavor(60, 50, 80)).toEqual({ error: expect.stringContaining("saldo a favor disponible") });
  });
  it("rechaza más que el saldo de la cuenta", () => {
    expect(montoAplicacionSaldoFavor(60, 100, 50)).toEqual({ error: expect.stringContaining("saldo pendiente") });
  });
  it("permite usar el saldo exacto con 5 decimales", () => {
    expect(montoAplicacionSaldoFavor(33.33, 33.33333, 100)).toBe(33.33333);
    expect(montoAplicacionSaldoFavor(66.67, 100, 66.66667)).toBe(66.66667);
  });
  it("rechaza 3 decimales y montos no positivos", () => {
    expect(montoAplicacionSaldoFavor(10.123, 50, 80)).toHaveProperty("error");
    expect(montoAplicacionSaldoFavor(0, 50, 80)).toHaveProperty("error");
    expect(montoAplicacionSaldoFavor(NaN, 50, 80)).toHaveProperty("error");
  });
});

describe("montoDevolucionSaldoFavor", () => {
  it("devuelve parcial y total", () => {
    expect(montoDevolucionSaldoFavor(10, 50)).toBe(10);
    expect(montoDevolucionSaldoFavor(50, 50)).toBe(50);
  });
  it("rechaza exceso y 3 decimales", () => {
    expect(montoDevolucionSaldoFavor(60, 50)).toEqual({ error: expect.stringContaining("no puede superar") });
    expect(montoDevolucionSaldoFavor(10.123, 50)).toEqual({ error: expect.stringContaining("2 decimales") });
    expect(montoDevolucionSaldoFavor(-1, 50)).toHaveProperty("error");
  });
});

describe("errorFechaMovimiento", () => {
  it("acepta una fecha válida entre la factura y hoy", () => {
    expect(errorFechaMovimiento("2026-12-01", "2026-12-01", "2026-11-20")).toBeNull();
  });
  it("rechaza futura, inválida y anterior a la factura", () => {
    expect(errorFechaMovimiento("2026-12-02", "2026-12-01")).toContain("futura");
    expect(errorFechaMovimiento("2026-02-30", "2026-12-01")).not.toBeNull();
    expect(errorFechaMovimiento("2026-11-10", "2026-12-01", "2026-11-20")).toContain("anterior");
  });
});
