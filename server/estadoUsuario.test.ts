import { describe, it, expect } from 'vitest';
import { decidirCambioEstado, type EntradaCambioEstado } from './estadoUsuario';

const base: EntradaCambioEstado = {
  activoActual: true,
  activoNuevo: false,
  esPropio: false,
  esCompaniaPlataforma: false,
  rol: 'Profesional',
  activosEnEmpresa: 3,
  maxUsuarios: 5,
  otrosAdminsActivos: 1,
};

describe('decidirCambioEstado', () => {
  it('prohíbe cambiarse a uno mismo', () => {
    expect(decidirCambioEstado({ ...base, esPropio: true })).toMatchObject({ resultado: 'propio', error: 'No puede bloquear su propio usuario.' });
  });

  it('no hace nada si ya está en ese estado', () => {
    expect(decidirCambioEstado({ ...base, activoActual: false, activoNuevo: false })).toEqual({ resultado: 'sin-cambio' });
    expect(decidirCambioEstado({ ...base, activoActual: true, activoNuevo: true })).toEqual({ resultado: 'sin-cambio' });
  });

  it('bloquea a un usuario normal', () => {
    expect(decidirCambioEstado(base)).toEqual({ resultado: 'aplicar' });
  });

  it('desbloquea con cupo disponible y rechaza en el límite', () => {
    const desbloquear = { ...base, activoActual: false, activoNuevo: true };
    expect(decidirCambioEstado(desbloquear)).toEqual({ resultado: 'aplicar' });
    expect(decidirCambioEstado({ ...desbloquear, activosEnEmpresa: 4 })).toEqual({ resultado: 'aplicar' });
    expect(decidirCambioEstado({ ...desbloquear, activosEnEmpresa: 5 })).toMatchObject({
      resultado: 'limite',
      error: 'Límite de usuarios alcanzado (máximo 5). Aumente el límite de la empresa para desbloquear.',
    });
  });

  it('el desbloqueo no exige administradores', () => {
    expect(decidirCambioEstado({ ...base, activoActual: false, activoNuevo: true, esCompaniaPlataforma: true, rol: 'Administrador', otrosAdminsActivos: 0 }))
      .toEqual({ resultado: 'aplicar' });
  });

  it('no deja la plataforma sin administradores activos', () => {
    const admin = { ...base, esCompaniaPlataforma: true, rol: 'Administrador' };
    expect(decidirCambioEstado({ ...admin, otrosAdminsActivos: 0 })).toMatchObject({
      resultado: 'ultimo-admin',
      error: 'Debe quedar al menos un administrador activo en la plataforma.',
    });
    expect(decidirCambioEstado({ ...admin, otrosAdminsActivos: 1 })).toEqual({ resultado: 'aplicar' });
  });

  it('la regla del último administrador solo aplica a la plataforma y a administradores', () => {
    expect(decidirCambioEstado({ ...base, rol: 'Administrador', otrosAdminsActivos: 0 })).toEqual({ resultado: 'aplicar' });
    expect(decidirCambioEstado({ ...base, esCompaniaPlataforma: true, rol: 'Profesional', otrosAdminsActivos: 0 })).toEqual({ resultado: 'aplicar' });
  });

  it('ignora el límite al bloquear', () => {
    expect(decidirCambioEstado({ ...base, activosEnEmpresa: 9 })).toEqual({ resultado: 'aplicar' });
  });
});
