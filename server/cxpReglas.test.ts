import { describe, it, expect } from "vitest";
import {
  analizarClaveComprobante, claveEsDelProveedor, normalizarMontoAbono, aplicarNotaCredito,
  validarFechaNoFutura, fechaYmd, esFechaYmdReal, mensajePeriodoCerrado, creditoFiscalNeto, comprasDeduciblesNetas
} from "./cxpReglas";

// 506 + 011226 + cédula 12 + consecutivo 20 (sucursal 001, terminal 00001, tipo 01, número 0000000123) + 1 + 8
const construirClave = (o: { pais?: string; ddmmyy?: string; cedula?: string; tipo?: string } = {}) =>
  `${o.pais ?? "506"}${o.ddmmyy ?? "011226"}${o.cedula ?? "003101123456"}` +
  `${"001"}${"00001"}${o.tipo ?? "01"}${"0000000123"}` + "1" + "12345678";

describe("analizarClaveComprobante", () => {
  it("descompone una clave válida", () => {
    const r = analizarClaveComprobante(construirClave());
    expect(r).toEqual({
      ok: true, fecha: "2026-12-01", cedulaEmisor: "3101123456",
      consecutivo: "00100001010000000123", tipoDocumento: "01"
    });
  });

  it("detecta el tipo de documento (nota de crédito 03)", () => {
    const r = analizarClaveComprobante(construirClave({ tipo: "03" }));
    expect(r.ok && r.tipoDocumento).toBe("03");
  });

  it("rechaza largo incorrecto y caracteres no numéricos", () => {
    expect(analizarClaveComprobante("123").ok).toBe(false);
    expect(analizarClaveComprobante(construirClave() + "1").ok).toBe(false);
    expect(analizarClaveComprobante("5".repeat(49) + "x").ok).toBe(false);
    expect(analizarClaveComprobante(undefined).ok).toBe(false);
    expect(analizarClaveComprobante(null).ok).toBe(false);
  });

  it("rechaza un país distinto de 506", () => {
    const r = analizarClaveComprobante(construirClave({ pais: "507" }));
    expect(r.ok).toBe(false);
  });

  it("rechaza fechas imposibles", () => {
    expect(analizarClaveComprobante(construirClave({ ddmmyy: "311126" })).ok).toBe(false); // 31 de noviembre
    expect(analizarClaveComprobante(construirClave({ ddmmyy: "001226" })).ok).toBe(false);
    expect(analizarClaveComprobante(construirClave({ ddmmyy: "011326" })).ok).toBe(false);
  });

  it("acepta el 29 de febrero solo en año bisiesto", () => {
    expect(analizarClaveComprobante(construirClave({ ddmmyy: "290228" })).ok).toBe(true);
    expect(analizarClaveComprobante(construirClave({ ddmmyy: "290226" })).ok).toBe(false);
  });

  it("tolera espacios alrededor", () => {
    expect(analizarClaveComprobante(`  ${construirClave()} `).ok).toBe(true);
  });
});

describe("claveEsDelProveedor", () => {
  const info = { cedulaEmisor: "3101123456" };
  it("compara sin ceros a la izquierda ni guiones", () => {
    expect(claveEsDelProveedor(info, "3-101-123456")).toBe(true);
    expect(claveEsDelProveedor(info, "03101123456")).toBe(true);
    expect(claveEsDelProveedor({ cedulaEmisor: "0003101123456" }, "3101123456")).toBe(true);
  });
  it("rechaza otra cédula o vacío", () => {
    expect(claveEsDelProveedor(info, "3101123457")).toBe(false);
    expect(claveEsDelProveedor(info, "")).toBe(false);
    expect(claveEsDelProveedor(info, null)).toBe(false);
    expect(claveEsDelProveedor({ cedulaEmisor: "" }, "")).toBe(false);
  });
});

describe("normalizarMontoAbono", () => {
  it("el pago total devuelve el saldo exacto con sus 5 decimales", () => {
    expect(normalizarMontoAbono(1000.5, 1000.50003)).toBe(1000.50003);
    expect(normalizarMontoAbono(1000.5, 1000.5)).toBe(1000.5);
  });
  it("acepta un abono parcial de hasta 2 decimales", () => {
    expect(normalizarMontoAbono(250.25, 1000)).toBe(250.25);
    expect(normalizarMontoAbono(0.01, 1000)).toBe(0.01);
  });
  it("rechaza cero, negativos y no numéricos", () => {
    expect(normalizarMontoAbono(0, 100)).toEqual({ error: expect.any(String) });
    expect(normalizarMontoAbono(-5, 100)).toEqual({ error: expect.any(String) });
    expect(normalizarMontoAbono(NaN, 100)).toEqual({ error: expect.any(String) });
    expect(normalizarMontoAbono(Infinity, 100)).toEqual({ error: expect.any(String) });
  });
  it("rechaza un abono mayor al saldo", () => {
    expect(normalizarMontoAbono(100.01, 100)).toEqual({ error: expect.stringContaining("superar") });
  });
  it("rechaza más de 2 decimales cuando no es el pago total", () => {
    expect(normalizarMontoAbono(10.123, 100)).toEqual({ error: expect.stringContaining("2 decimales") });
  });
  it("un saldo diminuto (menos de medio céntimo) se paga con cualquier monto positivo igual", () => {
    expect(normalizarMontoAbono(0.003, 0.00300)).toBe(0.003);
  });
});

