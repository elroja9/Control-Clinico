// Reglas puras de los bloqueos de agenda, compartidas por el servidor (server/citasReglas.ts) y la
// agenda (AgendaCalendar.tsx) para que ambos evalúen un bloqueo exactamente igual.
import type { CalendarBlock } from '../data/mockData';

export type RangoBloqueo = Pick<CalendarBlock, 'fechaInicio' | 'fechaFin' | 'horaInicio' | 'horaFin'>;

/** "HH:MM" (o "HH:MM:SS") a minutos desde medianoche; NaN si no tiene formato de hora. */
export function aMinutos(hora: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hora));
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

/**
 * true si el intervalo [inicioMin, finMin) del día `fecha` ("YYYY-MM-DD") choca con el bloqueo.
 * Un bloqueo sin hora de inicio o de fin cubre el día completo. Un bloqueo con horas aplica el mismo
 * rango horario en cada día entre fechaInicio y fechaFin. Si las horas del bloqueo son ilegibles se
 * considera bloqueado (lado seguro).
 */
export function bloqueoSolapa(b: RangoBloqueo, fecha: string, inicioMin: number, finMin: number): boolean {
  if (fecha < b.fechaInicio || fecha > b.fechaFin) return false;
  if (!b.horaInicio || !b.horaFin) return true;
  const bloqueoInicio = aMinutos(b.horaInicio);
  const bloqueoFin = aMinutos(b.horaFin);
  if (Number.isNaN(bloqueoInicio) || Number.isNaN(bloqueoFin)) return true;
  return inicioMin < bloqueoFin && finMin > bloqueoInicio;
}
