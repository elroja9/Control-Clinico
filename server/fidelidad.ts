// Programa de fidelidad tipo tarjeta de sellos: lógica PURA (sin base de datos ni red), testeable.
// server/fidelidadRutas.ts ejecuta los planes que arma este módulo dentro de transacciones.
//
// Reglas (decididas con el usuario):
//  - Un sello se suma al FACTURAR: por cada factura vigente, sellos = suma de las cantidades de las
//    líneas cuyo servicio cuenta para el programa.
//  - Al llegar a sellosRequeridos la tarjeta pasa a COMPLETA y los sellos sobrantes inician una tarjeta
//    ACTIVA nueva. Una tarjeta COMPLETA espera el canje (la sesión gratis).
//  - Si la factura se anula, el sello se revierte (ver planificarReverso).
//  - El vencimiento es perezoso: venceEn = iniciadaEn + vigenciaMeses; se detecta al consultar o al sumar.
//    Solo vence una tarjeta ACTIVA: una COMPLETA ya ganó su sesión gratis y no se pierde por tiempo.
//
// Nada de lo que decide el negocio (sellos requeridos, vigencia, servicios, colores) está fijo aquí:
// todo llega en el programa que guarda cada clínica. Los LIMITES_PROGRAMA solo protegen el tamaño de las
// columnas y evitan valores absurdos.

export const ESTADOS_TARJETA = ["ACTIVA", "COMPLETA", "CANJEADA", "VENCIDA", "ANULADA"] as const;
export type EstadoTarjeta = (typeof ESTADOS_TARJETA)[number];

export const TIPOS_MOVIMIENTO = ["SELLO", "REVERSO", "CANJE", "AJUSTE", "VENCIMIENTO"] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const TIPOS_TARJETA_COMPANIA = ["WEB", "WEB_WALLET"] as const;
export type TipoTarjetaCompania = (typeof TIPOS_TARJETA_COMPANIA)[number];

/** Estados en los que la tarjeta todavía acumula o espera canje. */
export const ESTADOS_ABIERTOS: readonly EstadoTarjeta[] = ["ACTIVA", "COMPLETA"];

/** Límites técnicos (tamaño de columna y cordura de la entrada), no reglas de negocio. */
export const LIMITES_PROGRAMA = {
  nombreMax: 100,
  descripcionMax: 255,
  motivoMax: 255,
  sellosMaximos: 100,
  vigenciaMesesMaxima: 120
} as const;

export interface ProgramaFidelidad {
  id: number;
  idCompania: number;
  nombre: string;
  descripcion: string | null;
  sellosRequeridos: number;
  idServicioPremio: number;
  /** null = la tarjeta no vence. */
  vigenciaMeses: number | null;
  colorFondo: string | null;
  colorTexto: string | null;
  activo: boolean;
  /** Servicios que suman sellos. */
  idsServicios: number[];
}

export interface TarjetaFidelidad {
  id: number;
  idPrograma: number;
  idPaciente: number;
  sellos: number;
  estado: EstadoTarjeta;
  iniciadaEn: Date;
  completadaEn: Date | null;
  canjeadaEn: Date | null;
  venceEn: Date | null;
}

/** Tarjeta que todavía no existe en la base (se inserta al ejecutar el plan). */
export interface TarjetaNueva {
  sellos: number;
  estado: EstadoTarjeta;
  iniciadaEn: Date;
  completadaEn: Date | null;
  venceEn: Date | null;
}

/** Un asiento del libro de movimientos que hay que insertar. Destino: tarjeta existente (idTarjeta) o nueva (indiceNueva). */
export interface MovimientoPlan {
  idTarjeta: number | null;
  indiceNueva: number | null;
  tipo: TipoMovimiento;
  cantidad: number;
  motivo: string | null;
}

// ---------------------------------------------------------------------------------------------------
// Validación del programa
// ---------------------------------------------------------------------------------------------------

export interface EntradaPrograma {
  nombre: string;
  descripcion: string | null;
  sellosRequeridos: number;
  idServicioPremio: number;
  vigenciaMeses: number | null;
  colorFondo: string | null;
  colorTexto: string | null;
  activo: boolean;
  idsServicios: number[];
}

// Sin unión discriminada: el proyecto no usa strictNullChecks y ahí `if (!r.ok)` no estrecha el tipo.
// ok = true trae `valor`; ok = false trae `errores`.
export interface ResultadoValidacionPrograma {
  ok: boolean;
  valor?: EntradaPrograma;
  errores?: string[];
}

