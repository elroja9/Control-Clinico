import { describe, expect, it } from "vitest";
import {
  calcularVencimiento,
  errorDeCanje,
  esTokenPublicoValido,
  estaVencida,
  planificarAjuste,
  planificarDeshacerCanje,
  planificarReverso,
  planificarSumarSellos,
  planificarVencimiento,
  primerNombre,
  sellosDeFactura,
  sumarMeses,
  validarPrograma,
  type TarjetaFidelidad
} from "./fidelidad";

const AHORA = new Date("2026-12-11T15:00:00.000Z");
const INICIO = new Date("2026-06-01T00:00:00.000Z");

function tarjeta(extra: Partial<TarjetaFidelidad> & { id: number }): TarjetaFidelidad {
  return {
    idPrograma: 1, idPaciente: 7, sellos: 0, estado: "ACTIVA",
    iniciadaEn: INICIO, completadaEn: null, canjeadaEn: null, venceEn: null,
    ...extra
  };
}

const programa = { sellosRequeridos: 10, vigenciaMeses: null as number | null };

describe("sellosDeFactura", () => {
  it("suma las cantidades de las líneas que cuentan para el programa", () => {
    const lineas = [
      { idServicio: 1, cantidad: 2 },
      { idServicio: 2, cantidad: 1 },
      { idServicio: 3, cantidad: 5 },
      { idServicio: null, cantidad: 4 }
    ];
    expect(sellosDeFactura(lineas, [1, 2])).toBe(3);
  });
  it("acepta cantidades decimales en texto y redondea hacia abajo el total", () => {
    expect(sellosDeFactura([{ idServicio: 1, cantidad: "2.00" }, { idServicio: 1, cantidad: "0.50" }], [1])).toBe(2);
  });
  it("ignora cantidades inválidas o negativas", () => {
    expect(sellosDeFactura([{ idServicio: 1, cantidad: -3 }, { idServicio: 1, cantidad: Number.NaN }], [1])).toBe(0);
  });
  it("sin servicios del programa no hay sellos", () => {
    expect(sellosDeFactura([{ idServicio: 1, cantidad: 3 }], [])).toBe(0);
  });
});