describe("aplicarNotaCredito", () => {
  it("nota menor al saldo: rebaja el saldo", () => {
    expect(aplicarNotaCredito(1000, 300)).toEqual({ montoAplicado: 300, saldoAFavor: 0, nuevoSaldo: 700 });
  });
  it("nota igual al saldo: lo deja en cero", () => {
    expect(aplicarNotaCredito(500, 500)).toEqual({ montoAplicado: 500, saldoAFavor: 0, nuevoSaldo: 0 });
  });
  it("nota mayor al saldo: el exceso queda como saldo a favor", () => {
    expect(aplicarNotaCredito(200, 500)).toEqual({ montoAplicado: 200, saldoAFavor: 300, nuevoSaldo: 0 });
  });
  it("cuenta ya pagada: todo es saldo a favor", () => {
    expect(aplicarNotaCredito(0, 150)).toEqual({ montoAplicado: 0, saldoAFavor: 150, nuevoSaldo: 0 });
  });
  it("redondea a 5 decimales sin ruido de punto flotante", () => {
    const r = aplicarNotaCredito(0.3, 0.1);
    expect(r.nuevoSaldo).toBe(0.2);
    expect(aplicarNotaCredito(1234.56789, 0.00001).nuevoSaldo).toBe(1234.56788);
  });
});

describe("validarFechaNoFutura", () => {
  it("acepta hoy y el pasado", () => {
    expect(validarFechaNoFutura("2026-12-01", "2026-12-01")).toBeNull();
    expect(validarFechaNoFutura("2026-11-30", "2026-12-01")).toBeNull();
  });
  it("rechaza el futuro", () => {
    expect(validarFechaNoFutura("2026-12-02", "2026-12-01")).toContain("futura");
  });
  it("rechaza formato inválido y fechas irreales", () => {
    expect(validarFechaNoFutura("01/12/2026", "2026-12-01")).not.toBeNull();
    expect(validarFechaNoFutura("2026-02-30", "2026-12-01")).not.toBeNull();
    expect(validarFechaNoFutura(undefined, "2026-12-01")).not.toBeNull();
  });
});

describe("fechas", () => {
  it("esFechaYmdReal", () => {
    expect(esFechaYmdReal("2028-02-29")).toBe(true);
    expect(esFechaYmdReal("2027-02-29")).toBe(false);
    expect(esFechaYmdReal(20261201)).toBe(false);
  });
  it("fechaYmd acepta strings y Date locales", () => {
    expect(fechaYmd("2026-12-01")).toBe("2026-12-01");
    expect(fechaYmd("2026-12-01T00:00:00.000Z")).toBe("2026-12-01");
    expect(fechaYmd(new Date(2026, 11, 2))).toBe("2026-12-02");
    expect(fechaYmd(null)).toBe("");
  });
});

describe("mensajePeriodoCerrado", () => {
  it("nombra la declaración y pide rectificar con el contador", () => {
    expect(mensajePeriodoCerrado("D104", "2026-11")).toMatch(/D-104.*2026-11.*contador/);
    expect(mensajePeriodoCerrado("D101", "2026")).toMatch(/D-101.*2026.*contador/);
  });
});

describe("neteo fiscal con notas de crédito", () => {
  it("crédito fiscal = compras − notas", () => {
    expect(creditoFiscalNeto(1300, 260)).toBe(1040);
    expect(creditoFiscalNeto(0.3, 0.1)).toBe(0.2);
  });
  it("compras deducibles restan la base (total − IVA) de cada nota", () => {
    expect(comprasDeduciblesNetas(10000, [{ montoTotal: 1130, ivaAcreditable: 130 }, { montoTotal: 500, ivaAcreditable: 0 }])).toBe(8500);
    expect(comprasDeduciblesNetas(10000, [])).toBe(10000);
  });
  it("una nota de cuenta sin crédito fiscal (IVA 0) resta el total completo", () => {
    expect(comprasDeduciblesNetas(2000, [{ montoTotal: 565, ivaAcreditable: 0 }])).toBe(1435);
  });
});
