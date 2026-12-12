import { describe, it, expect } from 'vitest';
import {
  slotLibre, haySolapeConCitas, validarTransicionEstado, fechaHoraEsPasada, esFechaHoraValida, validarDatosDomicilio, validarEspecialidadCita,
  haySolapeConBloqueos, haySolapeCitaPaciente, esFechaValida, esCorreoValido, esTelefonoValido, esFechaNacimientoValida, errorVentanaReserva,
  minutosHastaCita, errorPlazoAutogestion, evaluarAutogestionCita, validarMotivoCancelacion, esTokenGestionValido, accionHistorialDeCambio
} from './citasReglas';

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

describe('bloqueos de agenda (solape de intervalos)', () => {
  const bloqueo = { id: 1, idCompania: 1, idUsuarioNutricionista: 1, fechaInicio: '2030-01-15', fechaFin: '2030-01-15', horaInicio: '10:00', horaFin: '11:00', motivo: '' };

  it('una cita que empieza antes pero termina dentro del bloqueo choca', () => {
    // 09:30-10:30 invade el bloqueo 10:00-11:00 aunque su hora de inicio sea anterior.
    expect(slotLibre({ ...base, bloqueosDelDia: [bloqueo], citasDelDia: [], candidatoInicioMin: 570, horaCandidato: '09:30' })).toBe(false);
  });

  it('una cita que termina justo cuando empieza el bloqueo no choca', () => {
    expect(slotLibre({ ...base, bloqueosDelDia: [bloqueo], citasDelDia: [], duracionMin: 60, candidatoInicioMin: 540, horaCandidato: '09:00' })).toBe(true);
  });

  it('una cita que empieza justo cuando termina el bloqueo no choca', () => {
    expect(slotLibre({ ...base, bloqueosDelDia: [bloqueo], citasDelDia: [], candidatoInicioMin: 660, horaCandidato: '11:00' })).toBe(true);
  });

  it('una cita que empieza dentro del bloqueo choca', () => {
    expect(slotLibre({ ...base, bloqueosDelDia: [bloqueo], citasDelDia: [], candidatoInicioMin: 630, horaCandidato: '10:30' })).toBe(false);
  });

  it('una cita que contiene todo el bloqueo choca', () => {
    const corto = { ...bloqueo, horaInicio: '10:15', horaFin: '10:30' };
    expect(slotLibre({ ...base, bloqueosDelDia: [corto], citasDelDia: [], candidatoInicioMin: 600, horaCandidato: '10:00' })).toBe(false);
  });

  it('un bloqueo sin horas cubre todo el día; fuera de su rango de fechas no aplica', () => {
    const diaCompleto = { ...bloqueo, horaInicio: null, horaFin: null };
    expect(haySolapeConBloqueos({ candidatoInicioMin: 600, duracionMin: 30, fecha: '2030-01-15', bloqueos: [diaCompleto] })).toBe(true);
    expect(haySolapeConBloqueos({ candidatoInicioMin: 600, duracionMin: 30, fecha: '2030-01-16', bloqueos: [diaCompleto] })).toBe(false);
  });

  it('un bloqueo de varios días con horas aplica el mismo rango cada día', () => {
    const varios = { ...bloqueo, fechaFin: '2030-01-17' };
    expect(haySolapeConBloqueos({ candidatoInicioMin: 570, duracionMin: 45, fecha: '2030-01-16', bloqueos: [varios] })).toBe(true);
    expect(haySolapeConBloqueos({ candidatoInicioMin: 540, duracionMin: 45, fecha: '2030-01-16', bloqueos: [varios] })).toBe(false);
  });

  it('acepta horas con segundos (columna TIME)', () => {
    const conSegundos = { ...bloqueo, horaInicio: '10:00:00', horaFin: '11:00:00' };
    expect(haySolapeConBloqueos({ candidatoInicioMin: 570, duracionMin: 45, fecha: '2030-01-15', bloqueos: [conSegundos] })).toBe(true);
  });
});

