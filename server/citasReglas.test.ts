import { describe, it, expect } from 'vitest';
import { slotLibre, haySolapeConCitas, validarTransicionEstado, fechaHoraEsPasada, esFechaHoraValida, validarDatosDomicilio, validarEspecialidadCita } from './citasReglas';

const tramos = [{ abre: '08:00', cierra: '18:00' }];

const base = { duracionMin: 60, bloqueosDelDia: [], fecha: '2030-01-15', tramos };

describe('slotLibre', () => {
  it('una cita CANCELADA no bloquea el horario', () => {
    const citasDelDia = [
      { id: 1, fechaHora: '2030-01-15T10:00', duracionMinutos: 60, tipoVisita: 'CONSULTORIO', tiempoTrasladoMinutos: null, estadoCita: 'CANCELADA' }
    ];
    expect(slotLibre({ ...base, citasDelDia, candidatoInicioMin: 600, horaCandidato: '10:00' })).toBe(true);
  });

  it('una cita PROGRAMADA sí bloquea el horario', () => {
    const citasDelDia = [
      { id: 1, fechaHora: '2030-01-15T10:00', duracionMinutos: 60, tipoVisita: 'CONSULTORIO', tiempoTrasladoMinutos: null, estadoCita: 'PROGRAMADA' }
    ];
    expect(slotLibre({ ...base, citasDelDia, candidatoInicioMin: 630, horaCandidato: '10:30' })).toBe(false);
  });

  it('el traslado de una cita a domicilio reserva tiempo antes y después', () => {
    const citasDelDia = [
      { id: 1, fechaHora: '2030-01-15T10:00', duracionMinutos: 60, tipoVisita: 'DOMICILIO', tiempoTrasladoMinutos: 30, estadoCita: 'CONFIRMADA' }
    ];
    // Termina 11:00 + 30 de traslado = 11:30: a las 11:00 choca, a las 11:30 ya está libre.
    expect(slotLibre({ ...base, citasDelDia, candidatoInicioMin: 660, horaCandidato: '11:00' })).toBe(false);
    expect(slotLibre({ ...base, citasDelDia, candidatoInicioMin: 690, horaCandidato: '11:30' })).toBe(true);
    // Antes: debe terminar a las 9:30 (10:00 - 30). Una de 60 min desde las 8:30 termina 9:30 -> libre.
    expect(slotLibre({ ...base, citasDelDia, candidatoInicioMin: 510, horaCandidato: '08:30' })).toBe(true);
    expect(slotLibre({ ...base, citasDelDia, candidatoInicioMin: 540, horaCandidato: '09:00' })).toBe(false);
  });

  it('rechaza una cita que no cabe antes del cierre', () => {
    expect(slotLibre({ ...base, citasDelDia: [], candidatoInicioMin: 17 * 60 + 30, horaCandidato: '17:30' })).toBe(false);
  });
});

describe('haySolapeConCitas', () => {
  const citas = [
    { id: 7, fechaHora: '2030-01-15T10:00', duracionMinutos: 45, tipoVisita: 'CONSULTORIO', tiempoTrasladoMinutos: null, estadoCita: 'PROGRAMADA' }
  ];
  it('excluye la propia cita al editar', () => {
    expect(haySolapeConCitas({ candidatoInicioMin: 600, duracionMin: 45, fecha: '2030-01-15', citasDelDia: citas, excluirId: 7 })).toBe(false);
    expect(haySolapeConCitas({ candidatoInicioMin: 600, duracionMin: 45, fecha: '2030-01-15', citasDelDia: citas, excluirId: 8 })).toBe(true);
  });
  it('citas pegadas (sin traslape) no chocan', () => {
    expect(haySolapeConCitas({ candidatoInicioMin: 645, duracionMin: 30, fecha: '2030-01-15', citasDelDia: citas })).toBe(false);
  });
  it('ignora citas de otro día', () => {
    expect(haySolapeConCitas({ candidatoInicioMin: 600, duracionMin: 45, fecha: '2030-01-16', citasDelDia: citas })).toBe(false);
  });
});

describe('validarTransicionEstado', () => {
  it('no permite CANCELADA -> COMPLETADA', () => {
    expect(validarTransicionEstado('CANCELADA', 'COMPLETADA')).toMatch(/cancelada/i);
  });
  it('no permite cancelar una COMPLETADA facturada, pero sí una no facturada', () => {
    expect(validarTransicionEstado('COMPLETADA', 'CANCELADA', { facturada: true })).toMatch(/facturad/i);
    expect(validarTransicionEstado('COMPLETADA', 'CANCELADA', { facturada: false })).toBeNull();
  });
  it('permite transiciones normales y crear', () => {
    expect(validarTransicionEstado(null, 'PROGRAMADA')).toBeNull();
    expect(validarTransicionEstado('PROGRAMADA', 'CONFIRMADA')).toBeNull();
    expect(validarTransicionEstado('CONFIRMADA', 'COMPLETADA')).toBeNull();
    expect(validarTransicionEstado('CANCELADA', 'PROGRAMADA')).toBeNull();
    expect(validarTransicionEstado('CANCELADA', 'CANCELADA')).toBeNull();
  });
});