const COLOR_HEX = /^#[0-9a-fA-F]{6}$/;

function enteroPositivo(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}

function textoOpcional(v: unknown): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  return t === "" ? null : t;
}

/** Valida y normaliza el cuerpo de crear/editar un programa. No consulta la base: que los servicios
 * sean de la empresa y de tipo SERVICIO lo verifica la ruta. */
export function validarPrograma(entrada: unknown): ResultadoValidacionPrograma {
  const e = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const errores: string[] = [];

  const nombre = textoOpcional(e.nombre);
  if (!nombre) errores.push("Indique el nombre del programa.");
  else if (nombre.length > LIMITES_PROGRAMA.nombreMax) errores.push(`El nombre no puede pasar de ${LIMITES_PROGRAMA.nombreMax} caracteres.`);

  const descripcion = textoOpcional(e.descripcion);
  if (descripcion && descripcion.length > LIMITES_PROGRAMA.descripcionMax) {
    errores.push(`La descripción no puede pasar de ${LIMITES_PROGRAMA.descripcionMax} caracteres.`);
  }

  const sellosRequeridos = enteroPositivo(e.sellosRequeridos);
  if (sellosRequeridos == null || sellosRequeridos < 2) errores.push("Los sellos requeridos deben ser un número entero de 2 o más.");
  else if (sellosRequeridos > LIMITES_PROGRAMA.sellosMaximos) errores.push(`Los sellos requeridos no pueden pasar de ${LIMITES_PROGRAMA.sellosMaximos}.`);

  const idServicioPremio = enteroPositivo(e.idServicioPremio);
  if (idServicioPremio == null) errores.push("Elija el servicio que se regala al completar la tarjeta.");

  let vigenciaMeses: number | null = null;
  if (e.vigenciaMeses != null && String(e.vigenciaMeses).trim() !== "") {
    vigenciaMeses = enteroPositivo(e.vigenciaMeses);
    if (vigenciaMeses == null) errores.push("La vigencia debe ser un número entero de meses mayor que cero (o déjela vacía para que no venza).");
    else if (vigenciaMeses > LIMITES_PROGRAMA.vigenciaMesesMaxima) errores.push(`La vigencia no puede pasar de ${LIMITES_PROGRAMA.vigenciaMesesMaxima} meses.`);
  }

  const colorFondo = textoOpcional(e.colorFondo);
  if (colorFondo && !COLOR_HEX.test(colorFondo)) errores.push("El color de fondo debe tener el formato #RRGGBB.");
  const colorTexto = textoOpcional(e.colorTexto);
  if (colorTexto && !COLOR_HEX.test(colorTexto)) errores.push("El color del texto debe tener el formato #RRGGBB.");

  const idsCrudos = Array.isArray(e.idsServicios) ? e.idsServicios : [];
  const idsServicios: number[] = [];
  for (const crudo of idsCrudos) {
    const id = enteroPositivo(crudo);
    if (id == null) {
      errores.push("La lista de servicios que suman sellos no es válida.");
      break;
    }
    if (!idsServicios.includes(id)) idsServicios.push(id);
  }
  if (idsServicios.length === 0 && !errores.some(m => m.startsWith("La lista de servicios"))) {
    errores.push("Elija al menos un servicio que sume sellos.");
  }

  if (errores.length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      nombre: nombre!,
      descripcion,
      sellosRequeridos: sellosRequeridos!,
      idServicioPremio: idServicioPremio!,
      vigenciaMeses,
      colorFondo: colorFondo ? colorFondo.toLowerCase() : null,
      colorTexto: colorTexto ? colorTexto.toLowerCase() : null,
      activo: e.activo === undefined ? true : e.activo === true || e.activo === 1 || e.activo === "1",
      idsServicios
    }
  };
}

// ---------------------------------------------------------------------------------------------------
// Sellos de una factura
// ---------------------------------------------------------------------------------------------------

export interface LineaFacturada {
  idServicio?: number | null;
  cantidad: number | string;
}

/** Sellos que otorga una factura: suma de cantidades de las líneas cuyo servicio cuenta para el programa.
 * Las cantidades llegan como decimal(10,2); solo cuentan los sellos completos (se redondea hacia abajo el total). */
