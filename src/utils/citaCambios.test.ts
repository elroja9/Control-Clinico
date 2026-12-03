import { describe, it, expect } from 'vitest';
import { cambioVisibleParaPaciente, CitaVisible } from './citaCambios';

const base: CitaVisible = {
  fechaHora: '2026-12-10T09:00',
  duracionMinutos: 30,
  idUsuarioNutricionista: 2,
  idServicio: 5,
  tipoVisita: 'DOMICILIO',
  direccionDomicilio: 'San José',
  domicilioDetalles: 'Portón negro'
};

describe('cambioVisibleParaPaciente', () => {
  it('sin cambios o solo con notas internas no es visible', () => {
    expect(cambioVisibleParaPaciente(base, { ...base })).toBe(false);
    expect(cambioVisibleParaPaciente(base, { ...base, notas: 'nota interna' } as CitaVisible)).toBe(false);
  });

  it.each([
    ['fechaHora', '2026-12-11T09:00'],
    ['duracionMinutos', 45],
    ['idUsuarioNutricionista', 3],
    ['idServicio', 6],
    ['tipoVisita', 'PRESENCIAL'],
    ['direccionDomicilio', 'Heredia'],
    ['domicilioDetalles', 'Casa azul']
  ])('detecta cambio en %s', (campo, valor) => {
    expect(cambioVisibleParaPaciente(base, { ...base, [campo]: valor })).toBe(true);
  });

  it('trata null, undefined y vacío como iguales', () => {
    const a: CitaVisible = { ...base, idServicio: null, direccionDomicilio: null, domicilioDetalles: '' };
    const b: CitaVisible = { ...base, idServicio: undefined, direccionDomicilio: '', domicilioDetalles: null };
    expect(cambioVisibleParaPaciente(a, b)).toBe(false);
  });

  it('pasar de vacío a un valor sí es cambio', () => {
    expect(cambioVisibleParaPaciente({ ...base, idServicio: null }, base)).toBe(true);
  });
});
