// Programa de fidelidad (tarjeta de sellos): acceso a la BD, funciones de servicio que server.ts llama dentro de
// su transacción de factura y rutas HTTP. La lógica pura (reglas de sellos, desborde, reverso, vencimiento,
// validaciones) vive en server/fidelidad.ts y está probada en server/fidelidad.test.ts.
//
// Convenciones:
//  - Todo se filtra por la empresa de la sesión (la única excepción es la configuración, que el administrador
//    de la plataforma puede consultar/cambiar para otra empresa).
//  - Las operaciones sobre sellos corren en transacción y toman primero un SELECT ... FOR UPDATE sobre la fila del
//    paciente (mutex por paciente) y luego sobre sus tarjetas: así dos facturas o un canje simultáneos no crean
//    dos tarjetas ACTIVAS ni cuentan sellos de más. El orden de bloqueo es siempre paciente -> tarjetas.
//  - Los errores que ve el usuario están en español y sin detalles internos.
//  - Modo sin base de datos: las rutas responden 503 con un mensaje claro (el programa necesita la BD).
//
// TODO(wallet): fidelidadTipoTarjeta = 'WEB_WALLET' (extra pagado, solo lo activa el administrador de la plataforma)
// solo guarda la bandera. La generación del pase .pkpass de Apple Wallet NO está implementada: hoy WEB_WALLET se
// comporta igual que WEB. Cuando exista, vivirá en un módulo aparte y se anunciará desde GET /api/fidelidad/configuracion.

import crypto from "crypto";
import type express from "express";
import type { Pool } from "mysql2/promise";
import { isSaasAdmin, type SessionPayload } from "./auth";
import { decryptSecret, encryptSecret } from "./crypto";
import { esCompaniaPlataforma } from "./companiaPlataforma";
import {
  LIMITES_PROGRAMA, TIPOS_TARJETA_COMPANIA, errorDeCanje, esTokenPublicoValido, estaVencida,
  planificarAjuste, planificarDeshacerCanje, planificarReverso, planificarSumarSellos, planificarVencimiento, primerNombre, sellosDeFactura,
  validarPrograma,
  type EstadoTarjeta, type LineaFacturada, type MovimientoPlan, type PlanSumarSellos, type ProgramaFidelidad,
  type TarjetaFidelidad, type TarjetaNueva, type TipoMovimiento
} from "./fidelidad";

// Conexión o pool de mysql2 (server.ts usa `connection: any` en sus transacciones).
type Conexion = any;
type Middleware = (req: express.Request, res: express.Response, next: express.NextFunction) => void;
type Rol = SessionPayload["rol"];

export interface DependenciasFidelidad {
  /** Pool de MySQL, o null si la app corre sin base de datos. */
  pool: () => Pool | null;
  requireAuth: Middleware;
  /** Límite de peticiones en memoria por clave (devuelve true si la clave ya excedió su cupo). server.ts pasa
   * la misma función del calendario público (excedeLimiteCalendario). */
  excedeLimite: (clave: string) => boolean;
  /** Reloj (para pruebas). */
  ahora?: () => Date;
}

export class ErrorFidelidad extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const MENSAJE_SIN_BD = "El programa de fidelidad requiere la base de datos y no está disponible en este modo.";
const MENSAJE_SIN_MIGRACION = "El programa de fidelidad aún no está instalado en la base de datos. Pida al administrador del sistema aplicar la migración.";

const esEsquemaFaltante = (err: any): boolean =>
  err?.errno === 1146 || err?.errno === 1054 || err?.code === "ER_NO_SUCH_TABLE" || err?.code === "ER_BAD_FIELD_ERROR";

const hashToken = (token: string): string => crypto.createHash("sha256").update(token).digest("hex");

// ---------------------------------------------------------------------------------------------------
// Filas <-> dominio
// ---------------------------------------------------------------------------------------------------

function aFecha(v: unknown): Date | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

function tarjetaDeFila(r: any): TarjetaFidelidad {
  return {
    id: Number(r.id), idPrograma: Number(r.idPrograma), idPaciente: Number(r.idPaciente), sellos: Number(r.sellos),
    estado: r.estado as EstadoTarjeta, iniciadaEn: aFecha(r.iniciadaEn) ?? new Date(0), completadaEn: aFecha(r.completadaEn),
    canjeadaEn: aFecha(r.canjeadaEn), venceEn: aFecha(r.venceEn)
  };
}

function programaDeFila(r: any, idsServicios: number[]): ProgramaFidelidad {
  return {
    id: Number(r.id), idCompania: Number(r.idCompania), nombre: r.nombre, descripcion: r.descripcion ?? null,
    sellosRequeridos: Number(r.sellosRequeridos), idServicioPremio: Number(r.idServicioPremio),
    vigenciaMeses: r.vigenciaMeses == null ? null : Number(r.vigenciaMeses),
    colorFondo: r.colorFondo ?? null, colorTexto: r.colorTexto ?? null, activo: Number(r.activo) === 1, idsServicios
  };
}

// ---------------------------------------------------------------------------------------------------
// Acceso a datos
// ---------------------------------------------------------------------------------------------------