export function sellosDeFactura(lineas: readonly LineaFacturada[], idsServiciosDelPrograma: Iterable<number>): number {
  const cuentan = new Set(idsServiciosDelPrograma);
  let total = 0;
  for (const l of lineas) {
    if (l.idServicio == null || !cuentan.has(Number(l.idServicio))) continue;
    const cantidad = Number(l.cantidad);
    if (Number.isFinite(cantidad) && cantidad > 0) total += cantidad;
  }
  return Math.floor(total + 1e-9);
}

// ---------------------------------------------------------------------------------------------------
// Vencimiento
// ---------------------------------------------------------------------------------------------------

/** Suma meses calendario (el 31 de enero + 1 mes = 28/29 de febrero, no marzo). Usa UTC. */
export function sumarMeses(fecha: Date, meses: number): Date {
  const r = new Date(fecha.getTime());
  const diaOriginal = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + meses);
  const ultimoDia = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(diaOriginal, ultimoDia));
  return r;
}

/** venceEn = inicio + vigenciaMeses; null si el programa no vence. */
export function calcularVencimiento(inicio: Date, vigenciaMeses: number | null): Date | null {
  return vigenciaMeses == null ? null : sumarMeses(inicio, vigenciaMeses);
}

export function tarjetaNueva(programa: Pick<ProgramaFidelidad, "vigenciaMeses">, ahora: Date): TarjetaNueva {
  return { sellos: 0, estado: "ACTIVA", iniciadaEn: ahora, completadaEn: null, venceEn: calcularVencimiento(ahora, programa.vigenciaMeses) };
}

export function estaVencida(t: Pick<TarjetaFidelidad, "estado" | "venceEn">, ahora: Date): boolean {
  return t.estado === "ACTIVA" && t.venceEn != null && t.venceEn.getTime() <= ahora.getTime();
}

export interface PlanVencimiento {
  tarjeta: TarjetaFidelidad;
  movimiento: MovimientoPlan;
}

/** Si la tarjeta ACTIVA ya venció: la pasa a VENCIDA y deja el asiento que descuenta sus sellos (null si no vence). */
export function planificarVencimiento(t: TarjetaFidelidad, ahora: Date): PlanVencimiento | null {
  if (!estaVencida(t, ahora)) return null;
  return {
    tarjeta: { ...t, estado: "VENCIDA" },
    movimiento: {
      idTarjeta: t.id, indiceNueva: null, tipo: "VENCIMIENTO", cantidad: 0 - t.sellos,
      motivo: `La tarjeta venció el ${t.venceEn!.toISOString().slice(0, 10)}.`
    }
  };
}

// ---------------------------------------------------------------------------------------------------
// Sumar sellos (con desborde)
// ---------------------------------------------------------------------------------------------------

export interface AsignacionSellos {
  idTarjeta: number | null;
  indiceNueva: number | null;
  sellos: number;
}

export interface PlanSumarSellos {
  /** La tarjeta ACTIVA recibida, ya modificada (null si no recibió sellos). */
  actualizada: TarjetaFidelidad | null;
  /** Tarjetas ACTIVA/COMPLETA que hay que insertar, en orden. */
  nuevas: TarjetaNueva[];
  /** Cuántos sellos recibió cada tarjeta (genera un movimiento SELLO por cada una). */
  asignaciones: AsignacionSellos[];
}

/**
 * Reparte `cantidad` sellos. `tarjetaActiva` es la tarjeta ACTIVA vigente del paciente en el programa
 * (null si no tiene: una COMPLETA espera su canje y no recibe sellos). Al llegar a sellosRequeridos la
 * tarjeta pasa a COMPLETA y lo que sobre inicia tarjetas nuevas.
 */
