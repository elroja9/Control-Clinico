// Parámetros de la reserva en línea y de la agenda que cada clínica puede ajustar (columnas de
// `companias`). Compartido por el servidor (cálculo de horarios y validación al guardar) y por la
// pantalla de configuración. Los valores de DEFECTO son los mismos que el DEFAULT de las columnas en
// docs/sql/2026-12-11-reservas-correcciones.sql: solo se usan cuando la columna no trae valor (modo
// sin BD o migración sin aplicar); con la BD manda siempre lo guardado por la clínica.

export interface ConfigReserva {
  /** Cada cuántos minutos se ofrece un horario de inicio. */
  pasoMinutos: number;
  /** Duración de una cita en consultorio cuando no se elige servicio. */
  duracionConsultorioMin: number;
  /** Duración de una cita a domicilio cuando no se elige servicio. */
  duracionDomicilioMin: number;
  /** Anticipación mínima, en minutos, con que se puede reservar en línea. */
  anticipacionMinMinutos: number;
  /** Máximo de días hacia adelante en que se puede reservar en línea. */
  diasMaxAdelanto: number;
  /** Tiempo de traslado máximo por defecto de un profesional nuevo, en minutos. */
  maxTiempoTrasladoDefectoMin: number;
  // Autogestión de la cita por el paciente (docs/sql/2026-12-11-reservas-autogestion.sql). Los dos
  // primeros son interruptores guardados como 1 (sí) / 0 (no), igual que las columnas TINYINT.
  /** 1 = el paciente puede cancelar su cita desde el enlace de gestión. */
  permiteCancelarPaciente: number;
  /** 1 = el paciente puede reprogramar su cita desde el enlace de gestión. */
  permiteReprogramarPaciente: number;
  /** Horas mínimas de anticipación para que el paciente cancele. */
  cancelacionMinHoras: number;
  /** Horas mínimas de anticipación para que el paciente reprograme. */
  reprogramacionMinHoras: number;
  /** Cuántas veces puede el paciente reprogramar la misma cita. */
  maxReprogramaciones: number;
}

export const CONFIG_RESERVA_DEFECTO: ConfigReserva = {
  pasoMinutos: 30,
  duracionConsultorioMin: 45,
  duracionDomicilioMin: 60,
  anticipacionMinMinutos: 0,
  diasMaxAdelanto: 90,
  maxTiempoTrasladoDefectoMin: 45,
  permiteCancelarPaciente: 1,
  permiteReprogramarPaciente: 1,
  cancelacionMinHoras: 24,
  reprogramacionMinHoras: 24,
  maxReprogramaciones: 2,
};

/** Rango permitido (mínimo y máximo, ambos inclusivos) y etiqueta de cada parámetro. */
export const RANGOS_CONFIG_RESERVA: Record<keyof ConfigReserva, { min: number; max: number; etiqueta: string }> = {
  pasoMinutos: { min: 5, max: 120, etiqueta: 'Intervalo entre horarios' },
  duracionConsultorioMin: { min: 5, max: 480, etiqueta: 'Duración de cita en consultorio' },
  duracionDomicilioMin: { min: 5, max: 480, etiqueta: 'Duración de cita a domicilio' },
  anticipacionMinMinutos: { min: 0, max: 10080, etiqueta: 'Anticipación mínima' },
  diasMaxAdelanto: { min: 1, max: 365, etiqueta: 'Días máximos de adelanto' },
  maxTiempoTrasladoDefectoMin: { min: 5, max: 240, etiqueta: 'Traslado máximo por defecto' },
  permiteCancelarPaciente: { min: 0, max: 1, etiqueta: 'Permitir que el paciente cancele' },
  permiteReprogramarPaciente: { min: 0, max: 1, etiqueta: 'Permitir que el paciente reprograme' },
  cancelacionMinHoras: { min: 0, max: 720, etiqueta: 'Anticipación mínima para cancelar' },
  reprogramacionMinHoras: { min: 0, max: 720, etiqueta: 'Anticipación mínima para reprogramar' },
  maxReprogramaciones: { min: 0, max: 20, etiqueta: 'Máximo de reprogramaciones por cita' },
};