/** Transacción propia (para las rutas). server.ts NO la usa: pasa su conexión a las funciones de servicio. */
async function enTransaccion<T>(pool: Pool, idUsuario: number | null, fn: (conn: Conexion) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Usuario de la bitácora de auditoría de los triggers (ver scripts/instalar-procedimientos.mjs).
    await conn.query("SET @usuario_app = ?", [idUsuario == null ? "sistema" : `usuario:${idUsuario}`]);
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/** Mutex por paciente: bloquea su fila. Devuelve false si el paciente no es de la empresa. */
async function bloquearPaciente(conn: Conexion, idCompania: number, idPaciente: number): Promise<boolean> {
  const [rows] = await conn.query("SELECT id_paciente FROM pacientes WHERE id_paciente = ? AND idCompania = ? FOR UPDATE", [idPaciente, idCompania]);
  return (rows as any[]).length > 0;
}

async function cargarServiciosDePrograma(conn: Conexion, idsPrograma: number[]): Promise<Map<number, number[]>> {
  const mapa = new Map<number, number[]>();
  if (idsPrograma.length === 0) return mapa;
  const [rows] = await conn.query("SELECT idPrograma, idServicio FROM fidelidad_programa_servicios WHERE idPrograma IN (?) ORDER BY idServicio", [idsPrograma]);
  for (const r of rows as any[]) {
    const lista = mapa.get(Number(r.idPrograma)) ?? [];
    lista.push(Number(r.idServicio));
    mapa.set(Number(r.idPrograma), lista);
  }
  return mapa;
}

async function cargarPrograma(conn: Conexion, idCompania: number, idPrograma: number, bloquear = false): Promise<ProgramaFidelidad | null> {
  const [rows] = await conn.query(`SELECT * FROM fidelidad_programas WHERE id = ? AND idCompania = ?${bloquear ? " FOR UPDATE" : ""}`, [idPrograma, idCompania]);
  const fila = (rows as any[])[0];
  if (!fila) return null;
  const servicios = await cargarServiciosDePrograma(conn, [idPrograma]);
  return programaDeFila(fila, servicios.get(idPrograma) ?? []);
}

async function cargarProgramasActivos(conn: Conexion, idCompania: number): Promise<ProgramaFidelidad[]> {
  const [rows] = await conn.query("SELECT * FROM fidelidad_programas WHERE idCompania = ? AND activo = 1 ORDER BY id", [idCompania]);
  const filas = rows as any[];
  const servicios = await cargarServiciosDePrograma(conn, filas.map(f => Number(f.id)));
  return filas.map(f => programaDeFila(f, servicios.get(Number(f.id)) ?? []));
}

/**
 * Un servicio no puede sumar sellos en dos programas ACTIVOS de la misma empresa. Bloquea (FOR UPDATE) las filas de los
 * programas activos de la empresa para que dos solicitudes simultáneas no creen el solapamiento. Lanza ErrorFidelidad 409.
 */
async function validarServiciosSinSolape(conn: Conexion, idCompania: number, idsServicios: number[], idProgramaExcluido: number | null): Promise<void> {
  const [activos] = await conn.query(
    "SELECT id, nombre FROM fidelidad_programas WHERE idCompania = ? AND activo = 1 AND id <> ? FOR UPDATE",
    [idCompania, idProgramaExcluido ?? 0]
  );
  const programas = activos as any[];
  if (programas.length === 0 || idsServicios.length === 0) return;
  const [choques] = await conn.query(
    `SELECT ps.idPrograma, s.nombre AS servicio FROM fidelidad_programa_servicios ps
       JOIN servicios s ON s.id_servicio = ps.idServicio AND s.idCompania = ?
      WHERE ps.idPrograma IN (?) AND ps.idServicio IN (?) LIMIT 1`,
    [idCompania, programas.map(p => Number(p.id)), idsServicios]
  );
  const choque = (choques as any[])[0];
  if (choque) {
    const otro = programas.find(p => Number(p.id) === Number(choque.idPrograma));
    throw new ErrorFidelidad(`El servicio «${choque.servicio}» ya suma sellos en el programa activo «${otro?.nombre ?? "otro programa"}». Quítelo de uno de los dos programas.`, 409);
  }
}

interface NuevoMovimiento {
  idCompania: number;
  idTarjeta: number;
  tipo: TipoMovimiento;
  cantidad: number;
  idFactura?: number | null;
  idCita?: number | null;
  idUsuario?: number | null;
  motivo?: string | null;
}

async function insertarMovimiento(conn: Conexion, m: NuevoMovimiento, ahora: Date): Promise<void> {
  await conn.query(
    "INSERT INTO fidelidad_movimientos (idCompania, idTarjeta, tipo, cantidad, idFactura, idCita, idUsuario, motivo, creadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [m.idCompania, m.idTarjeta, m.tipo, m.cantidad, m.idFactura ?? null, m.idCita ?? null, m.idUsuario ?? null,
      m.motivo ? m.motivo.slice(0, LIMITES_PROGRAMA.motivoMax) : null, ahora]
  );
}

async function guardarTarjeta(conn: Conexion, idCompania: number, t: TarjetaFidelidad): Promise<void> {
  await conn.query(
    "UPDATE fidelidad_tarjetas SET sellos = ?, estado = ?, completadaEn = ?, canjeadaEn = ?, venceEn = ? WHERE id = ? AND idCompania = ?",
    [t.sellos, t.estado, t.completadaEn, t.canjeadaEn, t.venceEn, t.id, idCompania]
  );
}

async function insertarTarjetaNueva(conn: Conexion, idCompania: number, idPrograma: number, idPaciente: number, n: TarjetaNueva): Promise<number> {
  const [r] = await conn.query(
    "INSERT INTO fidelidad_tarjetas (idCompania, idPrograma, idPaciente, sellos, estado, iniciadaEn, completadaEn, venceEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [idCompania, idPrograma, idPaciente, n.sellos, n.estado, n.iniciadaEn, n.completadaEn, n.venceEn]
  );
  return Number((r as any).insertId);
}

/** Tarjetas abiertas (ACTIVA/COMPLETA) del paciente en el programa, bloqueadas. Venció lo que corresponda. */
async function tarjetasAbiertasVigentes(conn: Conexion, idCompania: number, idPrograma: number, idPaciente: number, ahora: Date, idUsuario: number | null): Promise<TarjetaFidelidad[]> {
  const [rows] = await conn.query(
    "SELECT * FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ? AND idPrograma = ? AND estado IN ('ACTIVA', 'COMPLETA') ORDER BY id FOR UPDATE",
    [idCompania, idPaciente, idPrograma]
  );
  const vigentes: TarjetaFidelidad[] = [];
  for (const fila of rows as any[]) {
    const t = tarjetaDeFila(fila);
    const venc = planificarVencimiento(t, ahora);
    if (!venc) { vigentes.push(t); continue; }
    await guardarTarjeta(conn, idCompania, venc.tarjeta);
    await insertarMovimiento(conn, { idCompania, idTarjeta: t.id, tipo: venc.movimiento.tipo, cantidad: venc.movimiento.cantidad, idUsuario, motivo: venc.movimiento.motivo }, ahora);
  }
  return vigentes;
}

async function persistirSumar(conn: Conexion, c: {
  idCompania: number; programa: ProgramaFidelidad; idPaciente: number; plan: PlanSumarSellos;
  idFactura: number | null; idUsuario: number | null; ahora: Date;
}): Promise<void> {
  const { plan } = c;
  if (plan.actualizada) await guardarTarjeta(conn, c.idCompania, plan.actualizada);
  const idsNuevas: number[] = [];
  for (const n of plan.nuevas) idsNuevas.push(await insertarTarjetaNueva(conn, c.idCompania, c.programa.id, c.idPaciente, n));
  for (const a of plan.asignaciones) {
    const idTarjeta = a.idTarjeta ?? idsNuevas[a.indiceNueva as number];
    await insertarMovimiento(conn, { idCompania: c.idCompania, idTarjeta, tipo: "SELLO", cantidad: a.sellos, idFactura: c.idFactura, idUsuario: c.idUsuario }, c.ahora);
  }
}

// ---------------------------------------------------------------------------------------------------
// Funciones de servicio para server.ts (dentro de SU transacción de factura)
// ---------------------------------------------------------------------------------------------------

export interface ResultadoSellosFactura {
  /** Sellos sumados por programa (vacío si la empresa no usa fidelidad o la factura no trae servicios del programa). */
  programas: { idPrograma: number; sellos: number }[];
}

/**
 * Suma los sellos de una factura emitida. Llamar con la conexión de la transacción que inserta la factura y sus
 * líneas, DESPUÉS de insertarlas. Idempotente (por factura y programa). No hace nada si la empresa tiene
 * fidelidadActiva = 0 o si la migración aún no se aplicó. Los demás errores se propagan para que la transacción
 * de la factura se revierta junta (sin dejar sellos huérfanos).
 * Solo debe llamarse para comprobantes que suman (Factura 01 / Tiquete 04), no para notas.
 */
