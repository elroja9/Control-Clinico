import { describe, it, expect } from 'vitest';
import { errorIdentificacion, normalizarIdentificacion, identificacionParaGuardar } from './identificacion';

describe('normalizarIdentificacion', () => {
  it('quita guiones y espacios y pasa a mayúsculas', () => {
    expect(normalizarIdentificacion(' 1-0234 0567 ')).toBe('102340567');
    expect(normalizarIdentificacion('ab-12 cd')).toBe('AB12CD');
  });
  it('solo guiones o espacios queda vacío', () => {
    expect(normalizarIdentificacion('-')).toBe('');
    expect(normalizarIdentificacion(' - ')).toBe('');
  });
  it('tolera null y undefined', () => {
    expect(normalizarIdentificacion(null)).toBe('');
    expect(normalizarIdentificacion(undefined)).toBe('');
  });
});

describe('identificacionParaGuardar', () => {
  it('con tipo 01-04 y formato válido guarda solo dígitos', () => {
    expect(identificacionParaGuardar('01', '1-0234-0567')).toBe('102340567');
  });
  it('con formato inválido, tipo EXT u otro la conserva tal cual (recortada)', () => {
    expect(identificacionParaGuardar('01', ' 12-34 ')).toBe('12-34');
    expect(identificacionParaGuardar('EXT', 'ab123')).toBe('ab123');
    expect(identificacionParaGuardar(undefined, '')).toBe('');
  });
});

describe('errorIdentificacion', () => {
  it('acepta cada tipo con su largo, con o sin guiones', () => {
    expect(errorIdentificacion('01', '1-0100-0200')).toBeNull();
    expect(errorIdentificacion('02', '3-101-000111')).toBeNull();
    expect(errorIdentificacion('03', '155812345678')).toBeNull();
    expect(errorIdentificacion('04', '3001123456')).toBeNull();
  });

  it('rechaza largos que no calzan, letras y tipos desconocidos', () => {
    expect(errorIdentificacion('02', '1-0100-0200')).toMatch(/10 dígitos; esta tiene 9/);
    expect(errorIdentificacion('01', '1-0100-02AB')).toMatch(/solo lleva números/);
    expect(errorIdentificacion('09', '123')).toMatch(/Tipo de identificación/);
  });
});