describe('haySolapeCitaPaciente', () => {
  const citas = [
    { id: 1, fechaHora: '2030-01-15T10:00', duracionMinutos: 60, tipoVisita: 'DOMICILIO', tiempoTrasladoMinutos: 30, estadoCita: 'CONFIRMADA' },
    { id: 2, fechaHora: '2030-01-15T14:00', duracionMinutos: 60, tipoVisita: 'CONSULTORIO', tiempoTrasladoMinutos: null, estadoCita: 'CANCELADA' }
  ];
  it('detecta el solape con una cita activa de cualquier profesional', () => {
    expect(haySolapeCitaPaciente({ candidatoInicioMin: 630, duracionMin: 45, fecha: '2030-01-15', citasDelPaciente: citas })).toBe(true);
  });
  it('ignora citas canceladas y el traslado', () => {
    expect(haySolapeCitaPaciente({ candidatoInicioMin: 840, duracionMin: 60, fecha: '2030-01-15', citasDelPaciente: citas })).toBe(false);
    // 11:00 empieza al terminar la cita de las 10:00; el traslado del profesional no ocupa al paciente.
    expect(haySolapeCitaPaciente({ candidatoInicioMin: 660, duracionMin: 45, fecha: '2030-01-15', citasDelPaciente: citas })).toBe(false);
  });
});

describe('validaciones de datos de reserva', () => {
  it('esFechaValida', () => {
    expect(esFechaValida('2030-02-28')).toBe(true);
    expect(esFechaValida('2030-02-30')).toBe(false);
    expect(esFechaValida('15/01/2030')).toBe(false);
    expect(esFechaValida(undefined)).toBe(false);
    expect(esFechaValida(['2030-01-01'])).toBe(false);
  });
  it('esCorreoValido', () => {
    expect(esCorreoValido('ana@correo.cr')).toBe(true);
    expect(esCorreoValido('ana@correo')).toBe(false);
    expect(esCorreoValido('ana correo@x.cr')).toBe(false);
    expect(esCorreoValido('')).toBe(false);
  });
  it('esTelefonoValido', () => {
    expect(esTelefonoValido('8888-8888')).toBe(true);
    expect(esTelefonoValido('+506 8888 8888')).toBe(true);
    expect(esTelefonoValido('123')).toBe(false);
    expect(esTelefonoValido('abc12345678')).toBe(false);
  });
  it('esFechaNacimientoValida rechaza fechas futuras', () => {
    const ahora = new Date('2030-06-15T18:00:00Z');
    expect(esFechaNacimientoValida('1990-05-01', ahora)).toBe(true);
    expect(esFechaNacimientoValida('2030-06-15', ahora)).toBe(true);
    expect(esFechaNacimientoValida('2030-06-16', ahora)).toBe(false);
    expect(esFechaNacimientoValida('2030-13-01', ahora)).toBe(false);
  });
});