export async function registrarSellosPorFactura(
  conn: Conexion,
  p: { idCompania: number; idFactura: number; idPaciente: number; lineas: readonly LineaFacturada[]; idUsuario?: number | null },
  ahora: Date = new Date()
): Promise<ResultadoSellosFactura> {
  const resultado: ResultadoSellosFactura = { programas: [] };
  if (!Array.isArray(p.lineas) || p.lineas.length === 0) return resultado;

  try {
    const [rows] = await conn.query("SELECT fidelidadActiva FROM companias WHERE id_compania = ?", [p.idCompania]);
    if (Number((rows as any[])[0]?.fidelidadActiva) !== 1) return resultado;
  } catch (err) {
    if (esEsquemaFaltante(err)) return resultado;
    throw err;
  }

  const programas = (await cargarProgramasActivos(conn, p.idCompania))
    .map(programa => ({ programa, sellos: sellosDeFactura(p.lineas, programa.idsServicios) }))
    .filter(x => x.sellos > 0);
  if (programas.length === 0) return resultado;

  if (!(await bloquearPaciente(conn, p.idCompania, p.idPaciente))) return resultado;
  const idUsuario = p.idUsuario ?? null;

  for (const { programa, sellos } of programas) {
    const [previos] = await conn.query(
      `SELECT m.id FROM fidelidad_movimientos m JOIN fidelidad_tarjetas t ON t.id = m.idTarjeta
        WHERE m.idCompania = ? AND m.idFactura = ? AND m.tipo = 'SELLO' AND t.idPrograma = ? LIMIT 1`,
      [p.idCompania, p.idFactura, programa.id]
    );
    if ((previos as any[]).length > 0) continue; // ya se sumaron (reintento)

    const abiertas = await tarjetasAbiertasVigentes(conn, p.idCompania, programa.id, p.idPaciente, ahora, idUsuario);
    const activa = abiertas.filter(t => t.estado === "ACTIVA").sort((a, b) => b.id - a.id)[0] ?? null;
    const plan = planificarSumarSellos(programa, activa, sellos, ahora);
    await persistirSumar(conn, { idCompania: p.idCompania, programa, idPaciente: p.idPaciente, plan, idFactura: p.idFactura, idUsuario, ahora });
    resultado.programas.push({ idPrograma: programa.id, sellos });
  }
  return resultado;
}

export interface ResultadoReversoFactura {
  /** Sellos descontados de tarjetas (0 si no había sellos de esa factura o ya estaban revertidos). */
  sellosDescontados: number;
}

/**
 * Revierte los sellos de una factura anulada (o con nota de crédito que la anula totalmente). Llamar dentro de la
 * transacción de la anulación / de los efectos de la nota. Idempotente: si la factura ya tiene su reverso no hace
 * nada. Funciona aunque la empresa haya desactivado la fidelidad después.
 */
export async function revertirSellosPorFactura(
  conn: Conexion,
  p: { idCompania: number; idFactura: number; idUsuario?: number | null; motivo: string },
  ahora: Date = new Date()
): Promise<ResultadoReversoFactura> {
  const resultado: ResultadoReversoFactura = { sellosDescontados: 0 };
  let sellosRows: any[];
  try {
    const [rows] = await conn.query(
      `SELECT m.idTarjeta, m.cantidad, t.idPrograma, t.idPaciente
         FROM fidelidad_movimientos m JOIN fidelidad_tarjetas t ON t.id = m.idTarjeta
        WHERE m.idCompania = ? AND m.idFactura = ? AND m.tipo = 'SELLO'`,
      [p.idCompania, p.idFactura]
    );
    sellosRows = rows as any[];
  } catch (err) {
    if (esEsquemaFaltante(err)) return resultado;
    throw err;
  }
  if (sellosRows.length === 0) return resultado;

  const grupos = new Map<string, { idPrograma: number; idPaciente: number; sellos: { idTarjeta: number; cantidad: number }[] }>();
  for (const r of sellosRows) {
    const clave = `${r.idPrograma}:${r.idPaciente}`;
    const g = grupos.get(clave) ?? { idPrograma: Number(r.idPrograma), idPaciente: Number(r.idPaciente), sellos: [] };
    g.sellos.push({ idTarjeta: Number(r.idTarjeta), cantidad: Number(r.cantidad) });
    grupos.set(clave, g);
  }

  const idUsuario = p.idUsuario ?? null;
  for (const g of grupos.values()) {
    await bloquearPaciente(conn, p.idCompania, g.idPaciente);
    const [yaRevertido] = await conn.query(
      `SELECT m.id FROM fidelidad_movimientos m JOIN fidelidad_tarjetas t ON t.id = m.idTarjeta
        WHERE m.idCompania = ? AND m.idFactura = ? AND m.tipo = 'REVERSO' AND t.idPrograma = ? AND t.idPaciente = ? LIMIT 1`,
      [p.idCompania, p.idFactura, g.idPrograma, g.idPaciente]
    );
    if ((yaRevertido as any[]).length > 0) continue;

    const programa = await cargarPrograma(conn, p.idCompania, g.idPrograma);
    if (!programa) continue;
    const [filas] = await conn.query(
      "SELECT * FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ? AND idPrograma = ? ORDER BY id FOR UPDATE",
      [p.idCompania, g.idPaciente, g.idPrograma]
    );
    const plan = planificarReverso({
      programa, sellos: g.sellos, tarjetas: (filas as any[]).map(tarjetaDeFila), ahora, motivo: p.motivo
    });
    for (const t of plan.tarjetas) await guardarTarjeta(conn, p.idCompania, t);
    for (const m of plan.movimientos as MovimientoPlan[]) {
      if (m.idTarjeta == null) continue;
      await insertarMovimiento(conn, {
        idCompania: p.idCompania, idTarjeta: m.idTarjeta, tipo: m.tipo, cantidad: m.cantidad,
        // Solo el REVERSO se ata a la factura (es lo que hace idempotente la operación); los AJUSTE de reacomodo no.
        idFactura: m.tipo === "REVERSO" ? p.idFactura : null, idUsuario, motivo: m.motivo
      }, ahora);
      if (m.tipo === "REVERSO") resultado.sellosDescontados += -m.cantidad;
    }
  }
  return resultado;
}

/**
 * Bloquea facturar una cita que fue una sesión gratis canjeada con una tarjeta. Llamar en POST /api/facturas cuando
 * viene idCita (con la conexión de la transacción o con el pool). Lanza ErrorFidelidad (409). Si la columna aún no
 * existe (migración sin aplicar) no bloquea.
 */
