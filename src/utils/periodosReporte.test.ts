import { describe, it, expect } from 'vitest';
import { rangoDePeriodo, armarConsulta, nombreArchivoDeCabecera } from './periodosReporte';

describe('rangoDePeriodo', () => {
  it('mes anterior a mitad de año', () => {
    expect(rangoDePeriodo('MES_ANTERIOR', '2026-12-12')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
  });

  it('mes anterior en enero cae en diciembre del año anterior', () => {
    expect(rangoDePeriodo('MES_ANTERIOR', '2026-01-15')).toEqual({ desde: '2025-12-01', hasta: '2025-12-31' });
  });

  it('mes anterior respeta febrero bisiesto y no bisiesto', () => {
    expect(rangoDePeriodo('MES_ANTERIOR', '2024-03-10').hasta).toBe('2024-02-29');
    expect(rangoDePeriodo('MES_ANTERIOR', '2026-03-10').hasta).toBe('2026-02-28');
  });

  it('mes actual completo', () => {
    expect(rangoDePeriodo('MES_ACTUAL', '2026-12-12')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('trimestre anterior', () => {
    expect(rangoDePeriodo('TRIMESTRE_ANTERIOR', '2026-12-12')).toEqual({ desde: '2026-07-01', hasta: '2026-09-30' });
    expect(rangoDePeriodo('TRIMESTRE_ANTERIOR', '2026-05-02')).toEqual({ desde: '2026-01-01', hasta: '2026-03-31' });
  });

  it('trimestre anterior en el primer trimestre cae en el año anterior', () => {
    expect(rangoDePeriodo('TRIMESTRE_ANTERIOR', '2026-02-02')).toEqual({ desde: '2025-10-01', hasta: '2025-12-31' });
  });

  it('año en curso', () => {
    expect(rangoDePeriodo('ANIO_EN_CURSO', '2026-12-12')).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' });
  });
});

describe('armarConsulta', () => {
  it('omite vacíos, indefinidos y espacios', () => {
    expect(armarConsulta({ desde: '2026-11-01', hasta: '2026-11-30', tarifa: '', proveedor: '  ', cliente: undefined, actividad: null })).toBe('desde=2026-11-01&hasta=2026-11-30');
  });

  it('codifica los valores y recorta los espacios', () => {
    expect(armarConsulta({ proveedor: ' Café & Co ' })).toBe('proveedor=Caf%C3%A9+%26+Co');
  });
});

describe('nombreArchivoDeCabecera', () => {
  it('lee filename entre comillas', () => {
    expect(nombreArchivoDeCabecera('attachment; filename="iva-compras.xlsx"', 'x.xlsx')).toBe('iva-compras.xlsx');
  });

  it('prefiere filename* codificado', () => {
    expect(nombreArchivoDeCabecera("attachment; filename=\"a.xlsx\"; filename*=UTF-8''iva%20ventas.xlsx", 'x.xlsx')).toBe('iva ventas.xlsx');
  });

  it('usa el nombre por defecto si no hay cabecera o nombre', () => {
    expect(nombreArchivoDeCabecera(null, 'x.xlsx')).toBe('x.xlsx');
    expect(nombreArchivoDeCabecera('attachment', 'x.xlsx')).toBe('x.xlsx');
  });
});