export function planificarSumarSellos(
  programa: Pick<ProgramaFidelidad, "sellosRequeridos" | "vigenciaMeses">,
  tarjetaActiva: TarjetaFidelidad | null,
  cantidad: number,
  ahora: Date
): PlanSumarSellos {
  const plan: PlanSumarSellos = { actualizada: null, nuevas: [], asignaciones: [] };
  let restante = Math.floor(cantidad);
  if (!Number.isFinite(restante) || restante <= 0) return plan;
  const requeridos = programa.sellosRequeridos;

  if (tarjetaActiva && tarjetaActiva.estado === "ACTIVA" && tarjetaActiva.sellos < requeridos) {
    const suma = Math.min(restante, requeridos - tarjetaActiva.sellos);
    const sellos = tarjetaActiva.sellos + suma;
    const completa = sellos >= requeridos;
    plan.actualizada = { ...tarjetaActiva, sellos, estado: completa ? "COMPLETA" : "ACTIVA", completadaEn: completa ? ahora : tarjetaActiva.completadaEn };
    plan.asignaciones.push({ idTarjeta: tarjetaActiva.id, indiceNueva: null, sellos: suma });
    restante -= suma;
  }

  while (restante > 0) {
    const suma = Math.min(restante, requeridos);
    const base = tarjetaNueva(programa, ahora);
    const completa = suma >= requeridos;
    plan.nuevas.push({ ...base, sellos: suma, estado: completa ? "COMPLETA" : "ACTIVA", completadaEn: completa ? ahora : null });
    plan.asignaciones.push({ idTarjeta: null, indiceNueva: plan.nuevas.length - 1, sellos: suma });
    restante -= suma;
  }
  return plan;
}

// ---------------------------------------------------------------------------------------------------
// Reverso (factura anulada)
// ---------------------------------------------------------------------------------------------------

export interface SelloAplicado {
  idTarjeta: number;
  /** Positiva: lo que ese movimiento SELLO sumó a la tarjeta. */
  cantidad: number;
}

export interface PlanReverso {
  /** Solo las tarjetas que cambiaron. */
  tarjetas: TarjetaFidelidad[];
  movimientos: MovimientoPlan[];
}

function copiar(t: TarjetaFidelidad): TarjetaFidelidad {
  return { ...t };
}

function cambio(a: TarjetaFidelidad, b: TarjetaFidelidad): boolean {
  return a.sellos !== b.sellos || a.estado !== b.estado || a.completadaEn?.getTime() !== b.completadaEn?.getTime();
}

/** Pasa una tarjeta abierta a su estado según los sellos que tiene (COMPLETA si llegó al tope, si no ACTIVA). */
function reclasificar(t: TarjetaFidelidad, requeridos: number, ahora: Date): void {
  if (!ESTADOS_ABIERTOS.includes(t.estado)) return;
  if (t.sellos >= requeridos) {
    if (t.estado !== "COMPLETA") { t.estado = "COMPLETA"; t.completadaEn = ahora; }
  } else if (t.estado === "COMPLETA") {
    t.estado = "ACTIVA";
    t.completadaEn = null;
  }
}

/**
 * Deja una sola tarjeta ACTIVA y las anteriores COMPLETAS: si al revertir un sello una tarjeta vieja quedó
 * incompleta mientras hay otra más nueva con sellos, los sellos se pasan de la nueva a la vieja (asientos AJUSTE).
 * Una tarjeta nueva que se queda sin sellos y tiene una anterior abierta se ANULA.
 */
function reacomodar(tarjetas: Map<number, TarjetaFidelidad>, requeridos: number, ahora: Date, motivo: string): MovimientoPlan[] {
  const movimientos: MovimientoPlan[] = [];
  const abiertas = [...tarjetas.values()].filter(t => ESTADOS_ABIERTOS.includes(t.estado)).sort((a, b) => a.id - b.id);
  for (let i = 0; i < abiertas.length; i++) {
    const destino = abiertas[i];
    if (destino.estado !== "ACTIVA") continue;
    for (let j = i + 1; j < abiertas.length && destino.sellos < requeridos; j++) {
      const origen = abiertas[j];
      if (!ESTADOS_ABIERTOS.includes(origen.estado) || origen.sellos <= 0) continue;
      const pasa = Math.min(origen.sellos, requeridos - destino.sellos);
      destino.sellos += pasa;
      origen.sellos -= pasa;
      movimientos.push({ idTarjeta: destino.id, indiceNueva: null, tipo: "AJUSTE", cantidad: pasa, motivo });
      movimientos.push({ idTarjeta: origen.id, indiceNueva: null, tipo: "AJUSTE", cantidad: -pasa, motivo });
      reclasificar(destino, requeridos, ahora);
      reclasificar(origen, requeridos, ahora);
    }
  }
  // Tarjetas posteriores vacías con una anterior abierta: sobran.
  for (let j = 1; j < abiertas.length; j++) {
    const t = abiertas[j];
    if (t.sellos === 0 && ESTADOS_ABIERTOS.includes(t.estado)) { t.estado = "ANULADA"; t.completadaEn = null; }
  }
  return movimientos;
}