/** Parámetros que son interruptores (1 = sí, 0 = no) y no cantidades. */
export const CLAVES_INTERRUPTOR_RESERVA: ReadonlyArray<keyof ConfigReserva> = ['permiteCancelarPaciente', 'permiteReprogramarPaciente'];

/** Nombre de la propiedad de Company / columna de `companias` de cada parámetro. */
export const CAMPOS_CONFIG_RESERVA: Record<keyof ConfigReserva, string> = {
  pasoMinutos: 'reservaPasoMinutos',
  duracionConsultorioMin: 'reservaDuracionConsultorioMin',
  duracionDomicilioMin: 'reservaDuracionDomicilioMin',
  anticipacionMinMinutos: 'reservaAnticipacionMinMinutos',
  diasMaxAdelanto: 'reservaDiasMaxAdelanto',
  maxTiempoTrasladoDefectoMin: 'maxTiempoTrasladoDefectoMin',
  permiteCancelarPaciente: 'reservaPermiteCancelarPaciente',
  permiteReprogramarPaciente: 'reservaPermiteReprogramarPaciente',
  cancelacionMinHoras: 'reservaCancelacionMinHoras',
  reprogramacionMinHoras: 'reservaReprogramacionMinHoras',
  maxReprogramaciones: 'reservaMaxReprogramaciones',
};

export type TextosConfigReserva = Record<keyof ConfigReserva, string>;

/** Valores efectivos de la clínica como texto, para los campos del formulario de configuración. */
export function textosConfigReserva(company: Record<string, any> | null | undefined): TextosConfigReserva {
  const efectiva = configReservaDe(company);
  const textos = {} as TextosConfigReserva;
  for (const clave of Object.keys(CAMPOS_CONFIG_RESERVA) as Array<keyof ConfigReserva>) textos[clave] = String(efectiva[clave]);
  return textos;
}

function enteroOpcional(valor: unknown): number | null {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  const n =typeof valor === 'number' ? valor : Number(String(valor).trim());
  return Number.isInteger(n) ? n : NaN;
}

/** Configuración efectiva de una clínica: lo guardado y, donde falte o no sea válido, el valor por defecto. */
export function configReservaDe(company: Record<string, any> | null | undefined): ConfigReserva {
  const resultado = { ...CONFIG_RESERVA_DEFECTO };
  if (!company) return resultado;
  for (const clave of Object.keys(CAMPOS_CONFIG_RESERVA) as Array<keyof ConfigReserva>) {
    const n = enteroOpcional(company[CAMPOS_CONFIG_RESERVA[clave]]);
    const { min, max } = RANGOS_CONFIG_RESERVA[clave];
    if (n !== null && Number.isInteger(n) && n >= min && n <= max) resultado[clave] = n;
  }
  return resultado;
}

/**
 * Valida los parámetros recibidos al guardar la empresa. Un valor ausente (undefined/null/vacío) se ignora
 * (se conserva lo guardado). Devuelve el error en español o null si todo es válido.
 */
export function errorConfigReserva(entrada: Record<string, any> | null | undefined): string | null {
  for (const clave of Object.keys(CAMPOS_CONFIG_RESERVA) as Array<keyof ConfigReserva>) {
    const n = enteroOpcional(entrada?.[CAMPOS_CONFIG_RESERVA[clave]]);
    if (n === null) continue;
    const { min, max, etiqueta } = RANGOS_CONFIG_RESERVA[clave];
    if (!Number.isInteger(n) || n < min || n > max) {
      if (CLAVES_INTERRUPTOR_RESERVA.includes(clave)) return `${etiqueta}: indique 1 (sí) o 0 (no).`;
      return `${etiqueta}: indique un número entero entre ${min} y ${max}.`;
    }
  }
  return null;
}

/** Valor entero ya validado de un parámetro recibido, o null si no vino (para COALESCE en el UPDATE). */
export function valorConfigReserva(entrada: Record<string, any> | null | undefined, clave: keyof ConfigReserva): number | null {
  const n = enteroOpcional(entrada?.[CAMPOS_CONFIG_RESERVA[clave]]);
  return n !== null && Number.isInteger(n) ? n : null;
}
