import { describe, it, expect } from 'vitest';
import { buscarPersonas, normalizarTexto } from './buscarPersona';

const personas = [
  { nombreCompleto: 'Zoe Pérez', identificacion: '2-0555-0666' },
  { nombreCompleto: 'Ana Núñez Castro', identificacion: '1-0100-0200' },
  { nombreCompleto: 'Mario Ñandú', identificacion: null },
  { nombreCompleto: 'Beatriz Mora', identificacion: '' }
];
const nombres = (l: { nombreCompleto: string }[]) => l.map(p => p.nombreCompleto);

describe('normalizarTexto', () => {
  it('quita tildes, pasa a minúsculas y colapsa espacios', () => {
    expect(normalizarTexto('  ÁÑa   Núñez ')).toBe('ana nunez');
    expect(normalizarTexto(null)).toBe('');
    expect(normalizarTexto(undefined)).toBe('');
  });
});

describe('buscarPersonas', () => {
  it('sin consulta devuelve todas ordenadas por nombre', () => {
    expect(nombres(buscarPersonas(personas, '  '))).toEqual(['Ana Núñez Castro', 'Beatriz Mora', 'Mario Ñandú', 'Zoe Pérez']);
  });

  it('ignora tildes, ñ y mayúsculas en ambos lados', () => {
    expect(nombres(buscarPersonas(personas, 'NUNEZ'))).toEqual(['Ana Núñez Castro']);
    expect(nombres(buscarPersonas(personas, 'ñandu'))).toEqual(['Mario Ñandú']);
    expect(nombres(buscarPersonas(personas, 'perez'))).toEqual(['Zoe Pérez']);
  });

  it('empareja palabras en otro orden', () => {
    expect(nombres(buscarPersonas(personas, 'castro ana'))).toEqual(['Ana Núñez Castro']);
  });

  it('busca la cédula con y sin guiones', () => {
    expect(nombres(buscarPersonas(personas, '1-0100-0200'))).toEqual(['Ana Núñez Castro']);
    expect(nombres(buscarPersonas(personas, '101000200'))).toEqual(['Ana Núñez Castro']);
    expect(nombres(buscarPersonas(personas, '100200'))).toEqual([]);
    expect(nombres(buscarPersonas(personas, '0100'))).toEqual(['Ana Núñez Castro']);
    expect(nombres(buscarPersonas(personas, '1 0100 0200'))).toEqual(['Ana Núñez Castro']);
    const sinGuiones = [{ nombreCompleto: 'Luis', identificacion: '101000200' }];
    expect(buscarPersonas(sinGuiones, '1-0100-0200')).toHaveLength(1);
    expect(buscarPersonas(sinGuiones, '10100')).toHaveLength(1);
  });

  it('el texto mixto no empareja solo por el dígito', () => {
    expect(buscarPersonas(personas, 'Ana 2')).toEqual([]);
  });

  it('tolera identificación null o vacía', () => {
    expect(nombres(buscarPersonas(personas, '0'))).toEqual(['Ana Núñez Castro', 'Zoe Pérez']);
    expect(nombres(buscarPersonas(personas, 'beatriz'))).toEqual(['Beatriz Mora']);
  });

  it('devuelve vacío sin coincidencias', () => {
    expect(buscarPersonas(personas, 'xyz')).toEqual([]);
  });

  it('no muta la entrada', () => {
    const copia = [...personas];
    buscarPersonas(personas, '');
    expect(personas).toEqual(copia);
    expect(personas[0].nombreCompleto).toBe('Zoe Pérez');
  });
});