describe('validarDatosDomicilio', () => {
  const base = { direccionDomicilio: '  Parque Central, San José  ', pacienteLat: 9.93, pacienteLng: '-84.08', domicilioDetalles: '  Casa azul  ' };

  it('normaliza y acepta coordenadas numéricas en texto', () => {
    const r = validarDatosDomicilio(base, { exigirDetalles: true });
    expect(r).toEqual({ ok: true, datos: { direccionDomicilio: 'Parque Central, San José', pacienteLat: 9.93, pacienteLng: -84.08, domicilioDetalles: 'Casa azul' } });
  });
  it('detalles vacíos quedan en null si no se exigen y fallan si se exigen', () => {
    const sin = { ...base, domicilioDetalles: '   ' };
    const ok = validarDatosDomicilio(sin, { exigirDetalles: false });
    expect(ok.ok && ok.datos.domicilioDetalles).toBeNull();
    const err = validarDatosDomicilio(sin, { exigirDetalles: true });
    expect(err).toEqual({ ok: false, error: 'Indique los detalles adicionales de la ubicación (señas, color de la casa, piso…).' });
  });
  it('exige dirección y respeta el máximo de 255', () => {
    expect(validarDatosDomicilio({ ...base, direccionDomicilio: ' ' }, { exigirDetalles: false }).ok).toBe(false);
    expect(validarDatosDomicilio({ ...base, direccionDomicilio: 'a'.repeat(256) }, { exigirDetalles: false }).ok).toBe(false);
    expect(validarDatosDomicilio({ ...base, direccionDomicilio: 'a'.repeat(255) }, { exigirDetalles: false }).ok).toBe(true);
  });
  it('rechaza coordenadas ausentes, no numéricas o fuera de rango', () => {
    const msg = 'Busque y seleccione el punto de referencia en el buscador de Google para ubicar la visita.';
    for (const parcial of [
      { pacienteLat: undefined }, { pacienteLng: null }, { pacienteLat: 'abc' }, { pacienteLat: '' },
      { pacienteLat: NaN }, { pacienteLat: 91 }, { pacienteLng: -181 }, { pacienteLng: Infinity },
    ]) {
      expect(validarDatosDomicilio({ ...base, ...parcial }, { exigirDetalles: false })).toEqual({ ok: false, error: msg });
    }
    expect(validarDatosDomicilio({ ...base, pacienteLat: -90, pacienteLng: 180 }, { exigirDetalles: false }).ok).toBe(true);
  });
  it('respeta el máximo de 500 en detalles', () => {
    expect(validarDatosDomicilio({ ...base, domicilioDetalles: 'a'.repeat(501) }, { exigirDetalles: false }).ok).toBe(false);
    expect(validarDatosDomicilio({ ...base, domicilioDetalles: 'a'.repeat(500) }, { exigirDetalles: false }).ok).toBe(true);
  });
});

describe('fechas', () => {
  it('fechaHoraEsPasada usa la hora de Costa Rica (UTC-6)', () => {
    // 2030-01-15T16:00Z = 10:00 en Costa Rica
    const ahora = new Date('2030-01-15T16:00:00Z');
    expect(fechaHoraEsPasada('2030-01-15T09:59', ahora)).toBe(true);
    expect(fechaHoraEsPasada('2030-01-15T10:00', ahora)).toBe(false);
    expect(fechaHoraEsPasada('2030-01-15T10:30', ahora)).toBe(false);
  });
  it('esFechaHoraValida', () => {
    expect(esFechaHoraValida('2030-01-15T10:00')).toBe(true);
    expect(esFechaHoraValida('2030-02-31T10:00')).toBe(false);
    expect(esFechaHoraValida('2030-01-15 10:00')).toBe(false);
    expect(esFechaHoraValida(undefined)).toBe(false);
  });
});

describe('validarEspecialidadCita', () => {
  const lista = ['Nutrición', 'Fisioterapia'];

  it('con 0 o 1 especialidades ignora todo y devuelve null', () => {
    expect(validarEspecialidadCita({ lista: [], elegida: 'Nutrición' })).toEqual({ ok: true, especialidad: null });
    expect(validarEspecialidadCita({ lista: ['Nutrición'], elegida: 'Otra', especialidadProfesional: 'X' })).toEqual({ ok: true, especialidad: null });
    expect(validarEspecialidadCita({ lista: undefined })).toEqual({ ok: true, especialidad: null });
  });

  it('rechaza una especialidad que no existe en la clínica', () => {
    expect(validarEspecialidadCita({ lista, elegida: 'Podología' })).toEqual({ ok: false, error: 'La especialidad seleccionada no existe en esta clínica.' });
  });

  it('rechaza profesional que no atiende la especialidad elegida', () => {
    expect(validarEspecialidadCita({ lista, elegida: 'Nutrición', especialidadProfesional: 'Fisioterapia' }))
      .toEqual({ ok: false, error: 'El profesional seleccionado no atiende Nutrición.' });
  });

  it('rechaza servicio de otra especialidad', () => {
    expect(validarEspecialidadCita({ lista, elegida: 'Nutrición', especialidadServicio: 'Fisioterapia' }))
      .toEqual({ ok: false, error: 'El servicio seleccionado no corresponde a Nutrición.' });
  });

  it('sin elegida, profesional y servicio de distinta especialidad es error', () => {
    expect(validarEspecialidadCita({ lista, especialidadProfesional: 'Nutrición', especialidadServicio: 'Fisioterapia' }))
      .toEqual({ ok: false, error: 'El profesional seleccionado no atiende Fisioterapia.' });
  });

  it('devuelve la elegida, o la del servicio, o la del profesional', () => {
    expect(validarEspecialidadCita({ lista, elegida: 'Nutrición' })).toEqual({ ok: true, especialidad: 'Nutrición' });
    expect(validarEspecialidadCita({ lista, especialidadServicio: 'Fisioterapia' })).toEqual({ ok: true, especialidad: 'Fisioterapia' });
    expect(validarEspecialidadCita({ lista, especialidadProfesional: 'Nutrición' })).toEqual({ ok: true, especialidad: 'Nutrición' });
    expect(validarEspecialidadCita({ lista })).toEqual({ ok: true, especialidad: null });
  });
});
