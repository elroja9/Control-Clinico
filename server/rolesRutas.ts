// Roles por empresa con acceso por módulo: validaciones puras, acceso a la BD y rutas HTTP (/api/roles).
// Contrato compartido con el navegador: src/utils/rolesModulos.ts. La decisión de qué rutas toca cada módulo vive
// en server/permisosModulos.ts.
//
// Convenciones:
//  - Solo el Administrador de la empresa o el administrador SaaS (que puede indicar ?idCompania=). Los demás, 403.
//    Todo se acota por la empresa de la sesión; un Administrador de empresa no puede pedir otra.
//  - SQL parametrizado, escrituras en transacción. Nunca se comparan columnas de texto entre tablas con JOIN (el
//    esquema mezcla utf8mb4_general_ci y utf8mb4_unicode_ci): los textos se comparan aquí, en JS.
//  - Un rol base (Profesional/Contador) personalizado tiene su fila (esSistema = 1), creada la primera vez que se
//    edita; sus usuarios siguen con usuarios.idRol NULL. Sin fila rigen los módulos por omisión del código.
//  - Al cambiar un rol se invalida la caché de sesión vigente de los usuarios afectados (deps.invalidarUsuario).
//    Eso solo cubre ESTE proceso; si hubiera varias instancias, las demás lo notan al vencer su caché (60 s).
//  - Los errores que ve el usuario están en español y sin detalles internos.

import type express from "express";
import type { Pool } from "mysql2/promise";
import { isSaasAdmin, type SessionPayload } from "./auth";
import { esRolBase, modulosEfectivos } from "./permisosModulos";
import {
  MODULOS, MODULOS_POR_ROL_BASE, ROLES_BASE_EDITABLES, esModuloId,
  type GuardarRolPeticion, type ModuloId, type RolBase, type RolBaseEditable, type RolCompania
} from "../src/utils/rolesModulos";

// Conexión o pool de mysql2 (server.ts usa `connection: any` en sus transacciones).
type Conexion = any;
type Middleware = (req: express.Request, res: express.Response, next: express.NextFunction) => void;

export interface DependenciasRoles {
  /** Pool de MySQL, o null si la app corre sin base de datos. */
  pool: () => Pool | null;
  requireAuth: Middleware;
  /** Descarta la caché de sesión vigente de un usuario (cacheUsuariosVigentes.invalidate). */
  invalidarUsuario: (idUsuario: number) => void;
  /** Reloj (para pruebas). */
  ahora?: () => Date;
}

export class ErrorRoles extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const MENSAJE_SIN_BD = "La administración de roles requiere la base de datos y no está disponible en este modo.";
const MENSAJE_SIN_MIGRACION = "Los roles por empresa aún no están instalados en la base de datos. Pida al administrador del sistema aplicar la migración.";
const NOMBRES_ROLES_BASE: readonly RolBase[] = ["Administrador", "Profesional", "Contador"];
export const LONGITUD_MAX_NOMBRE_ROL = 60;

const esEsquemaFaltante = (err: any): boolean =>
  err?.errno === 1146 || err?.errno === 1054 || err?.code === "ER_NO_SUCH_TABLE" || err?.code === "ER_BAD_FIELD_ERROR";
const esDuplicado = (err: any): boolean => err?.errno === 1062 || err?.code === "ER_DUP_ENTRY";

// ---------------------------------------------------------------------------------------------------
// Validaciones puras
// ---------------------------------------------------------------------------------------------------

export type Validacion<T> = { ok: true; valor: T } | { ok: false; error: string };

