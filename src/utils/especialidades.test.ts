import { describe, it, expect } from 'vitest';
import {
  normalizarEspecialidad,
  parsearEspecialidades,
  hayVariasEspecialidades,
  profesionalAtiende,
  servicioDeEspecialidad,
  especialidadDeCita
} from './especialidades';

describe('normalizarEspecialidad', () => {
  it('recorta y devuelve null si está vacío o no es string', () => {
    expect(normalizarEspecialidad('  Nutrición ')).toBe('Nutrición');
    expect(normalizarEspecialidad('   ')).toBeNull();
    expect(normalizarEspecialidad(null)).toBeNull();
    expect(normalizarEspecialidad(undefined)).toBeNull();
    expect(normalizarEspecialidad(5)).toBeNull();
  });
});

describe('parsearEspecialidades', () => {
  it('separa, recorta, quita vacíos y duplicados conservando el orden', () => {
    expect(parsearEspecialidades(' Nutrición, Fisioterapia ,,Nutrición')).toEqual(['Nutrición', 'Fisioterapia']);
  });
  it('null o vacío da lista vacía', () => {
    expect(parsearEspecialidades(null)).toEqual([]);
    expect(parsearEspecialidades(undefined)).toEqual([]);
    expect(parsearEspecialidades('')).toEqual([]);
  });
});

describe('hayVariasEspecialidades', () => {
  it('solo es true con más de una', () => {
    expect(hayVariasEspecialidades(['A', 'B'])).toBe(true);
    expect(hayVariasEspecialidades(['A'])).toBe(false);
    expect(hayVariasEspecialidades([])).toBe(false);
    expect(hayVariasEspecialidades(null)).toBe(false);
    expect(hayVariasEspecialidades(undefined)).toBe(false);
  });
});

describe('profesionalAtiende / servicioDeEspecialidad', () => {
  it.each([
    [null, 'Nutrición', true],
    ['Nutrición', null, true],
    ['', 'Nutrición', true],
    ['Nutrición', 'Nutrición', true],
    ['Nutrición', 'Fisioterapia', false]
  ])('(%s, %s) → %s', (a, b, esperado) => {
    expect(profesionalAtiende(a as any, b as any)).toBe(esperado);
    expect(servicioDeEspecialidad(a as any, b as any)).toBe(esperado);
  });
});

describe('especialidadDeCita', () => {
  it('usa la primera no vacía: elegida, servicio, profesional', () => {
    expect(especialidadDeCita({ elegida: 'A', servicio: 'B', profesional: 'C' })).toBe('A');
    expect(especialidadDeCita({ elegida: ' ', servicio: 'B', profesional: 'C' })).toBe('B');
    expect(especialidadDeCita({ elegida: null, servicio: null, profesional: 'C' })).toBe('C');
    expect(especialidadDeCita({})).toBeNull();
  });
});