/**
 * Plan para revertir los sellos de una factura anulada (o con nota de crédito total).
 * - Si la tarjeta del sello sigue ACTIVA o COMPLETA, se descuenta allí (y una COMPLETA vuelve a ACTIVA).
 * - Si ya fue CANJEADA (o venció/se anuló), se descuenta de la tarjeta ACTIVA vigente sin bajar de 0, y el
 *   faltante queda anotado en el motivo del movimiento.
 * `tarjetas` debe traer todas las tarjetas del paciente en el programa (al menos las abiertas y las del sello).
 * Se genera un REVERSO por tarjeta destino (aunque descuente 0, para que el reverso sea idempotente).
 */
export function planificarReverso(params: {
  programa: Pick<ProgramaFidelidad, "sellosRequeridos">;
  sellos: readonly SelloAplicado[];
  tarjetas: readonly TarjetaFidelidad[];
  ahora: Date;
  motivo: string;
}): PlanReverso {
  const { programa, ahora } = params;
  const requeridos = programa.sellosRequeridos;
  const original = new Map(params.tarjetas.map(t => [t.id, t]));
  const trabajo = new Map(params.tarjetas.map(t => [t.id, copiar(t)]));
  const porDestino = new Map<number, { cantidad: number; notas: string[] }>();

  const registrar = (idDestino: number, cantidad: number, nota: string | null) => {
    const e = porDestino.get(idDestino) ?? { cantidad: 0, notas: [] };
    e.cantidad += cantidad;
    if (nota) e.notas.push(nota);
    porDestino.set(idDestino, e);
  };
  const vigente = () => [...trabajo.values()].filter(t => t.estado === "ACTIVA").sort((a, b) => b.id - a.id)[0] ?? null;

  const ordenados = [...params.sellos].filter(s => s.cantidad > 0).sort((a, b) => b.idTarjeta - a.idTarjeta);
  for (const s of ordenados) {
    const propia = trabajo.get(s.idTarjeta);
    if (propia && ESTADOS_ABIERTOS.includes(propia.estado)) {
      const quita = Math.min(s.cantidad, propia.sellos);
      propia.sellos -= quita;
      reclasificar(propia, requeridos, ahora);
      registrar(propia.id, quita, quita < s.cantidad ? `Faltante: ${s.cantidad - quita} sello(s) ya descontados antes en la tarjeta ${propia.id}.` : null);
      continue;
    }
    const estadoPropia = propia ? propia.estado.toLowerCase() : "inexistente";
    const destino = vigente();
    const quita = destino ? Math.min(s.cantidad, destino.sellos) : 0;
    if (destino && quita > 0) { destino.sellos -= quita; reclasificar(destino, requeridos, ahora); }
    const faltante = s.cantidad - quita;
    const nota = faltante > 0
      ? `Faltante: ${faltante} sello(s) no se pudieron descontar; la tarjeta ${s.idTarjeta} está ${estadoPropia}.`
      : `Los sellos eran de la tarjeta ${s.idTarjeta} (${estadoPropia}).`;
    registrar(destino && quita > 0 ? destino.id : s.idTarjeta, quita, nota);
  }

  const movimientos: MovimientoPlan[] = [];
  for (const [idTarjeta, e] of porDestino) {
    movimientos.push({
      idTarjeta, indiceNueva: null, tipo: "REVERSO", cantidad: 0 - e.cantidad,
      motivo: [params.motivo, ...e.notas].filter(Boolean).join(" ").slice(0, LIMITES_PROGRAMA.motivoMax) || null
    });
  }
  movimientos.push(...reacomodar(trabajo, requeridos, ahora, `Reacomodo de sellos por el reverso: ${params.motivo}`.slice(0, LIMITES_PROGRAMA.motivoMax)));

  const tarjetas = [...trabajo.values()].filter(t => cambio(original.get(t.id)!, t));
  return { tarjetas, movimientos };
}

// ---------------------------------------------------------------------------------------------------
// Ajuste manual
// ---------------------------------------------------------------------------------------------------

// ok = true trae `tarjeta`; ok = false trae `error` (sin unión discriminada, ver ResultadoValidacionPrograma).
export interface ResultadoAjuste {
  ok: boolean;
  tarjeta?: TarjetaFidelidad;
  error?: string;
}