export async function verificarCitaSinCanje(conn: Conexion, idCompania: number, idCita: number | null | undefined): Promise<void> {
  if (idCita == null) return;
  try {
    const [rows] = await conn.query("SELECT idTarjetaFidelidadCanje FROM citas WHERE id = ? AND idCompania = ?", [idCita, idCompania]);
    if ((rows as any[])[0]?.idTarjetaFidelidadCanje != null) {
      throw new ErrorFidelidad("Esta cita fue una sesión gratis canjeada con la tarjeta de fidelidad y no se factura.", 409);
    }
  } catch (err) {
    if (err instanceof ErrorFidelidad) throw err;
    if (esEsquemaFaltante(err)) return;
    throw err;
  }
}

export interface ResultadoDeshacerCanje {
  revertido: boolean;
}

/**
 * Deshace el canje de una cita (cuando se cancela o se marca NO_ASISTIO una cita que era sesión gratis): la tarjeta
 * vuelve a COMPLETA, se anota un AJUSTE de +sellos y la cita deja de estar marcada como canje. Idempotente. Llamar
 * dentro de la transacción que cambia el estado de la cita. Sin tabla/columna (migración sin aplicar) no hace nada.
 * Cambiar el estado de la cita sigue siendo responsabilidad de quien llama.
 */
export async function revertirCanjePorCita(
  conn: Conexion,
  p: { idCompania: number; idCita: number; idUsuario?: number | null; motivo: string },
  ahora: Date = new Date()
): Promise<ResultadoDeshacerCanje> {
  const resultado: ResultadoDeshacerCanje = { revertido: false };
  let idPaciente: number | null = null;
  try {
    const [rows] = await conn.query("SELECT idPaciente, idTarjetaFidelidadCanje FROM citas WHERE id = ? AND idCompania = ?", [p.idCita, p.idCompania]);
    const c = (rows as any[])[0];
    if (!c || c.idTarjetaFidelidadCanje == null) return resultado;
    idPaciente = Number(c.idPaciente);
  } catch (err) {
    if (esEsquemaFaltante(err)) return resultado;
    throw err;
  }

  await bloquearPaciente(conn, p.idCompania, idPaciente);
  const [citas] = await conn.query("SELECT idTarjetaFidelidadCanje FROM citas WHERE id = ? AND idCompania = ? FOR UPDATE", [p.idCita, p.idCompania]);
  const idTarjeta = (citas as any[])[0]?.idTarjetaFidelidadCanje;
  if (idTarjeta == null) return resultado; // otro proceso ya lo deshizo

  const [tarjetas] = await conn.query("SELECT * FROM fidelidad_tarjetas WHERE id = ? AND idCompania = ? FOR UPDATE", [Number(idTarjeta), p.idCompania]);
  const fila = (tarjetas as any[])[0];
  const plan = fila && Number(fila.idCitaCanje) === p.idCita ? planificarDeshacerCanje(tarjetaDeFila(fila)) : null;
  if (plan) {
    await conn.query("UPDATE fidelidad_tarjetas SET estado = ?, canjeadaEn = NULL, idCitaCanje = NULL WHERE id = ? AND idCompania = ?", [plan.tarjeta.estado, plan.tarjeta.id, p.idCompania]);
    await insertarMovimiento(conn, {
      idCompania: p.idCompania, idTarjeta: plan.tarjeta.id, tipo: plan.movimiento.tipo, cantidad: plan.movimiento.cantidad,
      idCita: p.idCita, idUsuario: p.idUsuario ?? null, motivo: `${p.motivo} ${plan.movimiento.motivo ?? ""}`.trim()
    }, ahora);
    resultado.revertido = true;
  }
  // Aunque la tarjeta ya no estuviera canjeada por esta cita, la marca de la cita se limpia (datos inconsistentes).
  await conn.query("UPDATE citas SET idTarjetaFidelidadCanje = NULL WHERE id = ? AND idCompania = ?", [p.idCita, p.idCompania]);
  return resultado;
}

// ---------------------------------------------------------------------------------------------------
// Rutas HTTP
// ---------------------------------------------------------------------------------------------------

interface Contexto {
  req: express.Request;
  res: express.Response;
  sesion: SessionPayload;
  pool: Pool;
  idCompania: number;
  ahora: Date;
}

const SOLO_ADMIN: readonly Rol[] = ["Administrador"];
const NO_CONTADOR: readonly Rol[] = ["Administrador", "Profesional"];

function entero(valor: unknown): number | null {
  const n = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}

function idDeRuta(req: express.Request, nombre: string, mensaje: string): number {
  const id = entero(req.params[nombre]);
  if (id == null) throw new ErrorFidelidad(mensaje, 400);
  return id;
}

