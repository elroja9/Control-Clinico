import { describe, it, expect } from 'vitest';
import { normalizarCodigoActividad, extraerCodigoActividad } from './codigoActividad';

describe('normalizarCodigoActividad', () => {
  it('acepta el formato NNNN.N y el legado de 6 dígitos, sin transformarlos', () => {
    expect(normalizarCodigoActividad('8610.0')).toBe('8610.0');
    expect(normalizarCodigoActividad('861001')).toBe('861001');
    expect(normalizarCodigoActividad(' 8610.0 ')).toBe('8610.0');
  });

  it('rechaza formatos incompletos o inválidos', () => {
    for (const v of ['8610', '86100', '861000.0', '8610.00', '', null, undefined, '8610.0 (Hospitales)']) {
      expect(normalizarCodigoActividad(v)).toBeNull();
    }
  });
});

describe('extraerCodigoActividad', () => {
  it('extrae el código de un texto con descripción', () => {
    expect(extraerCodigoActividad('8610.0 (Actividades de hospitales)')).toBe('8610.0');
    expect(extraerCodigoActividad('869001 Fisioterapia')).toBe('869001');
    expect(extraerCodigoActividad('8610.0')).toBe('8610.0');
  });

  it('devuelve null si no hay un código completo', () => {
    for (const v of ['8610', '86100', '861000.0', '8610.00', '', null, 'Hospitales']) {
      expect(extraerCodigoActividad(v)).toBeNull();
    }
  });
});
