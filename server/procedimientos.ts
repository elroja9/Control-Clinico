// Acceso a los procedimientos almacenados financieros (db/procedimientos/*.sql): llamada, traducción de
// sus errores a respuestas HTTP y control de la versión instalada. Ver docs/procedimientos-almacenados.md.
//
// Los procedimientos NUNCA abren ni cierran transacciones: la transacción es de Node (getConnection →
// beginTransaction → fijarUsuarioAuditoria → llamarProcedimiento → commit; ante error, rollback).

import fs from "fs";
import path from "path";
import { mensajePeriodoCerrado } from "./cxpReglas";
import { mensajeErrorPublico } from "./seguridadHttp";

/** Lo mínimo que se usa de una conexión de mysql2/promise (permite probarlo sin base de datos). */
export interface ConexionSql {
  query(...args: any[]): Promise<any>;
}

const NOMBRE_VALIDO = /^[a-z][a-z0-9_]*$/i;

/** Deja en @usuario_app quién hace la operación: lo leen los triggers de auditoría. */
export async function fijarUsuarioAuditoria(connection: ConexionSql, usuario: string): Promise<void> {
  await connection.query("SET @usuario_app = ?", [usuario]);
}

/**
 * CALL nombre(?, ?, ...). Devuelve los conjuntos de resultados (los SELECT finales del procedimiento) en
 * orden; cada uno es un arreglo de filas. Un procedimiento sin SELECT devuelve [].
 */
export async function llamarProcedimiento(connection: ConexionSql, nombre: string, params: unknown[]): Promise<any[][]> {
  if (!NOMBRE_VALIDO.test(nombre)) throw new Error(`Nombre de procedimiento inválido: ${nombre}`);
  const marcas = params.map(() => "?").join(", ");
  const [resultado] = await connection.query(`CALL ${nombre}(${marcas})`, params.map(p => (p === undefined ? null : p)));
  return Array.isArray(resultado) ? (resultado as any[]).filter(Array.isArray) : [];
}

/** Primera fila del conjunto `indice` de resultados, o undefined. */
export function primeraFila(conjuntos: any[][], indice = 0): any {
  return conjuntos[indice]?.[0];
}

// --- Errores ---

export type CodigoProcedimiento = "E400" | "E403" | "E404" | "E409" | "E409P" | "E503";

const ESTADO_HTTP: Record<CodigoProcedimiento, number> = { E400: 400, E403: 403, E404: 404, E409: 409, E409P: 409, E503: 503 };

export interface ErrorProcedimiento {
  status: number;
  error: string;
  /** "PERIODO_CERRADO" cuando el frontend debe pedir confirmación y reenviar con confirmarPeriodoCerrado. */
  requiereConfirmacion?: "PERIODO_CERRADO";
  /** Código del procedimiento (E4xx/E503) o null si el error no vino de un procedimiento. */
  codigo: CodigoProcedimiento | null;
}

/**
 * Texto que sustituye a una clave corta del mensaje. Cuando un mensaje no cabe en los 128 caracteres de
 * MESSAGE_TEXT, el procedimiento señala `<CODIGO>|<CLAVE>|<arg1>|<arg2>...` y la ruta pasa aquí el texto
 * completo (cadena fija o función de los argumentos).
 */
export type Sustituciones = Record<string, string | ((args: string[]) => string)>;

/** Texto del 409 cuando clasificar un bien de capital afecta un D-101 ya cerrado. */
export function mensajeDepreciacionCerrada(periodo: string): string {
  return `Este bien de capital afecta el D-101 del ${periodo}, que ya está cerrado. Si continúa, esa declaración quedará desactualizada y habrá que rectificarla con su contador.`;
}

/** Texto de un período cerrado a partir de lo que devuelve el procedimiento (tipo 'D104' | 'D101' | 'BIEN'). */
export function mensajeDePeriodoCerrado(tipo: string, periodo: string): string {
  return tipo === "BIEN" ? mensajeDepreciacionCerrada(periodo) : mensajePeriodoCerrado(tipo === "D104" ? "D104" : "D101", periodo);
}

