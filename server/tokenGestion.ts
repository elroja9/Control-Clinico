// Token de gestión de la cita: la credencial del enlace público /agendar/gestion/<token> con que el paciente
// consulta, cancela o reprograma su cita sin iniciar sesión. En la base solo se guarda su hash SHA-256
// (citas.tokenGestionHash), así que una fuga de la base no permite gestionar citas.
import { createHash, randomBytes } from "node:crypto";

/** Ruta relativa a la app del enlace de gestión de una cita. */
export const RUTA_GESTION_CITA = "/agendar/gestion";

/** 32 bytes aleatorios en hex (64 caracteres): el valor que viaja en el enlace. */
export function generarTokenGestion(): string {
  return randomBytes(32).toString("hex");
}

/** SHA-256 en hex (64 caracteres) del token: lo que se guarda y se busca en la base. */
export function hashTokenGestion(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Enlace relativo a la app para un token (la URL absoluta la arma quien conoce la URL pública). */
export function enlaceGestionRelativo(token: string): string {
  return `${RUTA_GESTION_CITA}/${token}`;
}

/**
 * Enlace absoluto a partir de la URL pública de la app (parámetro del sistema). Devuelve null si la URL falta o
 * no es http(s): el enlace se omite en lugar de inventar un dominio.
 */
export function enlaceGestionAbsoluto(urlPublica: string | null | undefined, token: string): string | null {
  const base = String(urlPublica ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(base)) return null;
  return `${base}${enlaceGestionRelativo(token)}`;
}
