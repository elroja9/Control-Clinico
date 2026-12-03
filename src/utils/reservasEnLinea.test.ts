import { describe, it, expect } from 'vitest';
import {
  RESERVAS_EN_LINEA,
  esReservasEnLinea,
  normalizarReservasEnLinea,
  aceptaReservaEnLinea,
  tiposVisitaEnLinea
} from './reservasEnLinea';

describe('reservasEnLinea', () => {
  it('esReservasEnLinea valida solo los valores conocidos', () => {
    for (const v of RESERVAS_EN_LINEA) expect(esReservasEnLinea(v)).toBe(true);
    expect(esReservasEnLinea('todas')).toBe(false);
    expect(esReservasEnLinea(null)).toBe(false);
    expect(esReservasEnLinea(undefined)).toBe(false);
    expect(esReservasEnLinea(1)).toBe(false);
  });

  it('normaliza ausente o desconocido a TODAS', () => {
    expect(normalizarReservasEnLinea(undefined)).toBe('TODAS');
    expect(normalizarReservasEnLinea(null)).toBe('TODAS');
    expect(normalizarReservasEnLinea('X')).toBe('TODAS');
    expect(normalizarReservasEnLinea('NINGUNA')).toBe('NINGUNA');
    expect(normalizarReservasEnLinea('SOLO_DOMICILIO')).toBe('SOLO_DOMICILIO');
  });

  it('aceptaReservaEnLinea según el tipo de visita', () => {
    expect(aceptaReservaEnLinea('TODAS', 'CONSULTORIO')).toBe(true);
    expect(aceptaReservaEnLinea('TODAS', 'DOMICILIO')).toBe(true);
    expect(aceptaReservaEnLinea('SOLO_CONSULTORIO', 'CONSULTORIO')).toBe(true);
    expect(aceptaReservaEnLinea('SOLO_CONSULTORIO', 'DOMICILIO')).toBe(false);
    expect(aceptaReservaEnLinea('SOLO_DOMICILIO', 'CONSULTORIO')).toBe(false);
    expect(aceptaReservaEnLinea('SOLO_DOMICILIO', 'DOMICILIO')).toBe(true);
    expect(aceptaReservaEnLinea('NINGUNA', 'CONSULTORIO')).toBe(false);
    expect(aceptaReservaEnLinea('NINGUNA', 'DOMICILIO')).toBe(false);
    expect(aceptaReservaEnLinea(undefined, 'DOMICILIO')).toBe(true);
  });

  it('tiposVisitaEnLinea devuelve los tipos en orden', () => {
    expect(tiposVisitaEnLinea('TODAS')).toEqual(['CONSULTORIO', 'DOMICILIO']);
    expect(tiposVisitaEnLinea('SOLO_CONSULTORIO')).toEqual(['CONSULTORIO']);
    expect(tiposVisitaEnLinea('SOLO_DOMICILIO')).toEqual(['DOMICILIO']);
    expect(tiposVisitaEnLinea('NINGUNA')).toEqual([]);
    expect(tiposVisitaEnLinea(null)).toEqual(['CONSULTORIO', 'DOMICILIO']);
  });
});