describe("vencimiento", () => {
  it("suma meses calendario sin pasarse al mes siguiente", () => {
    expect(sumarMeses(new Date("2026-01-31T00:00:00.000Z"), 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(sumarMeses(new Date("2026-11-15T00:00:00.000Z"), 3).toISOString().slice(0, 10)).toBe("2027-02-15");
  });
  it("sin vigencia no vence", () => {
    expect(calcularVencimiento(INICIO, null)).toBeNull();
    expect(calcularVencimiento(INICIO, 6)!.toISOString().slice(0, 10)).toBe("2026-12-01");
  });
  it("solo una tarjeta ACTIVA vence", () => {
    const pasado = new Date("2026-12-01T00:00:00.000Z");
    expect(estaVencida(tarjeta({ id: 1, venceEn: pasado }), AHORA)).toBe(true);
    expect(estaVencida(tarjeta({ id: 1, venceEn: pasado, estado: "COMPLETA" }), AHORA)).toBe(false);
    expect(estaVencida(tarjeta({ id: 1, venceEn: null }), AHORA)).toBe(false);
    expect(estaVencida(tarjeta({ id: 1, venceEn: new Date("2027-01-01T00:00:00.000Z") }), AHORA)).toBe(false);
  });
  it("planifica el vencimiento con el asiento que descuenta los sellos", () => {
    const plan = planificarVencimiento(tarjeta({ id: 5, sellos: 4, venceEn: new Date("2026-12-01T00:00:00.000Z") }), AHORA)!;
    expect(plan.tarjeta.estado).toBe("VENCIDA");
    expect(plan.movimiento).toMatchObject({ idTarjeta: 5, tipo: "VENCIMIENTO", cantidad: -4 });
    expect(planificarVencimiento(tarjeta({ id: 5, sellos: 4 }), AHORA)).toBeNull();
  });
});

describe("planificarSumarSellos", () => {
  it("sin tarjeta crea una nueva ACTIVA con los sellos", () => {
    const plan = planificarSumarSellos(programa, null, 3, AHORA);
    expect(plan.actualizada).toBeNull();
    expect(plan.nuevas).toHaveLength(1);
    expect(plan.nuevas[0]).toMatchObject({ sellos: 3, estado: "ACTIVA", venceEn: null });
    expect(plan.asignaciones).toEqual([{ idTarjeta: null, indiceNueva: 0, sellos: 3 }]);
  });
  it("suma en la tarjeta ACTIVA sin completarla", () => {
    const plan = planificarSumarSellos(programa, tarjeta({ id: 1, sellos: 4 }), 2, AHORA);
    expect(plan.actualizada).toMatchObject({ sellos: 6, estado: "ACTIVA" });
    expect(plan.nuevas).toHaveLength(0);
  });
  it("desborda: completa la tarjeta y los sobrantes inician una nueva", () => {
    const plan = planificarSumarSellos(programa, tarjeta({ id: 1, sellos: 8 }), 5, AHORA);
    expect(plan.actualizada).toMatchObject({ sellos: 10, estado: "COMPLETA", completadaEn: AHORA });
    expect(plan.nuevas).toEqual([{ sellos: 3, estado: "ACTIVA", iniciadaEn: AHORA, completadaEn: null, venceEn: null }]);
    expect(plan.asignaciones).toEqual([
      { idTarjeta: 1, indiceNueva: null, sellos: 2 },
      { idTarjeta: null, indiceNueva: 0, sellos: 3 }
    ]);
  });
  it("sin tarjeta ACTIVA (la COMPLETA espera canje) empieza otra y puede completar varias", () => {
    const plan = planificarSumarSellos(programa, null, 12, AHORA);
    expect(plan.nuevas.map(n => [n.sellos, n.estado])).toEqual([[10, "COMPLETA"], [2, "ACTIVA"]]);
  });
  it("la tarjeta nueva toma el vencimiento del programa", () => {
    const plan = planificarSumarSellos({ ...programa, vigenciaMeses: 6 }, null, 1, AHORA);
    expect(plan.nuevas[0].venceEn!.toISOString().slice(0, 10)).toBe("2027-06-11");
  });
  it("cantidad cero o inválida no hace nada", () => {
    expect(planificarSumarSellos(programa, null, 0, AHORA)).toEqual({ actualizada: null, nuevas: [], asignaciones: [] });
    expect(planificarSumarSellos(programa, null, Number.NaN, AHORA).nuevas).toHaveLength(0);
  });
});

describe("planificarReverso", () => {
  const base = { programa, ahora: AHORA, motivo: "Factura anulada." };

  it("descuenta en la tarjeta ACTIVA", () => {
    const plan = planificarReverso({ ...base, sellos: [{ idTarjeta: 1, cantidad: 2 }], tarjetas: [tarjeta({ id: 1, sellos: 5 })] });
    expect(plan.tarjetas).toHaveLength(1);
    expect(plan.tarjetas[0]).toMatchObject({ id: 1, sellos: 3, estado: "ACTIVA" });
    expect(plan.movimientos).toEqual([{ idTarjeta: 1, indiceNueva: null, tipo: "REVERSO", cantidad: -2, motivo: "Factura anulada." }]);
  });

  it("una tarjeta COMPLETA vuelve a ACTIVA", () => {
    const plan = planificarReverso({
      ...base, sellos: [{ idTarjeta: 1, cantidad: 1 }],
      tarjetas: [tarjeta({ id: 1, sellos: 10, estado: "COMPLETA", completadaEn: AHORA })]
    });
    expect(plan.tarjetas[0]).toMatchObject({ sellos: 9, estado: "ACTIVA", completadaEn: null });
  });

  it("si la tarjeta ya fue CANJEADA descuenta de la ACTIVA vigente y lo anota", () => {
    const plan = planificarReverso({
      ...base, sellos: [{ idTarjeta: 1, cantidad: 1 }],
      tarjetas: [tarjeta({ id: 1, sellos: 10, estado: "CANJEADA" }), tarjeta({ id: 2, sellos: 4 })]
    });
    expect(plan.tarjetas).toHaveLength(1);
    expect(plan.tarjetas[0]).toMatchObject({ id: 2, sellos: 3 });
    expect(plan.movimientos).toHaveLength(1);
    expect(plan.movimientos[0]).toMatchObject({ idTarjeta: 2, tipo: "REVERSO", cantidad: -1 });
    expect(plan.movimientos[0].motivo).toContain("tarjeta 1");
  });

  it("no baja de 0 y anota el faltante en la tarjeta original", () => {
    const plan = planificarReverso({
      ...base, sellos: [{ idTarjeta: 1, cantidad: 2 }],
      tarjetas: [tarjeta({ id: 1, sellos: 10, estado: "CANJEADA" }), tarjeta({ id: 2, sellos: 0 })]
    });
    expect(plan.tarjetas).toHaveLength(0);
    expect(plan.movimientos).toHaveLength(1);
    expect(plan.movimientos[0]).toMatchObject({ idTarjeta: 1, tipo: "REVERSO", cantidad: 0 });
    expect(plan.movimientos[0].motivo).toContain("Faltante: 2");
  });

  it("canjeada y sin tarjeta vigente: el reverso queda registrado con cantidad 0", () => {
    const plan = planificarReverso({
      ...base, sellos: [{ idTarjeta: 1, cantidad: 1 }], tarjetas: [tarjeta({ id: 1, sellos: 10, estado: "CANJEADA" })]
    });
    expect(plan.movimientos).toEqual([expect.objectContaining({ idTarjeta: 1, tipo: "REVERSO", cantidad: 0 })]);
  });

  it("factura con desborde: revierte ambas tarjetas y anula la nueva si queda vacía", () => {
    const plan = planificarReverso({
      ...base,
      sellos: [{ idTarjeta: 1, cantidad: 1 }, { idTarjeta: 2, cantidad: 4 }],
      tarjetas: [tarjeta({ id: 1, sellos: 10, estado: "COMPLETA", completadaEn: AHORA }), tarjeta({ id: 2, sellos: 4 })]
    });
    const porId = new Map(plan.tarjetas.map(t => [t.id, t]));
    expect(porId.get(1)).toMatchObject({ sellos: 9, estado: "ACTIVA" });
    expect(porId.get(2)).toMatchObject({ sellos: 0, estado: "ANULADA" });
    expect(plan.movimientos.map(m => [m.idTarjeta, m.tipo, m.cantidad])).toEqual([[2, "REVERSO", -4], [1, "REVERSO", -1]]);
  });

  it("reacomoda: la tarjeta vieja incompleta se llena con sellos de la nueva", () => {
    const plan = planificarReverso({
      ...base,
      sellos: [{ idTarjeta: 1, cantidad: 1 }, { idTarjeta: 2, cantidad: 4 }],
      tarjetas: [tarjeta({ id: 1, sellos: 10, estado: "COMPLETA", completadaEn: INICIO }), tarjeta({ id: 2, sellos: 7 })]
    });
    const porId = new Map(plan.tarjetas.map(t => [t.id, t]));
    expect(porId.get(1)).toMatchObject({ sellos: 10, estado: "COMPLETA" });
    expect(porId.get(2)).toMatchObject({ sellos: 2, estado: "ACTIVA" });
    const ajustes = plan.movimientos.filter(m => m.tipo === "AJUSTE");
    expect(ajustes.map(m => [m.idTarjeta, m.cantidad])).toEqual([[1, 1], [2, -1]]);
  });

  it("no modifica los objetos recibidos", () => {
    const entrada = tarjeta({ id: 1, sellos: 5 });
    planificarReverso({ ...base, sellos: [{ idTarjeta: 1, cantidad: 2 }], tarjetas: [entrada] });
    expect(entrada.sellos).toBe(5);
  });
});

describe("planificarAjuste", () => {
  it("suma y completa la tarjeta al llegar al tope", () => {
    const r = planificarAjuste(programa, tarjeta({ id: 1, sellos: 8 }), 2, AHORA);
    expect(r).toMatchObject({ ok: true, tarjeta: { sellos: 10, estado: "COMPLETA", completadaEn: AHORA } });
  });
  it("restar a una COMPLETA la vuelve ACTIVA", () => {
    const r = planificarAjuste(programa, tarjeta({ id: 1, sellos: 10, estado: "COMPLETA", completadaEn: INICIO }), -1, AHORA);
    expect(r).toMatchObject({ ok: true, tarjeta: { sellos: 9, estado: "ACTIVA", completadaEn: null } });
  });
  it("rechaza pasarse del tope, bajar de 0, cero y tarjetas cerradas", () => {
    expect(planificarAjuste(programa, tarjeta({ id: 1, sellos: 9 }), 2, AHORA)).toMatchObject({ ok: false });
    expect(planificarAjuste(programa, tarjeta({ id: 1, sellos: 1 }), -2, AHORA)).toMatchObject({ ok: false });
    expect(planificarAjuste(programa, tarjeta({ id: 1, sellos: 1 }), 0, AHORA)).toMatchObject({ ok: false });
    expect(planificarAjuste(programa, tarjeta({ id: 1, sellos: 1, estado: "CANJEADA" }), 1, AHORA)).toMatchObject({ ok: false });
  });
});

describe("errorDeCanje", () => {
  const completa = { estado: "COMPLETA" as const, idPaciente: 7 };
  const prog = { idServicioPremio: 9 };
  const cita = { idCompania: 1, idPaciente: 7, idServicio: 9, estadoCita: "PROGRAMADA", idTarjetaFidelidadCanje: null };
  const base = { tarjeta: completa, programa: prog, cita, idCompania: 1, tieneFacturaVigente: false };

  it("acepta una cita válida", () => {
    expect(errorDeCanje(base)).toBeNull();
    expect(errorDeCanje({ ...base, cita: { ...cita, estadoCita: "COMPLETADA" } })).toBeNull();
  });
  it("rechaza lo que no corresponde", () => {
    expect(errorDeCanje({ ...base, tarjeta: { ...completa, estado: "ACTIVA" } })).toMatch(/completa/);
    expect(errorDeCanje({ ...base, cita: { ...cita, idCompania: 2 } })).toMatch(/no encontrada/);
    expect(errorDeCanje({ ...base, cita: { ...cita, idPaciente: 8 } })).toMatch(/mismo paciente/);
    expect(errorDeCanje({ ...base, cita: { ...cita, estadoCita: "CANCELADA" } })).toMatch(/programada/);
    expect(errorDeCanje({ ...base, cita: { ...cita, idServicio: 3 } })).toMatch(/premio/);
    expect(errorDeCanje({ ...base, cita: { ...cita, idTarjetaFidelidadCanje: 4 } })).toMatch(/ya está marcada/);
    expect(errorDeCanje({ ...base, tieneFacturaVigente: true })).toMatch(/comprobante/);
  });
});

describe("planificarDeshacerCanje", () => {
  it("una tarjeta CANJEADA vuelve a COMPLETA y recupera sus sellos con un AJUSTE", () => {
    const plan = planificarDeshacerCanje(tarjeta({ id: 3, sellos: 10, estado: "CANJEADA", completadaEn: INICIO, canjeadaEn: AHORA }))!;
    expect(plan.tarjeta).toMatchObject({ estado: "COMPLETA", canjeadaEn: null, sellos: 10 });
    expect(plan.movimiento).toMatchObject({ idTarjeta: 3, tipo: "AJUSTE", cantidad: 10 });
  });
  it("otras tarjetas no se tocan (idempotente)", () => {
    expect(planificarDeshacerCanje(tarjeta({ id: 3, sellos: 10, estado: "COMPLETA" }))).toBeNull();
    expect(planificarDeshacerCanje(tarjeta({ id: 3, estado: "ACTIVA" }))).toBeNull();
  });
});

describe("validarPrograma", () => {
  const valido = {
    nombre: " Tarjeta fisioterapia ", descripcion: "", sellosRequeridos: "10", idServicioPremio: 4,
    vigenciaMeses: "", colorFondo: "#0D9488", colorTexto: "#ffffff", idsServicios: [4, "5", 4]
  };
  it("normaliza una entrada válida", () => {
    const r = validarPrograma(valido);
    expect(r).toEqual({
      ok: true,
      valor: {
        nombre: "Tarjeta fisioterapia", descripcion: null, sellosRequeridos: 10, idServicioPremio: 4, vigenciaMeses: null,
        colorFondo: "#0d9488", colorTexto: "#ffffff", activo: true, idsServicios: [4, 5]
      }
    });
  });
  it("exige 2 sellos o más, servicio de premio y servicios", () => {
    const r = validarPrograma({ ...valido, sellosRequeridos: 1, idServicioPremio: null, idsServicios: [] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toHaveLength(3);
  });
  it("valida colores y vigencia", () => {
    const r = validarPrograma({ ...valido, colorFondo: "rojo", vigenciaMeses: 0 });
    expect(r.ok).toBe(false);
    expect(validarPrograma({ ...valido, vigenciaMeses: 6 })).toMatchObject({ ok: true, valor: { vigenciaMeses: 6 } });
  });
  it("rechaza cuerpos que no son objetos", () => {
    expect(validarPrograma(null).ok).toBe(false);
    expect(validarPrograma("x").ok).toBe(false);
  });
});

describe("utilidades", () => {
  it("primer nombre", () => {
    expect(primerNombre("  María José Pérez ")).toBe("María");
    expect(primerNombre(null)).toBe("");
  });
  it("token público: 64 hex en minúsculas", () => {
    expect(esTokenPublicoValido("a".repeat(64))).toBe(true);
    expect(esTokenPublicoValido("A".repeat(64))).toBe(false);
    expect(esTokenPublicoValido("a".repeat(63))).toBe(false);
    expect(esTokenPublicoValido(undefined)).toBe(false);
  });
});
