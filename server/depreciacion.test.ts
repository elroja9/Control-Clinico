import { describe, it, expect } from 'vitest';
import { depreciacionDelAnio, depreciacionAcumulada, costoBienCapital, calcularBienesCapital, validarClasificacionBienCapital } from './depreciacion';

const base = { costo: 1_200_000, tasaAnual: 10, fechaInicioUso: '2025-07-15' };

describe('depreciacionDelAnio', () => {
  it('es 0 antes del año de inicio de uso', () => {
    expect(depreciacionDelAnio({ ...base, anio: 2024 })).toBe(0);
  });
  it('prorratea por meses en el primer año (julio a diciembre = 6 meses)', () => {
    expect(depreciacionDelAnio({ ...base, anio: 2025 })).toBe(60_000);
  });
  it('depreciación completa en los años siguientes', () => {
    expect(depreciacionDelAnio({ ...base, anio: 2026 })).toBe(120_000);
  });
  it('enero cuenta los 12 meses del primer año', () => {
    expect(depreciacionDelAnio({ ...base, fechaInicioUso: '2025-01-01', anio: 2025 })).toBe(120_000);
  });
  it('nunca supera el valor restante', () => {
    // 50 % anual desde julio 2025: 2025 = 25 %, 2026 = 50 %, 2027 = lo que falta (25 %), 2028 = 0
    expect(depreciacionDelAnio({ ...base, tasaAnual: 50, anio: 2025 })).toBe(300_000);
    expect(depreciacionDelAnio({ ...base, tasaAnual: 50, anio: 2026 })).toBe(600_000);
    expect(depreciacionDelAnio({ ...base, tasaAnual: 50, anio: 2027 })).toBe(300_000);
    expect(depreciacionDelAnio({ ...base, tasaAnual: 50, anio: 2028 })).toBe(0);
    expect(depreciacionAcumulada({ ...base, tasaAnual: 50, anio: 2030 })).toBe(1_200_000);
  });
  it('datos inválidos dan 0', () => {
    expect(depreciacionDelAnio({ ...base, costo: 0, anio: 2026 })).toBe(0);
    expect(depreciacionDelAnio({ ...base, tasaAnual: 0, anio: 2026 })).toBe(0);
    expect(depreciacionDelAnio({ ...base, fechaInicioUso: 'xx', anio: 2026 })).toBe(0);
  });
});

describe('costoBienCapital', () => {
  it('resta el IVA acreditado y la base de las notas de crédito', () => {
    expect(costoBienCapital({ montoTotal: 1_130_000, ivaAcreditable: 130_000 })).toBe(1_000_000);
    expect(costoBienCapital({ montoTotal: 1_130_000, ivaAcreditable: 130_000, notasCredito: [{ montoTotal: 113_000, ivaAcreditable: 13_000 }] })).toBe(900_000);
  });
  it('no es negativo', () => {
    expect(costoBienCapital({ montoTotal: 100, ivaAcreditable: 0, notasCredito: [{ montoTotal: 500, ivaAcreditable: 0 }] })).toBe(0);
  });
});

describe('validarClasificacionBienCapital', () => {
  const categorias = [{ id: 1, activo: true }, { id: 2, activo: false }];
  it('sin la marca limpia categoría y fecha', () => {
    expect(validarClasificacionBienCapital({ esBienCapital: false, idCategoriaActivo: 1 }, '2025-03-01', categorias))
      .toEqual({ ok: true, esBienCapital: false, idCategoriaActivo: null, fechaInicioUso: null });
  });
  it('usa la fecha de la factura por omisión', () => {
    expect(validarClasificacionBienCapital({ esBienCapital: true, idCategoriaActivo: 1 }, '2025-03-01', categorias))
      .toEqual({ ok: true, esBienCapital: true, idCategoriaActivo: 1, fechaInicioUso: '2025-03-01' });
  });
  it('rechaza categorías inexistentes o inactivas y fechas falsas', () => {
    expect(validarClasificacionBienCapital({ esBienCapital: true, idCategoriaActivo: 9 }, '2025-03-01', categorias).ok).toBe(false);
    expect(validarClasificacionBienCapital({ esBienCapital: true, idCategoriaActivo: 2 }, '2025-03-01', categorias).ok).toBe(false);
    expect(validarClasificacionBienCapital({ esBienCapital: true, idCategoriaActivo: 1 }, '2025-03-01', categorias).ok).toBe(true);
    expect(validarClasificacionBienCapital({ esBienCapital: true, idCategoriaActivo: 1, fechaInicioUso: '2025-02-30' }, '2025-03-01', categorias).ok).toBe(false);
  });
});

describe('calcularBienesCapital', () => {
  const cuenta = { idCuentaPagar: 1, proveedor: 'Equipos SA', numeroFactura: 'F-1', fechaRegistro: '2025-07-10', fechaInicioUso: null, categoria: 'Equipo médico', tasaAnual: 10, montoTotal: 1_356_000, ivaAcreditable: 156_000 };
  it('usa la fecha de la factura si no hay fecha de inicio de uso', () => {
    const [b] = calcularBienesCapital([cuenta], 2025);
    expect(b).toMatchObject({ costo: 1_200_000, depreciacionAnio: 60_000, depreciacionAcumulada: 60_000, fechaInicioUso: '2025-07-10' });
  });
  it('omite los bienes que empiezan a usarse después del año', () => {
    expect(calcularBienesCapital([cuenta], 2024)).toEqual([]);
  });
});