describe('errorVentanaReserva', () => {
  // 2030-06-15 12:00 en Costa Rica = 18:00 UTC.
  const ahora = new Date('2030-06-15T18:00:00Z');
  const opciones = { anticipacionMinMinutos: 120, diasMaxAdelanto: 30 };
  it('rechaza dentro de la anticipación mínima', () => {
    expect(errorVentanaReserva('2030-06-15T13:00', opciones, ahora)).not.toBeNull();
  });
  it('acepta justo al cumplir la anticipación mínima', () => {
    expect(errorVentanaReserva('2030-06-15T14:00', opciones, ahora)).toBeNull();
  });
  it('rechaza más allá del máximo de días de adelanto', () => {
    expect(errorVentanaReserva('2030-07-15T09:00', opciones, ahora)).toBeNull();
    expect(errorVentanaReserva('2030-07-16T09:00', opciones, ahora)).not.toBeNull();
  });
  it('sin anticipación mínima rechaza solo lo pasado', () => {
    const sinAnticipacion = { anticipacionMinMinutos: 0, diasMaxAdelanto: 30 };
    expect(errorVentanaReserva('2030-06-15T12:00', sinAnticipacion, ahora)).toBeNull();
    expect(errorVentanaReserva('2030-06-15T11:59', sinAnticipacion, ahora)).not.toBeNull();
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

describe('autogestión de la cita por el paciente', () => {
  // 2030-06-15 12:00 en Costa Rica = 18:00 UTC.
  const ahora = new Date('2030-06-15T18:00:00Z');
  const config = {
    permiteCancelarPaciente: 1, permiteReprogramarPaciente: 1,
    cancelacionMinHoras: 24, reprogramacionMinHoras: 24, maxReprogramaciones: 2
  };
  const evaluar = (extra: Partial<Parameters<typeof evaluarAutogestionCita>[0]> = {}) => evaluarAutogestionCita({
    estadoCita: 'CONFIRMADA', fechaHora: '2030-06-20T10:00', reprogramaciones: 0, tieneCitaDerivada: false, config, ahora, ...extra
  });

  describe('minutosHastaCita / errorPlazoAutogestion', () => {
    it('cuenta los minutos en hora de Costa Rica', () => {
      expect(minutosHastaCita('2030-06-15T13:00', ahora)).toBe(60);
      expect(minutosHastaCita('2030-06-15T11:00', ahora)).toBe(-60);
    });
    it('exactamente en el límite de horas todavía se permite', () => {
      expect(errorPlazoAutogestion('2030-06-16T12:00', 24, 'cancelar', ahora)).toBeNull();
    });
    it('un minuto antes del límite se rechaza', () => {
      expect(errorPlazoAutogestion('2030-06-16T11:59', 24, 'cancelar', ahora)).toContain('24 horas');
    });
    it('usa singular con 1 hora y nombra la acción', () => {
      expect(errorPlazoAutogestion('2030-06-15T12:30', 1, 'reprogramar', ahora)).toContain('reprogramar la cita con al menos 1 hora de anticipación');
    });
    it('una cita pasada no se puede gestionar, aunque el mínimo sea 0', () => {
      expect(errorPlazoAutogestion('2030-06-15T11:59', 0, 'cancelar', ahora)).toBe('La cita ya pasó.');
      expect(errorPlazoAutogestion('2030-06-15T12:00', 0, 'cancelar', ahora)).toBeNull();
    });
    it('respeta la zona horaria de Costa Rica cuando en UTC ya es otro día', () => {
      // 2030-06-16 02:00 UTC = 2030-06-15 20:00 en Costa Rica.
      const tarde = new Date('2030-06-16T02:00:00Z');
      expect(errorPlazoAutogestion('2030-06-16T20:00', 24, 'cancelar', tarde)).toBeNull();
      expect(errorPlazoAutogestion('2030-06-16T19:59', 24, 'cancelar', tarde)).not.toBeNull();
      expect(minutosHastaCita('2030-06-15T21:00', tarde)).toBe(60);
    });
  });

  describe('evaluarAutogestionCita', () => {
    it('una cita activa lejana se puede cancelar y reprogramar', () => {
      const r = evaluar();
      expect(r.puedeCancelar).toBe(true);
      expect(r.puedeReprogramar).toBe(true);
      expect(r.puedeReprogramarDesdeCancelada).toBe(false);
      expect(r.motivoNoCancelar).toBeNull();
      expect(r.motivoNoReprogramar).toBeNull();
    });
    it('dentro del plazo mínimo no se cancela ni se reprograma, cada uno con su propio plazo', () => {
      const r = evaluar({ fechaHora: '2030-06-16T06:00', config: { ...config, cancelacionMinHoras: 12, reprogramacionMinHoras: 24 } });
      expect(r.puedeCancelar).toBe(true);
      expect(r.puedeReprogramar).toBe(false);
      expect(r.motivoNoReprogramar).toContain('24 horas');
    });
    it('la clínica puede apagar cada acción', () => {
      expect(evaluar({ config: { ...config, permiteCancelarPaciente: 0 } }).puedeCancelar).toBe(false);
      expect(evaluar({ config: { ...config, permiteReprogramarPaciente: 0 } }).puedeReprogramar).toBe(false);
      expect(evaluar({ config: { ...config, permiteReprogramarPaciente: 0 } }).puedeCancelar).toBe(true);
    });
    it('respeta el máximo de reprogramaciones (el límite es exclusivo del contador)', () => {
      expect(evaluar({ reprogramaciones: 1 }).puedeReprogramar).toBe(true);
      const alMaximo = evaluar({ reprogramaciones: 2 });
      expect(alMaximo.puedeReprogramar).toBe(false);
      expect(alMaximo.motivoNoReprogramar).toContain('máximo');
      expect(alMaximo.puedeCancelar).toBe(true);
    });
    it('un máximo de 0 equivale a no permitir reprogramar', () => {
      expect(evaluar({ config: { ...config, maxReprogramaciones: 0 } }).puedeReprogramar).toBe(false);
    });
    it('una cita pasada no se gestiona', () => {
      const r = evaluar({ fechaHora: '2030-06-14T10:00' });
      expect(r.puedeCancelar).toBe(false);
      expect(r.puedeReprogramar).toBe(false);
      expect(r.motivoNoCancelar).toBe('La cita ya pasó.');
    });
    it('citas completadas no se cancelan ni se reprograman', () => {
      const r = evaluar({ estadoCita: 'COMPLETADA' });
      expect(r.puedeCancelar).toBe(false);
      expect(r.puedeReprogramar).toBe(false);
      expect(r.puedeReprogramarDesdeCancelada).toBe(false);
    });
    it('una cita cancelada o no asistida se puede reprogramar una sola vez (nueva cita)', () => {
      for (const estadoCita of ['CANCELADA', 'NO_ASISTIO']) {
        const r = evaluar({ estadoCita, fechaHora: '2030-06-10T10:00' });
        expect(r.puedeCancelar).toBe(false);
        expect(r.puedeReprogramar).toBe(false);
        expect(r.puedeReprogramarDesdeCancelada).toBe(true);
        expect(evaluar({ estadoCita, tieneCitaDerivada: true }).puedeReprogramarDesdeCancelada).toBe(false);
        expect(evaluar({ estadoCita, config: { ...config, permiteReprogramarPaciente: 0 } }).puedeReprogramarDesdeCancelada).toBe(false);
      }
      expect(evaluar({ estadoCita: 'CANCELADA' }).motivoNoCancelar).toBe('La cita ya está cancelada.');
    });
  });

  describe('accionHistorialDeCambio', () => {
    const antes = { estadoCita: 'CONFIRMADA', fechaHora: '2030-06-20T10:00', idUsuarioNutricionista: 1 };
    it('una cita nueva es CREADA, o REPROGRAMADA_DESDE_CANCELADA si nace de una cancelada', () => {
      expect(accionHistorialDeCambio({ anterior: null, nuevo: antes })).toEqual({ accion: 'CREADA', cuentaReprogramacion: false });
      expect(accionHistorialDeCambio({ anterior: null, nuevo: antes, desdeCancelada: true }).accion).toBe('REPROGRAMADA_DESDE_CANCELADA');
    });
    it('mover una cita activa cuenta como reprogramación (fecha o profesional)', () => {
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes, fechaHora: '2030-06-21T10:00' } }))
        .toEqual({ accion: 'REPROGRAMADA', cuentaReprogramacion: true });
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes, idUsuarioNutricionista: 2 } }).cuentaReprogramacion).toBe(true);
    });
    it('mover y pasar de CONFIRMADA a PROGRAMADA es una sola reprogramación', () => {
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes, estadoCita: 'PROGRAMADA', fechaHora: '2030-06-21T10:00' } }).accion).toBe('REPROGRAMADA');
    });
    it('cancelar o cambiar de estado no cuenta como reprogramación', () => {
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes, estadoCita: 'CANCELADA' } })).toEqual({ accion: 'CANCELADA', cuentaReprogramacion: false });
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes, estadoCita: 'COMPLETADA' } }).accion).toBe('ESTADO');
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes, estadoCita: 'CANCELADA', fechaHora: '2030-06-21T10:00' } }).accion).toBe('CANCELADA');
    });
    it('mover una cita cerrada se registra sin contar; sin cambios no se registra nada', () => {
      const cerrada = { ...antes, estadoCita: 'COMPLETADA' };
      expect(accionHistorialDeCambio({ anterior: cerrada, nuevo: { ...cerrada, fechaHora: '2030-06-21T10:00' } }))
        .toEqual({ accion: 'REPROGRAMADA', cuentaReprogramacion: false });
      expect(accionHistorialDeCambio({ anterior: antes, nuevo: { ...antes } }).accion).toBeNull();
      // La hora guardada puede traer segundos: solo se compara hasta el minuto.
      expect(accionHistorialDeCambio({ anterior: { ...antes, fechaHora: '2030-06-20T10:00:00' }, nuevo: antes }).accion).toBeNull();
    });
  });

  describe('validarMotivoCancelacion', () => {
    it('exige un motivo no vacío', () => {
      expect(validarMotivoCancelacion('   ')).toEqual({ ok: false, error: 'Indique el motivo de la cancelación.' });
      expect(validarMotivoCancelacion(undefined).ok).toBe(false);
    });
    it('recorta, quita caracteres de control y limita la longitud', () => {
      expect(validarMotivoCancelacion('  Viaje\u0007 familiar ')).toEqual({ ok: true, motivo: 'Viaje  familiar' });
      expect(validarMotivoCancelacion('x'.repeat(501)).ok).toBe(false);
      expect(validarMotivoCancelacion('x'.repeat(500)).ok).toBe(true);
    });
  });

  describe('esTokenGestionValido', () => {
    it('solo acepta 64 caracteres hexadecimales en minúscula', () => {
      expect(esTokenGestionValido('a'.repeat(64))).toBe(true);
      expect(esTokenGestionValido('A'.repeat(64))).toBe(false);
      expect(esTokenGestionValido('a'.repeat(63))).toBe(false);
      expect(esTokenGestionValido(`${'a'.repeat(63)}g`)).toBe(false);
      expect(esTokenGestionValido(undefined)).toBe(false);
    });
  });
});