/** Clave para comparar nombres sin distinguir mayúsculas ni tildes (como la collation de la tabla). */
export function claveNombreRol(nombre: string): string {
  return nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Nombre recortado, de 1 a 60 caracteres, sin caracteres de control y distinto de un rol base. */
export function validarNombreRol(valor: unknown): Validacion<string> {
  if (typeof valor !== "string") return { ok: false, error: "El nombre del rol es obligatorio." };
  const recortado = valor.trim();
  if (!recortado) return { ok: false, error: "El nombre del rol es obligatorio." };
  // Antes de colapsar espacios: un salto de línea o tabulación en medio no se acepta.
  if (/[\u0000-\u001f\u007f]/.test(recortado)) return { ok: false, error: "El nombre del rol contiene caracteres no válidos." };
  const nombre = recortado.replace(/ {2,}/g, " ");
  if (nombre.length > LONGITUD_MAX_NOMBRE_ROL) return { ok: false, error: `El nombre del rol no puede superar ${LONGITUD_MAX_NOMBRE_ROL} caracteres.` };
  if (NOMBRES_ROLES_BASE.some(r => claveNombreRol(r) === claveNombreRol(nombre))) {
    return { ok: false, error: "Ese nombre está reservado para un rol del sistema. Elija otro." };
  }
  return { ok: true, valor: nombre };
}

/** ¿Ya hay un rol de la empresa con ese nombre (ignorando mayúsculas y tildes)? `ignorarId` = el propio rol al editar. */
export function nombreRolEnUso(nombre: string, existentes: ReadonlyArray<{ id: number; nombre: string }>, ignorarId?: number): boolean {
  const clave = claveNombreRol(nombre);
  return existentes.some(e => e.id !== ignorarId && claveNombreRol(e.nombre) === clave);
}

export function validarRolBaseEditable(valor: unknown): Validacion<RolBaseEditable> {
  if (typeof valor === "string" && (ROLES_BASE_EDITABLES as readonly string[]).includes(valor)) {
    return { ok: true, valor: valor as RolBaseEditable };
  }
  return { ok: false, error: "El rol base debe ser Profesional o Contador." };
}

/** Módulos válidos, sin repetidos, todos permitidos por el rol base y al menos uno. Rechaza (no recorta en silencio). */
export function validarModulosRol(rolBase: RolBase, valor: unknown): Validacion<ModuloId[]> {
  if (!Array.isArray(valor)) return { ok: false, error: "Indique los módulos del rol." };
  if (valor.length > 200) return { ok: false, error: "Lista de módulos no válida." };
  const vistos = new Set<ModuloId>();
  for (const m of valor) {
    if (!esModuloId(m)) return { ok: false, error: "Hay un módulo que no existe." };
    vistos.add(m);
  }
  const permitidos = MODULOS_POR_ROL_BASE[rolBase];
  const fuera = [...vistos].filter(m => !permitidos.includes(m));
  if (fuera.length > 0) {
    const nombres = fuera.map(id => MODULOS.find(x => x.id === id)?.nombre ?? id).join(", ");
    return { ok: false, error: `El rol base ${rolBase} no puede acceder a: ${nombres}.` };
  }
  if (vistos.size === 0) return { ok: false, error: "Seleccione al menos un módulo." };
  // En el orden de MODULOS para que el resultado no dependa del orden en que llegó.
  return { ok: true, valor: MODULOS.map(m => m.id).filter(id => vistos.has(id)) };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** POST /api/roles: nombre, rol base y módulos. */
export function validarCrearRol(body: unknown): Validacion<GuardarRolPeticion> {
  if (!esObjeto(body)) return { ok: false, error: "Datos del rol no válidos." };
  const nombre = validarNombreRol(body.nombre);
  if (nombre.ok === false) return nombre;
  const rolBase = validarRolBaseEditable(body.rolBase);
  if (rolBase.ok === false) return rolBase;
  const modulos = validarModulosRol(rolBase.valor, body.modulos);
  if (modulos.ok === false) return modulos;
  return { ok: true, valor: { nombre: nombre.valor, rolBase: rolBase.valor, modulos: modulos.valor } };
}

/** PUT /api/roles/:id: el rol base del rol NO cambia (se ignora el del body) y manda para validar los módulos. */
export function validarEditarRol(body: unknown, rolBaseDelRol: RolBase): Validacion<{ nombre: string; modulos: ModuloId[] }> {
  if (!esObjeto(body)) return { ok: false, error: "Datos del rol no válidos." };
  const nombre = validarNombreRol(body.nombre);
  if (nombre.ok === false) return nombre;
  const modulos = validarModulosRol(rolBaseDelRol, body.modulos);
  if (modulos.ok === false) return modulos;
  return { ok: true, valor: { nombre: nombre.valor, modulos: modulos.valor } };
}

/** PUT /api/roles/base/:rolBase: solo los módulos. */
export function validarModulosRolBase(rolBase: unknown, body: unknown): Validacion<{ rolBase: RolBaseEditable; modulos: ModuloId[] }> {
  const base = validarRolBaseEditable(rolBase);
  if (base.ok === false) return base;
  if (!esObjeto(body)) return { ok: false, error: "Datos del rol no válidos." };
  const modulos = validarModulosRol(base.valor, body.modulos);
  if (modulos.ok === false) return modulos;
  return { ok: true, valor: { rolBase: base.valor, modulos: modulos.valor } };
}

/** Entero positivo de un parámetro de ruta o del body (número o texto numérico); null si no lo es. */
export function enteroPositivo(valor: unknown): number | null {
  const n = typeof valor === "string" && /^\d+$/.test(valor.trim()) ? Number(valor.trim()) : valor;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

// ---------------------------------------------------------------------------------------------------
// Rol de un usuario en POST /api/users (decisión pura)
// ---------------------------------------------------------------------------------------------------

export type IdRolSolicitado =
  | { tipo: "sin-cambio" }          // el body no trae idRol (cliente anterior, Mi perfil): no se toca
  | { tipo: "ninguno" }             // idRol null: el rol base tal cual
  | { tipo: "rol"; id: number }     // un rol de la empresa
  | { tipo: "invalido" };

export function interpretarIdRol(valor: unknown): IdRolSolicitado {
  if (valor === undefined) return { tipo: "sin-cambio" };
  if (valor === null) return { tipo: "ninguno" };
  const id = enteroPositivo(valor);
  return id === null ? { tipo: "invalido" } : { tipo: "rol", id };
}

export interface EntradaRolUsuario {
  /** Quien guarda es el Administrador de la empresa o el SaaS admin (los únicos que cambian rol e idRol). */
  esAdmin: boolean;
  /** Usuario antes del cambio; null si es un alta. */
  existente: { rol: string; idRol: number | null; idCompania: number } | null;
  /** Empresa en la que quedará el usuario. */
  idCompaniaFinal: number;
  /** `rol` del body (ya validado como uno de los tres) o undefined si no vino. */
  rolSolicitado: string | undefined;
  idRol: IdRolSolicitado;
  /** Resultado de buscar el rol pedido en la empresa final (solo cuando idRol.tipo === "rol"); null = no existe. */
  rolResuelto: { rolBase: RolBase; idRolAGuardar: number | null } | null;
}

export type DecisionRolUsuario = { ok: true; rol: string; idRol: number | null } | { ok: false; error: string };

/**
 * Qué `rol` e `idRol` quedan guardados:
 *  - Un no administrador nunca cambia ninguno de los dos (conservan lo guardado).
 *  - Con idRol de un rol de la empresa, el rol base sale de ese rol e ignora `rol` del body.
 *  - idRol null: el rol base tal cual (`rol` del body).
 *  - idRol ausente: al crear, rol base; al editar se conserva el idRol, salvo que el rol base cambie de rol o de
 *    empresa (entonces ya no corresponde y pasa a NULL).
 */
export function decidirRolUsuario(e: EntradaRolUsuario): DecisionRolUsuario {
  if (!e.esAdmin) {
    if (!e.existente) return { ok: false, error: "No autorizado." };
    return { ok: true, rol: e.existente.rol, idRol: e.existente.idRol };
  }
  if (e.idRol.tipo === "invalido") return { ok: false, error: "Rol no válido." };
  if (e.idRol.tipo === "rol") {
    if (!e.rolResuelto) return { ok: false, error: "El rol seleccionado no existe en esta empresa." };
    return { ok: true, rol: e.rolResuelto.rolBase, idRol: e.rolResuelto.idRolAGuardar };
  }
  if (!e.rolSolicitado || !esRolBase(e.rolSolicitado)) return { ok: false, error: "Rol no válido." };
  if (e.idRol.tipo === "ninguno" || !e.existente) return { ok: true, rol: e.rolSolicitado, idRol: null };
  const conserva = e.existente.rol === e.rolSolicitado && e.existente.idCompania === e.idCompaniaFinal;
  return { ok: true, rol: e.rolSolicitado, idRol: conserva ? e.existente.idRol : null };
}

// ---------------------------------------------------------------------------------------------------
// Acceso a datos (server.ts también usa estas dos funciones)
// ---------------------------------------------------------------------------------------------------

const modulosValidos = (filas: any[]): ModuloId[] => filas.map(f => String(f.modulo)).filter(esModuloId);

/**
 * Módulos guardados del rol de un usuario, o null si no hay fila de rol (rigen los de omisión del rol base).
 * Falla cerrado: un idRol que no existe, es de otra empresa o de otro rol base da una lista vacía.
 * Sin las tablas (migración sin aplicar) no hay roles: null. Cualquier otro error se propaga.
 * No se cargan para el Administrador (nunca se restringe). Solo comparaciones con parámetros, sin JOIN de textos.
 */
export async function cargarModulosDeUsuario(
  conn: Conexion,
  u: { idCompania: number; rol: string; idRol: number | null }
): Promise<ModuloId[] | null> {
  if (u.rol === "Administrador") return null;
  try {
    let idFila: number | null = null;
    if (u.idRol != null) {
      const [filas] = await conn.query("SELECT id, idCompania, rolBase FROM roles_compania WHERE id = ?", [u.idRol]);
      const f = (filas as any[])[0];
      if (!f || Number(f.idCompania) !== Number(u.idCompania) || String(f.rolBase) !== u.rol) return [];
      idFila = Number(f.id);
    } else {
      const [filas] = await conn.query("SELECT id FROM roles_compania WHERE idCompania = ? AND rolBase = ? AND esSistema = 1 LIMIT 1", [u.idCompania, u.rol]);
      const f = (filas as any[])[0];
      if (!f) return null;
      idFila = Number(f.id);
    }
    const [mods] = await conn.query("SELECT modulo FROM rol_modulos WHERE idRol = ?", [idFila]);
    return modulosValidos(mods as any[]);
  } catch (err: any) {
    if (esEsquemaFaltante(err)) return null;
    throw err;
  }
}

/**
 * Busca un rol por id DENTRO de la empresa. Los roles base personalizados (esSistema) no se asignan por id: se
 * normalizan a idRol NULL (sus usuarios siguen con el rol base). Con `bloquear` toma un bloqueo compartido de la
 * fila: hay que llamarlo dentro de la transacción que guarda al usuario, así DELETE /api/roles/:id (que bloquea la
 * fila) no puede borrar el rol entre la validación y la escritura.
 */
export async function resolverRolDeUsuario(
  conn: Conexion, idCompania: number, idRol: number, bloquear: boolean
): Promise<{ rolBase: RolBase; idRolAGuardar: number | null } | null> {
  const [filas] = await conn.query(
    `SELECT id, rolBase, esSistema FROM roles_compania WHERE id = ? AND idCompania = ?${bloquear ? " LOCK IN SHARE MODE" : ""}`,
    [idRol, idCompania]
  );
  const f = (filas as any[])[0];
  if (!f) return null;
  const rolBase = String(f.rolBase);
  if (!esRolBase(rolBase) || rolBase === "Administrador") return null;
  return { rolBase, idRolAGuardar: Number(f.esSistema) === 1 ? null : Number(f.id) };
}

// ---------------------------------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------------------------------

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

interface FilaRol { id: number; nombre: string; rolBase: RolBase; esSistema: boolean }

async function cargarRoles(conn: Conexion, idCompania: number): Promise<{ roles: FilaRol[]; modulos: Map<number, string[]> }> {
  const [filas] = await conn.query("SELECT id, nombre, rolBase, esSistema FROM roles_compania WHERE idCompania = ? ORDER BY nombre", [idCompania]);
  const roles: FilaRol[] = (filas as any[]).map(f => ({ id: Number(f.id), nombre: String(f.nombre), rolBase: String(f.rolBase) as RolBase, esSistema: Number(f.esSistema) === 1 }));
  const modulos = new Map<number, string[]>();
  if (roles.length > 0) {
    const [mods] = await conn.query("SELECT idRol, modulo FROM rol_modulos WHERE idRol IN (?)", [roles.map(r => r.id)]);
    for (const m of mods as any[]) {
      const lista = modulos.get(Number(m.idRol)) ?? [];
      lista.push(String(m.modulo));
      modulos.set(Number(m.idRol), lista);
    }
  }
  return { roles, modulos };
}

/** Lista completa: primero los tres base (Administrador, Profesional, Contador) y luego los propios por nombre. */
export async function listarRolesDeCompania(conn: Conexion, idCompania: number): Promise<RolCompania[]> {
  const { roles, modulos } = await cargarRoles(conn, idCompania);
  const [conteos] = await conn.query("SELECT rol, idRol, COUNT(*) AS n FROM usuarios WHERE idCompania = ? GROUP BY rol, idRol", [idCompania]);
  const usuariosDe = (pred: (rol: string, idRol: number | null) => boolean): number =>
    (conteos as any[]).reduce((t, c) => t + (pred(String(c.rol), c.idRol == null ? null : Number(c.idRol)) ? Number(c.n) : 0), 0);

  const resultado: RolCompania[] = [{
    id: null, nombre: "Administrador", rolBase: "Administrador", esSistema: true, editable: false,
    modulos: [...MODULOS_POR_ROL_BASE.Administrador], usuarios: usuariosDe(rol => rol === "Administrador")
  }];
  for (const base of ROLES_BASE_EDITABLES) {
    const fila = roles.find(r => r.esSistema && r.rolBase === base);
    resultado.push({
      id: fila ? fila.id : null, nombre: base, rolBase: base, esSistema: true, editable: true,
      modulos: modulosEfectivos(base, fila ? (modulos.get(fila.id) ?? []) : null),
      usuarios: usuariosDe((rol, idRol) => rol === base && (idRol === null || (fila !== undefined && idRol === fila.id)))
    });
  }
  for (const r of roles.filter(x => !x.esSistema)) {
    resultado.push({
      id: r.id, nombre: r.nombre, rolBase: r.rolBase, esSistema: false, editable: true,
      modulos: modulosEfectivos(r.rolBase, modulos.get(r.id) ?? []),
      usuarios: usuariosDe((_rol, idRol) => idRol === r.id)
    });
  }
  return resultado;
}

export function registrarRutasRoles(app: express.Express, deps: DependenciasRoles): void {
  const reloj = deps.ahora ?? (() => new Date());

  const responderError = (res: express.Response, err: any, contexto: string) => {
    if (err instanceof ErrorRoles) return res.status(err.status).json({ error: err.message });
    if (esEsquemaFaltante(err)) return res.status(503).json({ error: MENSAJE_SIN_MIGRACION });
    if (esDuplicado(err)) return res.status(409).json({ error: "Ya existe un rol con ese nombre." });
    // Bloqueo mutuo entre dos cambios simultáneos: MySQL deshizo uno, basta con reintentar.
    if (err?.errno === 1213 || err?.errno === 1205) return res.status(409).json({ error: "Otro cambio se estaba guardando. Intente de nuevo." });
    console.error(`[Roles] ${contexto}:`, err?.code || "", err?.message || err);
    return res.status(500).json({ error: "No se pudo completar la operación de roles. Intente de nuevo." });
  };

  interface Contexto { req: express.Request; res: express.Response; sesion: SessionPayload; pool: Pool; idCompania: number }

  /** Exige sesión de Administrador (de empresa o SaaS) y BD; resuelve la empresa (solo el SaaS admin elige otra). */
  const ruta = (contexto: string, manejador: (c: Contexto) => Promise<void>): express.RequestHandler =>
    async (req, res) => {
      try {
        const sesion = (req as any).session as SessionPayload | undefined;
        if (!sesion) return void res.status(401).json({ error: "No autenticado. Inicie sesión de nuevo." });
        if (sesion.rol !== "Administrador") return void res.status(403).json({ error: "Solo el Administrador puede gestionar los roles." });
        const pool = deps.pool();
        if (!pool) return void res.status(503).json({ error: MENSAJE_SIN_BD });

        let idCompania = sesion.idCompania;
        const pedida = req.query.idCompania;
        if (pedida !== undefined) {
          const id = enteroPositivo(pedida);
          if (id === null) return void res.status(400).json({ error: "Empresa no válida." });
          if (id !== sesion.idCompania) {
            if (!isSaasAdmin(sesion)) return void res.status(403).json({ error: "No autorizado." });
            idCompania = id;
          }
        }
        if (idCompania !== sesion.idCompania) {
          const [filas] = await pool.query("SELECT id_compania FROM companias WHERE id_compania = ?", [idCompania]);
          if ((filas as any[]).length === 0) return void res.status(404).json({ error: "Empresa no encontrada." });
        }
        await manejador({ req, res, sesion, pool, idCompania });
      } catch (err) {
        responderError(res, err, contexto);
      }
    };

  const rolParaApi = async (conn: Conexion, idCompania: number, predicado: (r: RolCompania) => boolean): Promise<RolCompania> => {
    const rol = (await listarRolesDeCompania(conn, idCompania)).find(predicado);
    if (!rol) throw new ErrorRoles("Rol no encontrado.", 404);
    return rol;
  };

  const invalidarUsuarios = (filas: any[]) => {
    for (const f of filas) deps.invalidarUsuario(Number(f.id_usuario));
  };

  const insertarModulos = async (conn: Conexion, idRol: number, modulos: readonly ModuloId[]) => {
    await conn.query("INSERT INTO rol_modulos (idRol, modulo) VALUES ?", [modulos.map(m => [idRol, m])]);
  };

  app.get("/api/roles", deps.requireAuth, ruta("Listar roles", async ({ res, pool, idCompania }) => {
    res.json({ roles: await listarRolesDeCompania(pool, idCompania) });
  }));

  app.post("/api/roles", deps.requireAuth, ruta("Crear rol", async ({ req, res, sesion, pool, idCompania }) => {
    const v = validarCrearRol(req.body);
    if (v.ok === false) throw new ErrorRoles(v.error, 400);
    const idNuevo = await enTransaccion(pool, sesion.userId, async conn => {
      // Bloquea los roles de la empresa: dos altas con el mismo nombre se serializan (y el UNIQUE es la red de seguridad).
      const [existentes] = await conn.query("SELECT id, nombre FROM roles_compania WHERE idCompania = ? FOR UPDATE", [idCompania]);
      if (nombreRolEnUso(v.valor.nombre, (existentes as any[]).map(e => ({ id: Number(e.id), nombre: String(e.nombre) })))) {
        throw new ErrorRoles("Ya existe un rol con ese nombre.", 409);
      }
      const [resultado] = await conn.query(
        "INSERT INTO roles_compania (idCompania, nombre, rolBase, esSistema, creadoEn) VALUES (?, ?, ?, 0, ?)",
        [idCompania, v.valor.nombre, v.valor.rolBase, reloj().toISOString()]
      );
      const id = Number((resultado as any).insertId);
      await insertarModulos(conn, id, v.valor.modulos);
      return id;
    });
    res.status(201).json({ rol: await rolParaApi(pool, idCompania, r => r.id === idNuevo) });
  }));

  // Antes que /api/roles/:id para dejar claro que "base" no es un id (los segmentos difieren, pero así se lee mejor).
  app.put("/api/roles/base/:rolBase", deps.requireAuth, ruta("Ajustar rol base", async ({ req, res, sesion, pool, idCompania }) => {
    const v = validarModulosRolBase(req.params.rolBase, req.body);
    if (v.ok === false) throw new ErrorRoles(v.error, 400);
    const { rolBase, modulos } = v.valor;
    await enTransaccion(pool, sesion.userId, async conn => {
      const [filas] = await conn.query(
        "SELECT id FROM roles_compania WHERE idCompania = ? AND rolBase = ? AND esSistema = 1 FOR UPDATE", [idCompania, rolBase]
      );
      let id: number;
      if ((filas as any[]).length > 0) {
        id = Number((filas as any[])[0].id);
        await conn.query("DELETE FROM rol_modulos WHERE idRol = ?", [id]);
      } else {
        try {
          const [resultado] = await conn.query(
            "INSERT INTO roles_compania (idCompania, nombre, rolBase, esSistema, creadoEn) VALUES (?, ?, ?, 1, ?)",
            [idCompania, rolBase, rolBase, reloj().toISOString()]
          );
          id = Number((resultado as any).insertId);
        } catch (err: any) {
          // Otra edición creó la fila a la vez (UNIQUE por nombre): que reintente y la encuentre.
          if (esDuplicado(err)) throw new ErrorRoles("Otro cambio se estaba guardando. Intente de nuevo.", 409);
          throw err;
        }
      }
      await insertarModulos(conn, id, modulos);
    });
    const [afectados] = await pool.query(
      "SELECT id_usuario FROM usuarios WHERE idCompania = ? AND rol = ? AND idRol IS NULL", [idCompania, rolBase]
    );
    invalidarUsuarios(afectados as any[]);
    res.json({ rol: await rolParaApi(pool, idCompania, r => r.esSistema && r.rolBase === rolBase) });
  }));

  app.put("/api/roles/:id", deps.requireAuth, ruta("Editar rol", async ({ req, res, sesion, pool, idCompania }) => {
    const id = enteroPositivo(req.params.id);
    if (id === null) throw new ErrorRoles("Rol no válido.", 400);
    await enTransaccion(pool, sesion.userId, async conn => {
      const [filas] = await conn.query("SELECT id, nombre, rolBase, esSistema FROM roles_compania WHERE id = ? AND idCompania = ? FOR UPDATE", [id, idCompania]);
      const fila = (filas as any[])[0];
      if (!fila) throw new ErrorRoles("Rol no encontrado.", 404);
      if (Number(fila.esSistema) === 1) throw new ErrorRoles("Los roles del sistema no se renombran: ajuste sus módulos desde «Rol base».", 400);
      const rolBase = String(fila.rolBase);
      if (!esRolBase(rolBase) || rolBase === "Administrador") throw new ErrorRoles("El rol base de este rol no es válido.", 400);
      const v = validarEditarRol(req.body, rolBase);
      if (v.ok === false) throw new ErrorRoles(v.error, 400);
      const [otros] = await conn.query("SELECT id, nombre FROM roles_compania WHERE idCompania = ? FOR UPDATE", [idCompania]);
      if (nombreRolEnUso(v.valor.nombre, (otros as any[]).map(e => ({ id: Number(e.id), nombre: String(e.nombre) })), id)) {
        throw new ErrorRoles("Ya existe un rol con ese nombre.", 409);
      }
      await conn.query("UPDATE roles_compania SET nombre = ? WHERE id = ? AND idCompania = ?", [v.valor.nombre, id, idCompania]);
      await conn.query("DELETE FROM rol_modulos WHERE idRol = ?", [id]);
      await insertarModulos(conn, id, v.valor.modulos);
    });
    const [afectados] = await pool.query("SELECT id_usuario FROM usuarios WHERE idRol = ? AND idCompania = ?", [id, idCompania]);
    invalidarUsuarios(afectados as any[]);
    res.json({ rol: await rolParaApi(pool, idCompania, r => r.id === id) });
  }));

  app.delete("/api/roles/:id", deps.requireAuth, ruta("Eliminar rol", async ({ req, res, sesion, pool, idCompania }) => {
    const id = enteroPositivo(req.params.id);
    if (id === null) throw new ErrorRoles("Rol no válido.", 400);
    await enTransaccion(pool, sesion.userId, async conn => {
      // Bloquea el rol y luego a sus usuarios: una asignación concurrente (POST /api/users toma un bloqueo compartido
      // de la fila del rol) espera a este borrado y ya no encuentra el rol, o este ve al usuario asignado y se detiene.
      const [filas] = await conn.query("SELECT id, esSistema FROM roles_compania WHERE id = ? AND idCompania = ? FOR UPDATE", [id, idCompania]);
      const fila = (filas as any[])[0];
      if (!fila) throw new ErrorRoles("Rol no encontrado.", 404);
      if (Number(fila.esSistema) === 1) throw new ErrorRoles("Los roles del sistema no se pueden eliminar.", 400);
      const [usuarios] = await conn.query("SELECT id_usuario FROM usuarios WHERE idRol = ? FOR UPDATE", [id]);
      const n = (usuarios as any[]).length;
      if (n > 0) throw new ErrorRoles(`No se puede eliminar: ${n === 1 ? "hay 1 usuario" : `hay ${n} usuarios`} con este rol. Cámbieles el rol primero.`, 409);
      await conn.query("DELETE FROM rol_modulos WHERE idRol = ?", [id]);
      await conn.query("DELETE FROM roles_compania WHERE id = ? AND idCompania = ?", [id, idCompania]);
    });
    res.json({ ok: true });
  }));
}