export function mensajeProcedimientosFaltantes(version: string | null): string {
  return `Faltan los procedimientos almacenados de la base de datos (versión ${version ?? "desconocida"}). Ejecute npm run db:procedimientos.`;
}

/**
 * Traduce el error de mysql2 al {status, error} de la respuesta HTTP.
 *  - 'E404|Cuenta por pagar no encontrada.'  →  404 y ese texto.
 *  - 'E409P|D104|2026-11'                    →  409 {requiereConfirmacion:'PERIODO_CERRADO'} con el texto del período.
 *  - 'E409P|BIEN|2026'                       →  ídem para un D-101 afectado por un bien de capital.
 *  - procedimiento inexistente (1305)        →  503 con la instrucción de instalar.
 *  - cualquier otro error                    →  500 con su mensaje, o uno genérico si es de BD o de sistema.
 */
export function errorDeProcedimiento(err: any, sustituciones: Sustituciones = {}, versionEsperada: string | null = null): ErrorProcedimiento {
  const texto = String(err?.sqlMessage ?? err?.message ?? err ?? "");
  const m = /^(E400|E403|E404|E409P|E409|E503)\|([\s\S]*)$/.exec(texto);
  if (m) {
    const codigo = m[1] as CodigoProcedimiento;
    const partes = m[2].split("|");
    if (codigo === "E409P") {
      return { status: 409, error: mensajeDePeriodoCerrado(partes[0], partes[1] ?? ""), requiereConfirmacion: "PERIODO_CERRADO", codigo };
    }
    const sustituto = sustituciones[partes[0]];
    const error = sustituto === undefined ? m[2] : typeof sustituto === "function" ? sustituto(partes.slice(1)) : sustituto;
    return { status: ESTADO_HTTP[codigo], error, codigo };
  }
  if (err?.errno === 1305 || err?.code === "ER_SP_DOES_NOT_EXIST") {
    return { status: 503, error: mensajeProcedimientosFaltantes(versionEsperada), codigo: null };
  }
  // Otros errores: no se filtra el texto crudo de MySQL ni del sistema (queda en el log del servidor).
  return { status: 500, error: mensajeErrorPublico(err), codigo: null };
}

/** Cuerpo JSON de la respuesta de un ErrorProcedimiento (misma forma que ya maneja el frontend). */
export function cuerpoDeError(e: ErrorProcedimiento): { error: string; requiereConfirmacion?: "PERIODO_CERRADO" } {
  return e.requiereConfirmacion ? { error: e.error, requiereConfirmacion: e.requiereConfirmacion } : { error: e.error };
}

// --- Versión instalada ---

export interface EstadoProcedimientos {
  esperada: string | null;
  instalada: string | null;
  ok: boolean;
}

/** Versión que trae db/procedimientos/version.json (texto JSON) o null si no es válido. */
export function parsearVersion(texto: string): string | null {
  try {
    const v = JSON.parse(texto)?.version;
    return typeof v === "string" && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

/** Versión esperada, leída de db/procedimientos/version.json (relativa a la carpeta de trabajo del servidor). */
export function leerVersionEsperada(ruta: string = path.join(process.cwd(), "db", "procedimientos", "version.json")): string | null {
  try {
    return parsearVersion(fs.readFileSync(ruta, "utf8"));
  } catch {
    return null;
  }
}

export function estadoDeVersiones(esperada: string | null, instalada: string | null): EstadoProcedimientos {
  return { esperada, instalada, ok: esperada !== null && instalada === esperada };
}

/** Compara la versión esperada con la de esquema_procedimientos (null si la tabla no existe o está vacía). */
export async function consultarEstadoProcedimientos(connection: ConexionSql, esperada: string | null): Promise<EstadoProcedimientos> {
  let instalada: string | null = null;
  try {
    const [rows] = await connection.query("SELECT version FROM esquema_procedimientos WHERE id = 1");
    instalada = (rows as any[])[0]?.version ?? null;
  } catch {
    instalada = null;
  }
  return estadoDeVersiones(esperada, instalada);
}