/** Suma o resta sellos a mano (solo Administrador). No deja bajar de 0 ni pasar de los sellos requeridos. */
export function planificarAjuste(
  programa: Pick<ProgramaFidelidad, "sellosRequeridos">,
  tarjeta: TarjetaFidelidad,
  cantidad: number,
  ahora: Date
): ResultadoAjuste {
  if (!Number.isInteger(cantidad) || cantidad === 0) return { ok: false, error: "La cantidad del ajuste debe ser un entero distinto de cero." };
  if (!ESTADOS_ABIERTOS.includes(tarjeta.estado)) return { ok: false, error: "Solo se pueden ajustar tarjetas activas o completas." };
  const sellos = tarjeta.sellos + cantidad;
  if (sellos < 0) return { ok: false, error: "El ajuste dejaría la tarjeta con sellos negativos." };
  if (sellos > programa.sellosRequeridos) return { ok: false, error: `El ajuste superaría los ${programa.sellosRequeridos} sellos de la tarjeta.` };
  const resultado = copiar(tarjeta);
  resultado.sellos = sellos;
  reclasificar(resultado, programa.sellosRequeridos, ahora);
  return { ok: true, tarjeta: resultado };
}

// ---------------------------------------------------------------------------------------------------
// Canje
// ---------------------------------------------------------------------------------------------------

export interface CitaParaCanje {
  idCompania: number;
  idPaciente: number;
  idServicio: number | null;
  estadoCita: string;
  idTarjetaFidelidadCanje: number | null;
}

export const ESTADOS_CITA_CANJEABLES: readonly string[] = ["PROGRAMADA", "CONFIRMADA", "COMPLETADA"];

/** Mensaje de error (en español) si la cita no admite el canje de esta tarjeta; null si todo está bien. */
export function errorDeCanje(params: {
  tarjeta: Pick<TarjetaFidelidad, "estado" | "idPaciente">;
  programa: Pick<ProgramaFidelidad, "idServicioPremio">;
  cita: CitaParaCanje;
  idCompania: number;
  tieneFacturaVigente: boolean;
}): string | null {
  const { tarjeta, programa, cita } = params;
  if (tarjeta.estado !== "COMPLETA") return "Solo se puede canjear una tarjeta completa.";
  if (cita.idCompania !== params.idCompania) return "Cita no encontrada.";
  if (cita.idPaciente !== tarjeta.idPaciente) return "La cita no es del mismo paciente de la tarjeta.";
  if (cita.idTarjetaFidelidadCanje != null) return "La cita ya está marcada como canje de fidelidad.";
  if (!ESTADOS_CITA_CANJEABLES.includes(cita.estadoCita)) return "La cita debe estar programada, confirmada o completada para canjear la sesión gratis.";
  if (params.tieneFacturaVigente) return "La cita ya tiene un comprobante vigente; no se puede canjear.";
  if (cita.idServicio !== programa.idServicioPremio) return "El servicio de la cita no es el servicio de premio del programa.";
  return null;
}

export interface PlanDeshacerCanje {
  tarjeta: TarjetaFidelidad;
  movimiento: MovimientoPlan;
}

/** Plan para deshacer el canje: la tarjeta CANJEADA vuelve a COMPLETA y se devuelven sus sellos con un AJUSTE. null si no está CANJEADA. */
export function planificarDeshacerCanje(t: TarjetaFidelidad): PlanDeshacerCanje | null {
  if (t.estado !== "CANJEADA") return null;
  return {
    tarjeta: { ...t, estado: "COMPLETA", canjeadaEn: null },
    movimiento: { idTarjeta: t.id, indiceNueva: null, tipo: "AJUSTE", cantidad: t.sellos, motivo: "Se deshizo el canje de la sesión gratis." }
  };
}

// ---------------------------------------------------------------------------------------------------
// Utilidades de presentación
// ---------------------------------------------------------------------------------------------------

/** Primer nombre para la tarjeta pública (no se expone el nombre completo del paciente). */
export function primerNombre(nombreCompleto: string | null | undefined): string {
  const t = (nombreCompleto ?? "").trim();
  return t === "" ? "" : t.split(/\s+/)[0];
}

const TOKEN_PUBLICO = /^[0-9a-f]{64}$/;

/** El token público son 32 bytes en hex minúsculas (64 caracteres). */
export function esTokenPublicoValido(valor: unknown): valor is string {
  return typeof valor === "string" && TOKEN_PUBLICO.test(valor);
}