export function registrarRutasFidelidad(app: express.Express, deps: DependenciasFidelidad): void {
  const reloj = deps.ahora ?? (() => new Date());

  const responderError = (res: express.Response, err: any, contexto: string) => {
    if (err instanceof ErrorFidelidad) return res.status(err.status).json({ error: err.message });
    if (esEsquemaFaltante(err)) return res.status(503).json({ error: MENSAJE_SIN_MIGRACION });
    console.error(`[Fidelidad] ${contexto}:`, err?.code || "", err?.message || err);
    return res.status(500).json({ error: "No se pudo completar la operación de fidelidad. Intente de nuevo." });
  };

  /** Envuelve un manejador: exige BD, rol permitido y traduce errores. Requiere requireAuth antes. */
  const ruta = (contexto: string, roles: readonly Rol[], manejador: (c: Contexto) => Promise<void>): express.RequestHandler =>
    async (req, res) => {
      try {
        const sesion = (req as any).session as SessionPayload | undefined;
        if (!sesion) return void res.status(401).json({ error: "No autenticado. Inicie sesión de nuevo." });
        if (!roles.includes(sesion.rol)) return void res.status(403).json({ error: "Su rol no tiene acceso a esta sección." });
        const pool = deps.pool();
        if (!pool) return void res.status(503).json({ error: MENSAJE_SIN_BD });
        await manejador({ req, res, sesion, pool, idCompania: sesion.idCompania, ahora: reloj() });
      } catch (err) {
        responderError(res, err, contexto);
      }
    };

  // --- Programas (solo Administrador) ------------------------------------------------------------

  const COLUMNAS_PROGRAMA_API = `p.id, p.nombre, p.descripcion, p.sellosRequeridos, p.idServicioPremio, p.vigenciaMeses,
    p.colorFondo, p.colorTexto, p.activo, s.nombre AS servicioPremioNombre,
    (SELECT COUNT(*) FROM fidelidad_tarjetas t WHERE t.idPrograma = p.id AND t.idCompania = p.idCompania AND t.estado IN ('ACTIVA', 'COMPLETA')) AS tarjetasEnCurso`;

  async function programaParaApi(conn: Conexion, idCompania: number, idPrograma: number) {
    const [rows] = await conn.query(
      `SELECT ${COLUMNAS_PROGRAMA_API} FROM fidelidad_programas p
         LEFT JOIN servicios s ON s.id_servicio = p.idServicioPremio AND s.idCompania = p.idCompania
        WHERE p.id = ? AND p.idCompania = ?`,
      [idPrograma, idCompania]
    );
    const fila = (rows as any[])[0];
    if (!fila) return null;
    const servicios = await cargarServiciosDePrograma(conn, [idPrograma]);
    return formatearProgramaApi(fila, servicios.get(idPrograma) ?? []);
  }

  const formatearProgramaApi = (f: any, idsServicios: number[]) => ({
    id: Number(f.id), nombre: f.nombre, descripcion: f.descripcion ?? null, sellosRequeridos: Number(f.sellosRequeridos),
    idServicioPremio: Number(f.idServicioPremio), servicioPremioNombre: f.servicioPremioNombre ?? null,
    vigenciaMeses: f.vigenciaMeses == null ? null : Number(f.vigenciaMeses), colorFondo: f.colorFondo ?? null,
    colorTexto: f.colorTexto ?? null, activo: Number(f.activo) === 1, idsServicios, tarjetasEnCurso: Number(f.tarjetasEnCurso ?? 0)
  });

  app.get("/api/fidelidad/programas", deps.requireAuth, ruta("Listar programas", SOLO_ADMIN, async ({ res, pool, idCompania }) => {
    const [rows] = await pool.query(
      `SELECT ${COLUMNAS_PROGRAMA_API} FROM fidelidad_programas p
         LEFT JOIN servicios s ON s.id_servicio = p.idServicioPremio AND s.idCompania = p.idCompania
        WHERE p.idCompania = ? ORDER BY p.activo DESC, p.nombre`,
      [idCompania]
    );
    const filas = rows as any[];
    const servicios = await cargarServiciosDePrograma(pool, filas.map(f => Number(f.id)));
    res.json(filas.map(f => formatearProgramaApi(f, servicios.get(Number(f.id)) ?? [])));
  }));

  // Crea (sin id) o edita (con id). Los servicios y el servicio premio deben ser de la empresa y de tipo SERVICIO.
  app.post("/api/fidelidad/programas", deps.requireAuth, ruta("Guardar programa", SOLO_ADMIN, async ({ req, res, sesion, pool, idCompania, ahora }) => {
    const validacion = validarPrograma(req.body);
    if (!validacion.ok) throw new ErrorFidelidad(validacion.errores.join(" "), 400);
    const v = validacion.valor;
    const idEditar = req.body?.id == null ? null : entero(req.body.id);
    if (req.body?.id != null && idEditar == null) throw new ErrorFidelidad("Programa inválido.", 400);

    const idProgramaGuardado = await enTransaccion(pool, sesion.userId, async conn => {
      const ids = [...new Set([...v.idsServicios, v.idServicioPremio])];
      const [encontrados] = await conn.query("SELECT id_servicio FROM servicios WHERE idCompania = ? AND tipo = 'SERVICIO' AND id_servicio IN (?)", [idCompania, ids]);
      if ((encontrados as any[]).length !== ids.length) {
        throw new ErrorFidelidad("Algún servicio elegido no existe, no es de su empresa o no es de tipo servicio.", 400);
      }

      if (v.activo) await validarServiciosSinSolape(conn, idCompania, v.idsServicios, idEditar);

      let idPrograma: number;
      if (idEditar == null) {
        const [r] = await conn.query(
          `INSERT INTO fidelidad_programas (idCompania, nombre, descripcion, sellosRequeridos, idServicioPremio, vigenciaMeses, colorFondo, colorTexto, activo, creadoEn, actualizadoEn)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [idCompania, v.nombre, v.descripcion, v.sellosRequeridos, v.idServicioPremio, v.vigenciaMeses, v.colorFondo, v.colorTexto, v.activo ? 1 : 0, ahora, ahora]
        );
        idPrograma = Number((r as any).insertId);
      } else {
        const actual = await cargarPrograma(conn, idCompania, idEditar, true);
        if (!actual) throw new ErrorFidelidad("Programa no encontrado.", 404);
        if (actual.sellosRequeridos !== v.sellosRequeridos) {
          const [enCurso] = await conn.query(
            "SELECT COUNT(*) AS n FROM fidelidad_tarjetas WHERE idCompania = ? AND idPrograma = ? AND (estado = 'COMPLETA' OR (estado = 'ACTIVA' AND sellos > 0))",
            [idCompania, idEditar]
          );
          if (Number((enCurso as any[])[0]?.n) > 0) {
            throw new ErrorFidelidad("No se pueden cambiar los sellos requeridos mientras haya tarjetas en curso. Desactive este programa y cree uno nuevo.", 409);
          }
        }
        await conn.query(
          `UPDATE fidelidad_programas SET nombre = ?, descripcion = ?, sellosRequeridos = ?, idServicioPremio = ?, vigenciaMeses = ?,
                  colorFondo = ?, colorTexto = ?, activo = ?, actualizadoEn = ? WHERE id = ? AND idCompania = ?`,
          [v.nombre, v.descripcion, v.sellosRequeridos, v.idServicioPremio, v.vigenciaMeses, v.colorFondo, v.colorTexto, v.activo ? 1 : 0, ahora, idEditar, idCompania]
        );
        idPrograma = idEditar;
      }
      const idFinal: number = idPrograma;
      await conn.query("DELETE FROM fidelidad_programa_servicios WHERE idPrograma = ?", [idFinal]);
      await conn.query("INSERT INTO fidelidad_programa_servicios (idPrograma, idServicio) VALUES ?", [v.idsServicios.map(id => [idFinal, id])]);
      return idFinal;
    });

    res.status(idEditar == null ? 201 : 200).json(await programaParaApi(pool, idCompania, idProgramaGuardado));
  }));

  // Desactivación/activación lógica (nunca se borra: las tarjetas y su historial quedan).
  app.post("/api/fidelidad/programas/:id/activo", deps.requireAuth, ruta("Activar programa", SOLO_ADMIN, async ({ req, res, sesion, pool, idCompania, ahora }) => {
    const id = idDeRuta(req, "id", "Programa inválido.");
    if (typeof req.body?.activo !== "boolean") throw new ErrorFidelidad("Indique si el programa queda activo o inactivo.", 400);
    await enTransaccion(pool, sesion.userId, async conn => {
      const programa = await cargarPrograma(conn, idCompania, id, true);
      if (!programa) throw new ErrorFidelidad("Programa no encontrado.", 404);
      if (req.body.activo) await validarServiciosSinSolape(conn, idCompania, programa.idsServicios, id);
      await conn.query("UPDATE fidelidad_programas SET activo = ?, actualizadoEn = ? WHERE id = ? AND idCompania = ?", [req.body.activo ? 1 : 0, ahora, id, idCompania]);
    });
    res.json(await programaParaApi(pool, idCompania, id));
  }));

  // --- Tarjetas de un paciente --------------------------------------------------------------------

  app.get("/api/fidelidad/pacientes/:idPaciente/tarjetas", deps.requireAuth, ruta("Tarjetas del paciente", NO_CONTADOR, async ({ req, res, sesion, pool, idCompania, ahora }) => {
    const idPaciente = idDeRuta(req, "idPaciente", "Paciente inválido.");
    const [pac] = await pool.query("SELECT id_paciente FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [idPaciente, idCompania]);
    if ((pac as any[]).length === 0) throw new ErrorFidelidad("Paciente no encontrado.", 404);

    // Vencimiento perezoso: solo se abre una transacción si hay tarjetas ACTIVAS vencidas.
    const [pendientes] = await pool.query(
      "SELECT id FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ? AND estado = 'ACTIVA' AND venceEn IS NOT NULL AND venceEn <= ? LIMIT 1",
      [idCompania, idPaciente, ahora]
    );
    if ((pendientes as any[]).length > 0) {
      await enTransaccion(pool, sesion.userId, async conn => {
        await bloquearPaciente(conn, idCompania, idPaciente);
        const [programas] = await conn.query("SELECT DISTINCT idPrograma FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ?", [idCompania, idPaciente]);
        for (const p of programas as any[]) await tarjetasAbiertasVigentes(conn, idCompania, Number(p.idPrograma), idPaciente, ahora, sesion.userId);
      });
    }

    const [config] = await pool.query("SELECT fidelidadActiva FROM companias WHERE id_compania = ?", [idCompania]);
    const [filas] = await pool.query(
      `SELECT t.id, t.idPrograma, t.idPaciente, t.sellos, t.estado, t.iniciadaEn, t.completadaEn, t.canjeadaEn, t.venceEn, t.idCitaCanje,
              (t.tokenHash IS NOT NULL) AS tieneEnlace,
              p.nombre AS programaNombre, p.sellosRequeridos, p.colorFondo, p.colorTexto, p.idServicioPremio, p.activo AS programaActivo,
              s.nombre AS servicioPremioNombre
         FROM fidelidad_tarjetas t
         JOIN fidelidad_programas p ON p.id = t.idPrograma AND p.idCompania = t.idCompania
         LEFT JOIN servicios s ON s.id_servicio = p.idServicioPremio AND s.idCompania = p.idCompania
        WHERE t.idCompania = ? AND t.idPaciente = ? AND t.estado <> 'ANULADA'
        ORDER BY t.id DESC`,
      [idCompania, idPaciente]
    );
    const tarjetas = filas as any[];
    const movimientosPorTarjeta = new Map<number, any[]>();
    if (tarjetas.length > 0) {
      const [movs] = await pool.query(
        `SELECT m.id, m.idTarjeta, m.tipo, m.cantidad, m.idFactura, f.consecutivo AS facturaConsecutivo, m.idCita, m.idUsuario, m.motivo, m.creadoEn
           FROM fidelidad_movimientos m
           LEFT JOIN facturas f ON f.id_factura = m.idFactura AND f.idCompania = m.idCompania
          WHERE m.idCompania = ? AND m.idTarjeta IN (?)
          ORDER BY m.id DESC LIMIT 500`,
        [idCompania, tarjetas.map(t => Number(t.id))]
      );
      for (const m of movs as any[]) {
        const lista = movimientosPorTarjeta.get(Number(m.idTarjeta)) ?? [];
        lista.push({
          id: Number(m.id), tipo: m.tipo, cantidad: Number(m.cantidad), idFactura: m.idFactura == null ? null : Number(m.idFactura),
          facturaConsecutivo: m.facturaConsecutivo ?? null, idCita: m.idCita == null ? null : Number(m.idCita),
          idUsuario: m.idUsuario == null ? null : Number(m.idUsuario), motivo: m.motivo ?? null, creadoEn: m.creadoEn
        });
        movimientosPorTarjeta.set(Number(m.idTarjeta), lista);
      }
    }

    res.json({
      fidelidadActiva: Number((config as any[])[0]?.fidelidadActiva) === 1,
      tarjetas: tarjetas.map(t => ({
        id: Number(t.id), idPrograma: Number(t.idPrograma), idPaciente: Number(t.idPaciente), sellos: Number(t.sellos), estado: t.estado,
        iniciadaEn: t.iniciadaEn, completadaEn: t.completadaEn, canjeadaEn: t.canjeadaEn, venceEn: t.venceEn,
        idCitaCanje: t.idCitaCanje == null ? null : Number(t.idCitaCanje), tieneEnlace: Number(t.tieneEnlace) === 1,
        programa: {
          nombre: t.programaNombre, sellosRequeridos: Number(t.sellosRequeridos), colorFondo: t.colorFondo ?? null, colorTexto: t.colorTexto ?? null,
          idServicioPremio: Number(t.idServicioPremio), servicioPremioNombre: t.servicioPremioNombre ?? null, activo: Number(t.programaActivo) === 1
        },
        movimientos: movimientosPorTarjeta.get(Number(t.id)) ?? []
      }))
    });
  }));

  /** Tarjeta de la empresa con su programa, bloqueando antes al paciente (mutex) y luego la tarjeta. */
  async function cargarTarjetaBloqueada(conn: Conexion, idCompania: number, idTarjeta: number) {
    const [previa] = await conn.query("SELECT idPaciente FROM fidelidad_tarjetas WHERE id = ? AND idCompania = ?", [idTarjeta, idCompania]);
    const idPaciente = (previa as any[])[0] ? Number((previa as any[])[0].idPaciente) : null;
    if (idPaciente == null) throw new ErrorFidelidad("Tarjeta no encontrada.", 404);
    await bloquearPaciente(conn, idCompania, idPaciente);
    const [rows] = await conn.query("SELECT * FROM fidelidad_tarjetas WHERE id = ? AND idCompania = ? FOR UPDATE", [idTarjeta, idCompania]);
    const fila = (rows as any[])[0];
    if (!fila) throw new ErrorFidelidad("Tarjeta no encontrada.", 404);
    const tarjeta = tarjetaDeFila(fila);
    const programa = await cargarPrograma(conn, idCompania, tarjeta.idPrograma);
    if (!programa) throw new ErrorFidelidad("Tarjeta no encontrada.", 404);
    return { tarjeta, programa };
  }

  // Canje: la sesión gratis se registra SIN comprobante. La cita queda COMPLETADA y marcada como canje (no se factura).
  app.post("/api/fidelidad/tarjetas/:id/canjear", deps.requireAuth, ruta("Canjear tarjeta", NO_CONTADOR, async ({ req, res, sesion, pool, idCompania, ahora }) => {
    const idTarjeta = idDeRuta(req, "id", "Tarjeta inválida.");
    const idCita = entero(req.body?.idCita);
    if (idCita == null) throw new ErrorFidelidad("Elija la cita en la que se usa la sesión gratis.", 400);

    await enTransaccion(pool, sesion.userId, async conn => {
      const { tarjeta, programa } = await cargarTarjetaBloqueada(conn, idCompania, idTarjeta);
      const [citas] = await conn.query("SELECT id, idCompania, idPaciente, idServicio, estadoCita, idTarjetaFidelidadCanje FROM citas WHERE id = ? AND idCompania = ? FOR UPDATE", [idCita, idCompania]);
      const c = (citas as any[])[0];
      if (!c) throw new ErrorFidelidad("Cita no encontrada.", 404);
      const [facturas] = await conn.query(
        `SELECT id_factura FROM facturas WHERE idCita = ? AND idCompania = ? AND tipoDocumento IN ('01', '04')
            AND estado NOT IN ('ANULADA', 'ERROR', 'RECHAZADA') LIMIT 1`,
        [idCita, idCompania]
      );
      const error = errorDeCanje({
        tarjeta, programa, idCompania, tieneFacturaVigente: (facturas as any[]).length > 0,
        cita: {
          idCompania: Number(c.idCompania), idPaciente: Number(c.idPaciente), idServicio: c.idServicio == null ? null : Number(c.idServicio),
          estadoCita: String(c.estadoCita), idTarjetaFidelidadCanje: c.idTarjetaFidelidadCanje == null ? null : Number(c.idTarjetaFidelidadCanje)
        }
      });
      if (error) throw new ErrorFidelidad(error, error === "Cita no encontrada." ? 404 : 409);

      await conn.query(
        "UPDATE fidelidad_tarjetas SET estado = 'CANJEADA', canjeadaEn = ?, idCitaCanje = ? WHERE id = ? AND idCompania = ? AND estado = 'COMPLETA'",
        [ahora, idCita, idTarjeta, idCompania]
      );
      await insertarMovimiento(conn, {
        idCompania, idTarjeta, tipo: "CANJE", cantidad: 0 - tarjeta.sellos, idCita, idUsuario: sesion.userId,
        motivo: `Sesión gratis: ${programa.nombre}.`
      }, ahora);
      await conn.query("UPDATE citas SET estadoCita = 'COMPLETADA', idTarjetaFidelidadCanje = ? WHERE id = ? AND idCompania = ?", [idTarjeta, idCita, idCompania]);
    });
    res.json({ ok: true, idTarjeta, idCita });
  }));

  // Ajuste manual de sellos (solo Administrador, con motivo obligatorio).
  app.post("/api/fidelidad/tarjetas/:id/ajuste", deps.requireAuth, ruta("Ajustar tarjeta", SOLO_ADMIN, async ({ req, res, sesion, pool, idCompania, ahora }) => {
    const idTarjeta = idDeRuta(req, "id", "Tarjeta inválida.");
    const cantidad = typeof req.body?.cantidad === "string" && req.body.cantidad.trim() !== "" ? Number(req.body.cantidad) : req.body?.cantidad;
    const motivo = typeof req.body?.motivo === "string" ? req.body.motivo.trim() : "";
    if (!motivo) throw new ErrorFidelidad("Indique el motivo del ajuste.", 400);
    if (motivo.length > LIMITES_PROGRAMA.motivoMax) throw new ErrorFidelidad(`El motivo no puede pasar de ${LIMITES_PROGRAMA.motivoMax} caracteres.`, 400);

    await enTransaccion(pool, sesion.userId, async conn => {
      const { tarjeta, programa } = await cargarTarjetaBloqueada(conn, idCompania, idTarjeta);
      if (estaVencida(tarjeta, ahora)) throw new ErrorFidelidad("La tarjeta ya venció y no admite ajustes.", 409);
      const plan = planificarAjuste(programa, tarjeta, cantidad, ahora);
      if (!plan.ok) throw new ErrorFidelidad(plan.error, 400);
      await guardarTarjeta(conn, idCompania, plan.tarjeta);
      await insertarMovimiento(conn, { idCompania, idTarjeta, tipo: "AJUSTE", cantidad, idUsuario: sesion.userId, motivo }, ahora);
    });
    res.json({ ok: true });
  }));

  // Enlace público de la tarjeta web. El token identifica al paciente en el programa (no a una tarjeta puntual):
  // se conserva al iniciar tarjetas nuevas, así el enlace que el paciente ya guardó sigue valiendo.
  app.post("/api/fidelidad/tarjetas/:id/enlace", deps.requireAuth, ruta("Enlace de la tarjeta", NO_CONTADOR, async ({ req, res, sesion, pool, idCompania }) => {
    const idTarjeta = idDeRuta(req, "id", "Tarjeta inválida.");
    const token = await enTransaccion(pool, sesion.userId, async conn => {
      const { tarjeta } = await cargarTarjetaBloqueada(conn, idCompania, idTarjeta);
      const [hermanas] = await conn.query(
        "SELECT id, tokenHash, tokenEnc FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ? AND idPrograma = ? AND tokenEnc IS NOT NULL ORDER BY id FOR UPDATE",
        [idCompania, tarjeta.idPaciente, tarjeta.idPrograma]
      );
      for (const h of hermanas as any[]) {
        try {
          const existente = decryptSecret(String(h.tokenEnc));
          if (esTokenPublicoValido(existente) && hashToken(existente) === h.tokenHash) return existente;
        } catch {
          // Token ilegible (cambió la llave de cifrado): se genera uno nuevo más abajo.
        }
      }
      const nuevo = crypto.randomBytes(32).toString("hex");
      // Si había una fila con token ilegible se reemplaza ese; si no, la tarjeta más reciente del paciente en el programa.
      const [ultima] = await conn.query(
        "SELECT id FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ? AND idPrograma = ? ORDER BY id DESC LIMIT 1",
        [idCompania, tarjeta.idPaciente, tarjeta.idPrograma]
      );
      const idDestino = (hermanas as any[])[0] ? Number((hermanas as any[])[0].id) : Number((ultima as any[])[0].id);
      await conn.query("UPDATE fidelidad_tarjetas SET tokenHash = ?, tokenEnc = ? WHERE id = ? AND idCompania = ?", [hashToken(nuevo), encryptSecret(nuevo), idDestino, idCompania]);
      return nuevo;
    });
    // Ruta relativa: el cliente le antepone su propio origen (no se quema ningún dominio).
    res.json({ url: `/fidelidad/${token}` });
  }));

  // --- Configuración de la clínica ----------------------------------------------------------------

  app.get("/api/fidelidad/configuracion", deps.requireAuth, ruta("Leer configuración", NO_CONTADOR, async ({ req, res, sesion, pool, idCompania }) => {
    const objetivo = isSaasAdmin(sesion) && entero(req.query.idCompania) ? (entero(req.query.idCompania) as number) : idCompania;
    if (objetivo !== idCompania && esCompaniaPlataforma(objetivo)) throw new ErrorFidelidad("Empresa no encontrada.", 404);
    const [rows] = await pool.query("SELECT fidelidadActiva, fidelidadTipoTarjeta FROM companias WHERE id_compania = ?", [objetivo]);
    const fila = (rows as any[])[0];
    if (!fila) throw new ErrorFidelidad("Empresa no encontrada.", 404);
    res.json({
      idCompania: objetivo, fidelidadActiva: Number(fila.fidelidadActiva) === 1, fidelidadTipoTarjeta: fila.fidelidadTipoTarjeta,
      // La interfaz solo ofrece WEB_WALLET a quien puede activarlo.
      puedeElegirWallet: isSaasAdmin(sesion)
    });
  }));

  app.put("/api/fidelidad/configuracion", deps.requireAuth, ruta("Guardar configuración", SOLO_ADMIN, async ({ req, res, sesion, pool, idCompania }) => {
    const saas = isSaasAdmin(sesion);
    const objetivo = saas && entero(req.body?.idCompania) ? (entero(req.body.idCompania) as number) : idCompania;
    if (objetivo !== idCompania && esCompaniaPlataforma(objetivo)) throw new ErrorFidelidad("Empresa no encontrada.", 404);
    const [rows] = await pool.query("SELECT fidelidadActiva, fidelidadTipoTarjeta FROM companias WHERE id_compania = ?", [objetivo]);
    const actual = (rows as any[])[0];
    if (!actual) throw new ErrorFidelidad("Empresa no encontrada.", 404);

    let activa = Number(actual.fidelidadActiva) === 1;
    if (req.body?.fidelidadActiva !== undefined) {
      if (typeof req.body.fidelidadActiva !== "boolean") throw new ErrorFidelidad("El valor de «programa activo» no es válido.", 400);
      activa = req.body.fidelidadActiva;
    }
    let tipo: string = actual.fidelidadTipoTarjeta;
    if (req.body?.fidelidadTipoTarjeta !== undefined) {
      if (!(TIPOS_TARJETA_COMPANIA as readonly string[]).includes(req.body.fidelidadTipoTarjeta)) throw new ErrorFidelidad("El tipo de tarjeta no es válido.", 400);
      const nuevo = req.body.fidelidadTipoTarjeta as string;
      // WEB_WALLET es un extra pagado: activarlo o quitarlo solo lo hace el administrador de la plataforma.
      if (nuevo !== tipo && (nuevo === "WEB_WALLET" || tipo === "WEB_WALLET") && !saas) {
        throw new ErrorFidelidad("La tarjeta para Apple Wallet solo la puede activar o desactivar el administrador de la plataforma.", 403);
      }
      tipo = nuevo;
    }
    await pool.query("UPDATE companias SET fidelidadActiva = ?, fidelidadTipoTarjeta = ? WHERE id_compania = ?", [activa ? 1 : 0, tipo, objetivo]);
    res.json({ idCompania: objetivo, fidelidadActiva: activa, fidelidadTipoTarjeta: tipo, puedeElegirWallet: saas });
  }));

  // --- Público (sin sesión): el token del enlace es la credencial ---------------------------------

  app.get("/api/public/fidelidad/:token", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const noEncontrada = () => {
        // Anti-enumeración: los intentos con token mal formado o desconocido cuentan por IP.
        if (deps.excedeLimite(`fidelidad-ip:${req.ip || "desconocida"}`)) return res.status(429).json({ error: "Demasiadas solicitudes. Intente más tarde." });
        return res.status(404).json({ error: "Tarjeta no encontrada." });
      };
      const token = req.params.token;
      if (!esTokenPublicoValido(token)) return void noEncontrada();
      const pool = deps.pool();
      if (!pool) return void res.status(503).json({ error: MENSAJE_SIN_BD });

      const hash = hashToken(token);
      const [rows] = await pool.query("SELECT idCompania, idPrograma, idPaciente, tokenHash FROM fidelidad_tarjetas WHERE tokenHash = ? LIMIT 1", [hash]);
      const enlace = (rows as any[])[0];
      // Comparación en tiempo constante del hash guardado contra el calculado.
      const iguales = !!enlace && typeof enlace.tokenHash === "string" && enlace.tokenHash.length === hash.length
        && crypto.timingSafeEqual(Buffer.from(enlace.tokenHash), Buffer.from(hash));
      if (!iguales) return void noEncontrada();
      if (deps.excedeLimite(`fidelidad-token:${hash}`)) return void res.status(429).json({ error: "Demasiadas solicitudes. Intente más tarde." });

      const idCompania = Number(enlace.idCompania);
      const [vista] = await pool.query(
        `SELECT t.sellos, t.estado, t.venceEn, p.nombre AS programaNombre, p.descripcion, p.sellosRequeridos, p.colorFondo, p.colorTexto,
                s.nombre AS premioNombre, c.nombreComercial, c.logoUrl, c.colorPrimario, c.fidelidadActiva, pa.nombreCompleto
           FROM fidelidad_tarjetas t
           JOIN fidelidad_programas p ON p.id = t.idPrograma AND p.idCompania = t.idCompania
           JOIN companias c ON c.id_compania = t.idCompania
           JOIN pacientes pa ON pa.id_paciente = t.idPaciente AND pa.idCompania = t.idCompania
           LEFT JOIN servicios s ON s.id_servicio = p.idServicioPremio AND s.idCompania = p.idCompania
          WHERE t.idCompania = ? AND t.idPaciente = ? AND t.idPrograma = ? AND t.estado <> 'ANULADA' AND c.estadoSaas = 'ACTIVA'
          ORDER BY t.id DESC LIMIT 1`,
        [idCompania, Number(enlace.idPaciente), Number(enlace.idPrograma)]
      );
      const v = (vista as any[])[0];
      if (!v || Number(v.fidelidadActiva) !== 1) return void res.status(404).json({ error: "Tarjeta no encontrada." });

      // Sesiones gratis ganadas y sin canjear: pueden estar en una tarjeta COMPLETA anterior a la ACTIVA que se muestra.
      const [pendientes] = await pool.query(
        "SELECT COUNT(*) AS n FROM fidelidad_tarjetas WHERE idCompania = ? AND idPaciente = ? AND idPrograma = ? AND estado = 'COMPLETA'",
        [idCompania, Number(enlace.idPaciente), Number(enlace.idPrograma)]
      );
      const premiosPendientes = Number((pendientes as any[])[0]?.n ?? 0);

      // Sin escribir en la base: un vencimiento pendiente se informa como VENCIDA (se registra al operar el paciente).
      const venceEn = aFecha(v.venceEn);
      const vencida = estaVencida({ estado: v.estado, venceEn }, reloj());
      const estado: EstadoTarjeta = vencida ? "VENCIDA" : v.estado;
      res.json({
        clinica: { nombre: v.nombreComercial, logoUrl: v.logoUrl || null, colorPrimario: v.colorPrimario || null },
        programa: { nombre: v.programaNombre, descripcion: v.descripcion ?? null, sellosRequeridos: Number(v.sellosRequeridos), colorFondo: v.colorFondo ?? null, colorTexto: v.colorTexto ?? null, premio: v.premioNombre ?? null },
        paciente: { primerNombre: primerNombre(v.nombreCompleto) },
        sellos: Number(v.sellos),
        estado,
        premioPendiente: premiosPendientes > 0,
        premiosPendientes,
        venceEn: estado === "ACTIVA" && venceEn ? venceEn.toISOString() : null
      });
    } catch (err) {
      responderError(res, err, "Tarjeta pública");
    }
  });
}
