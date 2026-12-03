// Reservas en línea de una empresa: qué tipos de visita acepta la página pública.
// No confundir con reservaAutoConsultorio/Domicilio (esas solo deciden agenda automática vs WhatsApp).
export type ReservasEnLinea = 'TODAS' | 'SOLO_CONSULTORIO' | 'SOLO_DOMICILIO' | 'NINGUNA';
export type TipoVisita = 'CONSULTORIO' | 'DOMICILIO';

export const RESERVAS_EN_LINEA: readonly ReservasEnLinea[] = ['TODAS', 'SOLO_CONSULTORIO', 'SOLO_DOMICILIO', 'NINGUNA'];

export function esReservasEnLinea(v: unknown): v is ReservasEnLinea {
  return RESERVAS_EN_LINEA.includes(v as ReservasEnLinea);
}

// Valor ausente o desconocido => 'TODAS'.
export function normalizarReservasEnLinea(v: unknown): ReservasEnLinea {
  return esReservasEnLinea(v) ? v : 'TODAS';
}

export function aceptaReservaEnLinea(v: unknown, tipo: TipoVisita): boolean {
  const r = normalizarReservasEnLinea(v);
  return r === 'TODAS' || r === `SOLO_${tipo}`;
}

// Tipos de visita reservables en línea, en orden CONSULTORIO, DOMICILIO.
export function tiposVisitaEnLinea(v: unknown): TipoVisita[] {
  const tipos: TipoVisita[] = ['CONSULTORIO', 'DOMICILIO'];
  return tipos.filter(t => aceptaReservaEnLinea(v, t));
}
