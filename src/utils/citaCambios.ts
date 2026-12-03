// Campos de una cita que el paciente ve en el aviso; un cambio en cualquiera justifica notificarle.
export interface CitaVisible {
  fechaHora?: string | null;
  duracionMinutos?: number | null;
  idUsuarioNutricionista?: number | null;
  idServicio?: number | null;
  tipoVisita?: string | null;
  direccionDomicilio?: string | null;
  domicilioDetalles?: string | null;
}

const CAMPOS_VISIBLES: (keyof CitaVisible)[] = [
  'fechaHora',
  'duracionMinutos',
  'idUsuarioNutricionista',
  'idServicio',
  'tipoVisita',
  'direccionDomicilio',
  'domicilioDetalles'
];

// null, undefined y '' se consideran iguales (ausencia de valor).
const normalizar = (valor: unknown): string =>
  valor === null || valor === undefined ? '' : String(valor).trim();

/** true si entre `antes` y `despues` cambió algo que el paciente ve (no las notas internas). */
export function cambioVisibleParaPaciente(antes: CitaVisible, despues: CitaVisible): boolean {
  return CAMPOS_VISIBLES.some(campo => normalizar(antes[campo]) !== normalizar(despues[campo]));
}
