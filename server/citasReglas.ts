// Reglas puras de la agenda de citas (sin acceso a base de datos), separadas de server.ts para
// poder probarlas con vitest.
import type { CalendarBlock, Cita } from "../src/data/mockData";
import { fechaHoraCR, fechaCR, sumarDiasCR } from "../src/utils/fechaCR";
import { bloqueoSolapa, type RangoBloqueo } from "../src/utils/bloqueos";
import { hayVariasEspecialidades, normalizarEspecialidad, profesionalAtiende, servicioDeEspecialidad, especialidadDeCita } from "../src/utils/especialidades";
import type { ConfigReserva } from "../src/utils/reservaConfig";

export type EstadoCita = Cita["estadoCita"];

export const ESTADOS_CITA: readonly EstadoCita[] = ["PROGRAMADA", "CONFIRMADA", "CANCELADA", "COMPLETADA", "NO_ASISTIO"];

/** PROGRAMADA y CONFIRMADA son las citas "vivas": ocupan agenda y deben ser a futuro. */
export function esEstadoActivo(estado: string): boolean {
  return estado === "PROGRAMADA" || estado === "CONFIRMADA";
}

export function minutosDesdeMedianoche(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** "YYYY-MM-DDTHH:MM" (formato de Cita.fechaHora). */
export function esFechaHoraValida(fechaHora: unknown): fechaHora is string {
  if (typeof fechaHora !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fechaHora)) return false;
  const [f, h] = fechaHora.split("T");
  const d = new Date(`${f}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== f) return false;
  const [hh, mm] = h.split(":").map(Number);
  return hh < 24 && mm < 60;
}

/** true si fechaHora ("YYYY-MM-DDTHH:MM", hora de Costa Rica) es anterior al minuto actual en Costa Rica. */
export function fechaHoraEsPasada(fechaHora: string, ahora: Date = new Date()): boolean {
  return fechaHora.slice(0, 16) < fechaHoraCR(ahora).slice(0, 16);
}

/** "YYYY-MM-DD" que existe en el calendario (no acepta 2026-02-30 ni otros formatos). */
export function esFechaValida(fecha: unknown): fecha is string {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

const MAX_CORREO = 254;

/** Formato razonable de correo: algo@dominio.tld, sin espacios. */
export function esCorreoValido(correo: unknown): correo is string {
  if (typeof correo !== "string") return false;
  const c = correo.trim();
  return c.length <= MAX_CORREO && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(c);
}

/** Teléfono con 8 a 15 dígitos; admite +, espacios, guiones y paréntesis como separadores. */
export function esTelefonoValido(telefono: unknown): telefono is string {
  if (typeof telefono !== "string") return false;
  const t = telefono.trim();
  if (!/^\+?[\d\s\-()]+$/.test(t)) return false;
  const digitos = t.replace(/\D/g, "").length;
  return digitos >= 8 && digitos <= 15;
}

/** Fecha de nacimiento: fecha real, no futura (respecto del día actual en Costa Rica). */
export function esFechaNacimientoValida(fecha: unknown, ahora: Date = new Date()): fecha is string {
  return esFechaValida(fecha) && fecha <= fechaCR(ahora);
}

/**
 * "YYYY-MM-DDTHH:MM" de Costa Rica (reloj de pared) como minutos absolutos: así dos instantes expresados en
 * hora de Costa Rica se pueden restar sin pasar por husos horarios.
 */
function aMinutosAbsolutos(fechaHora: string): number {
  return Date.parse(`${fechaHora.slice(0, 16)}:00Z`) / 60000;
}

/**
 * Valida que la cita en línea caiga dentro de la ventana de reserva de la clínica: con al menos
 * `anticipacionMinMinutos` de anticipación y a no más de `diasMaxAdelanto` días. Devuelve el error en
 * español o null si es válida. `fechaHora` es "YYYY-MM-DDTHH:MM" en hora de Costa Rica.
 */
export function errorVentanaReserva(
  fechaHora: string,
  opciones: { anticipacionMinMinutos: number; diasMaxAdelanto: number },
  ahora: Date = new Date()
): string | null {
  const ahoraCR = fechaHoraCR(ahora).slice(0, 16);
  if (aMinutosAbsolutos(fechaHora) < aMinutosAbsolutos(ahoraCR) + opciones.anticipacionMinMinutos) {
    return opciones.anticipacionMinMinutos > 0
      ? `Las reservas en línea requieren al menos ${opciones.anticipacionMinMinutos} minutos de anticipación. Elija otro horario.`
      : "No se puede agendar una cita en una fecha y hora pasada.";
  }
  if (fechaHora.slice(0, 10) > sumarDiasCR(fechaCR(ahora), opciones.diasMaxAdelanto)) {
    return `Solo se puede reservar con hasta ${opciones.diasMaxAdelanto} días de adelanto. Elija una fecha más cercana.`;
  }
  return null;
}

export interface CitaOcupacion {
  id?: number;
  fechaHora: string;
  duracionMinutos: number;
  tipoVisita: string;
  tiempoTrasladoMinutos: number | null;
  estadoCita?: string;
}

/**
 * true si el intervalo candidato [inicio, inicio+duracion) choca con alguna cita del profesional.
 * Las citas CANCELADAS no ocupan agenda. Las citas a domicilio reservan además su tiempo de
 * traslado antes y después. `excluirId` omite la propia cita al editarla.
 */
export function haySolapeConCitas(params: {
  candidatoInicioMin: number;
  duracionMin: number;
  fecha: string;
  citasDelDia: CitaOcupacion[];
  excluirId?: number | null;
}): boolean {
  const { candidatoInicioMin, duracionMin, fecha, citasDelDia, excluirId } = params;
  const candidatoFinMin = candidatoInicioMin + duracionMin;
  for (const c of citasDelDia) {
    if (c.estadoCita === "CANCELADA") continue;
    if (excluirId != null && c.id === excluirId) continue;
    const [citaFecha, citaHora] = c.fechaHora.split("T");
    if (citaFecha !== fecha || !citaHora) continue;
    const citaInicioMin = minutosDesdeMedianoche(citaHora);
    const padding = c.tipoVisita === "DOMICILIO" ? (c.tiempoTrasladoMinutos || 0) : 0;
    const ocupadoInicio = citaInicioMin - padding;
    const ocupadoFin = citaInicioMin + c.duracionMinutos + padding;
    if (candidatoInicioMin < ocupadoFin && candidatoFinMin > ocupadoInicio) return true;
  }
  return false;
}

/**
 * true si el intervalo [inicio, inicio+duracion) del día `fecha` choca con algún bloqueo de agenda
 * (se compara el rango completo, no solo la hora de inicio).
 */
export function haySolapeConBloqueos(params: {
  candidatoInicioMin: number;
  duracionMin: number;
  fecha: string;
  bloqueos: RangoBloqueo[];
}): boolean {
  const { candidatoInicioMin, duracionMin, fecha, bloqueos } = params;
  return bloqueos.some(b => bloqueoSolapa(b, fecha, candidatoInicioMin, candidatoInicioMin + duracionMin));
}

/**
 * true si el paciente ya tiene otra cita activa (PROGRAMADA/CONFIRMADA) que se solapa en el tiempo con
 * [inicio, inicio+duracion), con cualquier profesional. No cuenta el traslado de las visitas a domicilio.
 * `excluirId` omite la propia cita al editarla.
 */
export function haySolapeCitaPaciente(params: {
  candidatoInicioMin: number;
  duracionMin: number;
  fecha: string;
  citasDelPaciente: CitaOcupacion[];
  excluirId?: number | null;
}): boolean {
  const { citasDelPaciente, ...resto } = params;
  const activas = citasDelPaciente
    .filter(c => esEstadoActivo(String(c.estadoCita ?? "")))
    .map(c => ({ ...c, tiempoTrasladoMinutos: 0 }));
  return haySolapeConCitas({ ...resto, citasDelDia: activas });
}

export function slotLibre(params: {
  candidatoInicioMin: number;
  duracionMin: number;
  citasDelDia: CitaOcupacion[];
  bloqueosDelDia: CalendarBlock[];
  fecha: string;
  horaCandidato: string;
  tramos: Array<{ abre: string; cierra: string }>;
}): boolean {
  const { candidatoInicioMin, duracionMin, citasDelDia, bloqueosDelDia, fecha, tramos } = params;
  const candidatoFinMin = candidatoInicioMin + duracionMin;

  // generarSlotsCandidatos() solo genera horas de INICIO anteriores al cierre — no garantiza
  // que la cita quepa completa antes de cerrar. Con horario fraccionado, la cita completa debe
  // caber dentro de UN solo tramo (esto cubre también el límite inferior: no antes de abrir).
  const cabeEnUnTramo = tramos.some(t =>
    candidatoInicioMin >= minutosDesdeMedianoche(t.abre) && candidatoFinMin <= minutosDesdeMedianoche(t.cierra)
  );
  if (!cabeEnUnTramo) return false;

  if (haySolapeConBloqueos({ candidatoInicioMin, duracionMin, fecha, bloqueos: bloqueosDelDia })) return false;

  return !haySolapeConCitas({ candidatoInicioMin, duracionMin, fecha, citasDelDia });
}

export const MAX_DIRECCION_DOMICILIO = 255;
export const MAX_DOMICILIO_DETALLES = 500;

export interface DatosDomicilio {
  direccionDomicilio: string;
  pacienteLat: number;
  pacienteLng: number;
  domicilioDetalles: string | null;
}

export type ResultadoDatosDomicilio = { ok: true; datos: DatosDomicilio } | { ok: false; error: string };

function coordenadaNumerica(valor: unknown): number | null {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "string" && valor.trim() !== "") {
    const n = Number(valor.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Valida y normaliza los datos de una visita a domicilio: punto de referencia (texto de Google +
 * coordenadas) y detalles adicionales de la ubicación. Devuelve el error en español (trato de usted).
 */
export function validarDatosDomicilio(
  entrada: { direccionDomicilio?: unknown; pacienteLat?: unknown; pacienteLng?: unknown; domicilioDetalles?: unknown },
  opciones: { exigirDetalles: boolean }
): ResultadoDatosDomicilio {
  const direccion = typeof entrada.direccionDomicilio === "string" ? entrada.direccionDomicilio.trim() : "";
  if (!direccion) return { ok: false, error: "Indique el punto de referencia de la visita a domicilio." };
  if (direccion.length > MAX_DIRECCION_DOMICILIO) {
    return { ok: false, error: `El punto de referencia no puede superar ${MAX_DIRECCION_DOMICILIO} caracteres.` };
  }

  const lat = coordenadaNumerica(entrada.pacienteLat);
  const lng = coordenadaNumerica(entrada.pacienteLng);
  if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { ok: false, error: "Busque y seleccione el punto de referencia en el buscador de Google para ubicar la visita." };
  }

  const detalles = typeof entrada.domicilioDetalles === "string" ? entrada.domicilioDetalles.trim() : "";
  if (detalles.length > MAX_DOMICILIO_DETALLES) {
    return { ok: false, error: `Los detalles adicionales de la ubicación no pueden superar ${MAX_DOMICILIO_DETALLES} caracteres.` };
  }
  if (!detalles && opciones.exigirDetalles) {
    return { ok: false, error: "Indique los detalles adicionales de la ubicación (señas, color de la casa, piso…)." };
  }

  return {
    ok: true,
    datos: { direccionDomicilio: direccion, pacienteLat: lat, pacienteLng: lng, domicilioDetalles: detalles || null },
  };
}

export type ResultadoEspecialidadCita = { ok: true; especialidad: string | null } | { ok: false; error: string };

/**
 * Valida la especialidad de una cita en una clínica con varias especialidades y devuelve la que debe
 * guardarse. Con 0 o 1 especialidades en la clínica se ignora todo y la cita queda sin especialidad (null).
 * `elegida` es la que indicó quien agenda (puede faltar); las del profesional y del servicio son null
 * cuando atienden/aplican a todas.
 */
export function validarEspecialidadCita(params: {
  lista: string[] | null | undefined;
  elegida?: unknown;
  especialidadProfesional?: string | null;
  especialidadServicio?: string | null;
}): ResultadoEspecialidadCita {
  const { lista } = params;
  if (!hayVariasEspecialidades(lista)) return { ok: true, especialidad: null };

  const elegida = normalizarEspecialidad(params.elegida);
  const delProfesional = normalizarEspecialidad(params.especialidadProfesional);
  const delServicio = normalizarEspecialidad(params.especialidadServicio);

  if (elegida) {
    if (!(lista as string[]).includes(elegida)) {
      return { ok: false, error: "La especialidad seleccionada no existe en esta clínica." };
    }
    if (!profesionalAtiende(delProfesional, elegida)) {
      return { ok: false, error: `El profesional seleccionado no atiende ${elegida}.` };
    }
    if (!servicioDeEspecialidad(delServicio, elegida)) {
      return { ok: false, error: `El servicio seleccionado no corresponde a ${elegida}.` };
    }
  }
  if (delProfesional && delServicio && delProfesional !== delServicio) {
    return { ok: false, error: `El profesional seleccionado no atiende ${delServicio}.` };
  }

  return { ok: true, especialidad: especialidadDeCita({ elegida, servicio: delServicio, profesional: delProfesional }) };
}

/**
 * Valida el cambio de estado de una cita. Devuelve el mensaje de error (en español) o null si es
 * válido. `anterior` es null al crear la cita.
 */
export function validarTransicionEstado(
  anterior: EstadoCita | null,
  nuevo: EstadoCita,
  opciones: { facturada?: boolean } = {}
): string | null {
  if (anterior === nuevo) return null;
  if (anterior === "CANCELADA" && nuevo === "COMPLETADA") {
    return "Una cita cancelada no puede pasar directamente a completada. Reprográmela primero.";
  }
  if (anterior === "COMPLETADA" && nuevo === "CANCELADA" && opciones.facturada) {
    return "No se puede cancelar una cita completada que ya fue facturada.";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Autogestión de la cita por el paciente (cancelar y reprogramar desde el enlace de gestión)
// ---------------------------------------------------------------------------

export type ConfigAutogestion = Pick<ConfigReserva,
  "permiteCancelarPaciente" | "permiteReprogramarPaciente" | "cancelacionMinHoras" | "reprogramacionMinHoras" | "maxReprogramaciones">;

/** Minutos que faltan para la cita (negativo si ya pasó), ambos instantes en hora de Costa Rica. */
export function minutosHastaCita(fechaHora: string, ahora: Date = new Date()): number {
  return aMinutosAbsolutos(fechaHora) - aMinutosAbsolutos(fechaHoraCR(ahora));
}

function textoHoras(horas: number): string {
  return horas === 1 ? "1 hora" : `${horas} horas`;
}

/**
 * Plazo mínimo para que el paciente cancele o reprograme: la cita debe empezar dentro de `minHoras` horas o más
 * (justo en el límite todavía se permite). Devuelve el error en español o null si está a tiempo.
 */
export function errorPlazoAutogestion(
  fechaHora: string,
  minHoras: number,
  accion: "cancelar" | "reprogramar",
  ahora: Date = new Date()
): string | null {
  const minutos = minutosHastaCita(fechaHora, ahora);
  if (minutos < 0) return "La cita ya pasó.";
  if (minutos < minHoras * 60) {
    return `Solo se puede ${accion} la cita con al menos ${textoHoras(minHoras)} de anticipación. Comuníquese con la clínica.`;
  }
  return null;
}

export interface EvaluacionAutogestion {
  puedeCancelar: boolean;
  motivoNoCancelar: string | null;
  puedeReprogramar: boolean;
  motivoNoReprogramar: string | null;
  puedeReprogramarDesdeCancelada: boolean;
  motivoNoReprogramarDesdeCancelada: string | null;
}

/**
 * Qué puede hacer el paciente con su cita según el estado, el plazo, el máximo de reprogramaciones y lo que la
 * clínica permite. Cada acción trae el motivo legible cuando no está disponible.
 *  - cancelar / reprogramar: solo citas activas (PROGRAMADA/CONFIRMADA).
 *  - reprogramarDesdeCancelada: citas CANCELADA o NO_ASISTIO que aún no originaron una cita nueva.
 */
export function evaluarAutogestionCita(params: {
  estadoCita: string;
  fechaHora: string;
  reprogramaciones: number;
  tieneCitaDerivada: boolean;
  config: ConfigAutogestion;
  ahora?: Date;
}): EvaluacionAutogestion {
  const { estadoCita, fechaHora, tieneCitaDerivada, config } = params;
  const ahora = params.ahora ?? new Date();
  const reprogramaciones = Number.isFinite(params.reprogramaciones) ? params.reprogramaciones : 0;
  const activa = esEstadoActivo(estadoCita);
  const permiteCancelar = Number(config.permiteCancelarPaciente) === 1;
  const permiteReprogramar = Number(config.permiteReprogramarPaciente) === 1;

  let motivoNoCancelar: string | null = null;
  if (!activa) {
    motivoNoCancelar = estadoCita === "CANCELADA" ? "La cita ya está cancelada." : "Esta cita ya no se puede cancelar.";
  } else if (!permiteCancelar) {
    motivoNoCancelar = "La clínica no permite cancelar citas en línea. Comuníquese con la clínica.";
  } else {
    motivoNoCancelar = errorPlazoAutogestion(fechaHora, config.cancelacionMinHoras, "cancelar", ahora);
  }

  let motivoNoReprogramar: string | null = null;
  if (!activa) {
    motivoNoReprogramar = "Esta cita ya no está activa.";
  } else if (!permiteReprogramar || config.maxReprogramaciones < 1) {
    motivoNoReprogramar = "La clínica no permite reprogramar citas en línea. Comuníquese con la clínica.";
  } else if (reprogramaciones >= config.maxReprogramaciones) {
    motivoNoReprogramar = `Esta cita ya se reprogramó el máximo de veces permitido (${config.maxReprogramaciones}). Comuníquese con la clínica.`;
  } else {
    motivoNoReprogramar = errorPlazoAutogestion(fechaHora, config.reprogramacionMinHoras, "reprogramar", ahora);
  }

  let motivoNoReprogramarDesdeCancelada: string | null = null;
  if (estadoCita !== "CANCELADA" && estadoCita !== "NO_ASISTIO") {
    motivoNoReprogramarDesdeCancelada = "Esta cita no está cancelada.";
  } else if (!permiteReprogramar) {
    motivoNoReprogramarDesdeCancelada = "La clínica no permite reprogramar citas en línea. Comuníquese con la clínica.";
  } else if (tieneCitaDerivada) {
    motivoNoReprogramarDesdeCancelada = "Esta cita ya se reprogramó: use el enlace de la cita nueva.";
  }

  return {
    puedeCancelar: motivoNoCancelar === null,
    motivoNoCancelar,
    puedeReprogramar: motivoNoReprogramar === null,
    motivoNoReprogramar,
    puedeReprogramarDesdeCancelada: motivoNoReprogramarDesdeCancelada === null,
    motivoNoReprogramarDesdeCancelada,
  };
}

export type AccionHistorialCita = "CREADA" | "REPROGRAMADA" | "CANCELADA" | "ESTADO" | "REPROGRAMADA_DESDE_CANCELADA";

interface DatosCambioCita {
  estadoCita: string;
  fechaHora: string;
  idUsuarioNutricionista: number;
}

/**
 * Qué línea del historial corresponde a un guardado de la cita y si suma al contador de reprogramaciones.
 * `anterior` es null al crear la cita; `desdeCancelada` marca la cita nueva que nace de una cancelada.
 *  - Mover una cita activa a otra fecha/hora o profesional que sigue activa: REPROGRAMADA y cuenta (una sola línea
 *    aunque el estado cambie a la vez, p. ej. CONFIRMADA a PROGRAMADA por la regla de la clínica).
 *  - Otro cambio de estado: CANCELADA o ESTADO. Cambiar solo fecha/profesional de una cita cerrada: REPROGRAMADA sin contar.
 *  - Sin cambios relevantes (p. ej. solo notas): accion = null, no se registra nada.
 */
export function accionHistorialDeCambio(params: {
  anterior: DatosCambioCita | null;
  nuevo: DatosCambioCita;
  desdeCancelada?: boolean;
}): { accion: AccionHistorialCita | null; cuentaReprogramacion: boolean } {
  const { anterior, nuevo } = params;
  if (!anterior) return { accion: params.desdeCancelada ? "REPROGRAMADA_DESDE_CANCELADA" : "CREADA", cuentaReprogramacion: false };
  const cambiaSlot = String(anterior.fechaHora).slice(0, 16) !== String(nuevo.fechaHora).slice(0, 16)
    || Number(anterior.idUsuarioNutricionista) !== Number(nuevo.idUsuarioNutricionista);
  if (cambiaSlot && esEstadoActivo(anterior.estadoCita) && esEstadoActivo(nuevo.estadoCita)) {
    return { accion: "REPROGRAMADA", cuentaReprogramacion: true };
  }
  if (anterior.estadoCita !== nuevo.estadoCita) {
    return { accion: nuevo.estadoCita === "CANCELADA" ? "CANCELADA" : "ESTADO", cuentaReprogramacion: false };
  }
  if (cambiaSlot) return { accion: "REPROGRAMADA", cuentaReprogramacion: false };
  return { accion: null, cuentaReprogramacion: false };
}

/** Longitud de un texto sin espacios sobrantes; el motivo de cancelación es obligatorio y de hasta `max` caracteres. */
export function validarMotivoCancelacion(motivo: unknown, max = 500): { ok: true; motivo: string } | { ok: false; error: string } {
  const texto = typeof motivo === "string" ? motivo.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
  if (!texto) return { ok: false, error: "Indique el motivo de la cancelación." };
  if (texto.length > max) return { ok: false, error: `El motivo no puede superar ${max} caracteres.` };
  return { ok: true, motivo: texto };
}

/** true si el token de gestión tiene el formato esperado (64 hex en minúscula); se valida antes de consultar. */
export function esTokenGestionValido(token: unknown): token is string {
  return typeof token === "string" && /^[0-9a-f]{64}$/.test(token);
}
