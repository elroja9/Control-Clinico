import { describe, it, expect } from 'vitest';
import { configReservaDe, errorConfigReserva, valorConfigReserva, textosConfigReserva, CONFIG_RESERVA_DEFECTO } from './reservaConfig';

describe('configuración de reserva: autogestión del paciente', () => {
  it('sin datos usa los valores por defecto', () => {
    const c = configReservaDe(null);
    expect(c.permiteCancelarPaciente).toBe(1);
    expect(c.permiteReprogramarPaciente).toBe(1);
    expect(c.cancelacionMinHoras).toBe(24);
    expect(c.reprogramacionMinHoras).toBe(24);
    expect(c.maxReprogramaciones).toBe(2);
    expect(c).toEqual(CONFIG_RESERVA_DEFECTO);
  });

  it('usa lo guardado por la clínica, incluido 0 (apagado o sin mínimo) y booleanos', () => {
    const c = configReservaDe({
      reservaPermiteCancelarPaciente: 0,
      reservaPermiteReprogramarPaciente: true,
      reservaCancelacionMinHoras: 0,
      reservaReprogramacionMinHoras: '48',
      reservaMaxReprogramaciones: 0
    });
    expect(c.permiteCancelarPaciente).toBe(0);
    expect(c.permiteReprogramarPaciente).toBe(1);
    expect(c.cancelacionMinHoras).toBe(0);
    expect(c.reprogramacionMinHoras).toBe(48);
    expect(c.maxReprogramaciones).toBe(0);
  });

  it('un valor fuera de rango cae al valor por defecto', () => {
    expect(configReservaDe({ reservaMaxReprogramaciones: 21 }).maxReprogramaciones).toBe(2);
    expect(configReservaDe({ reservaCancelacionMinHoras: 721 }).cancelacionMinHoras).toBe(24);
    expect(configReservaDe({ reservaPermiteCancelarPaciente: 2 }).permiteCancelarPaciente).toBe(1);
  });

  it('valida el rango al guardar y explica el error en español', () => {
    expect(errorConfigReserva({ reservaMaxReprogramaciones: 5, reservaCancelacionMinHoras: 0 })).toBeNull();
    expect(errorConfigReserva({ reservaMaxReprogramaciones: -1 })).toContain('entre 0 y 20');
    expect(errorConfigReserva({ reservaPermiteCancelarPaciente: 2 })).toContain('1 (sí) o 0 (no)');
    expect(errorConfigReserva({ reservaReprogramacionMinHoras: 1.5 })).not.toBeNull();
  });

  it('un valor ausente se conserva (null) y uno presente se normaliza', () => {
    expect(valorConfigReserva({}, 'maxReprogramaciones')).toBeNull();
    expect(valorConfigReserva({ reservaMaxReprogramaciones: '3' }, 'maxReprogramaciones')).toBe(3);
    expect(valorConfigReserva({ reservaPermiteCancelarPaciente: 0 }, 'permiteCancelarPaciente')).toBe(0);
  });

  it('los interruptores salen como "1" / "0" para el formulario', () => {
    const t = textosConfigReserva({ reservaPermiteCancelarPaciente: 0 });
    expect(t.permiteCancelarPaciente).toBe('0');
    expect(t.permiteReprogramarPaciente).toBe('1');
  });
});
