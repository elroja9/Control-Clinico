// Regla "una empresa nunca se queda sin Administrador activo" para POST /api/users (puro, sin Express/MySQL).
// server/estadoUsuario.ts tiene una regla parecida pero solo para la empresa de plataforma y en el panel SaaS.

export interface EntradaUltimoAdministrador {
  /** Usuario antes del cambio; null si es un alta. */
  existente: { rol: string; activo: boolean; idCompania: number } | null;
  /** Estado que quedaría guardado. */
  nuevo: { rol: string; activo: boolean; idCompania: number };
  /** Administradores activos de la empresa del usuario SIN contar al usuario afectado (leídos con bloqueo). */
  otrosAdministradoresActivos: number;
}

export interface DecisionUltimoAdministrador {
  permitido: boolean;
  /** Mensaje para el cliente cuando se rechaza. */
  error?: string;
}

export const MENSAJE_ULTIMO_ADMINISTRADOR =
  "Debe quedar al menos un Administrador activo en la empresa. Asigne ese rol a otro usuario antes de quitárselo o desactivar a este.";

/**
 * Rechaza el cambio solo si el usuario era un Administrador activo, deja de serlo (cambia de rol, se desactiva o
 * se va a otra empresa) y no queda ningún otro Administrador activo en su empresa. Las altas y las ediciones que
 * no le quitan el cargo siempre pasan.
 */
export function decidirUltimoAdministrador(e: EntradaUltimoAdministrador): DecisionUltimoAdministrador {
  const ex = e.existente;
  if (!ex || ex.rol !== "Administrador" || !ex.activo) return { permitido: true };
  const sigueSiendoAdmin = e.nuevo.rol === "Administrador" && e.nuevo.activo && e.nuevo.idCompania === ex.idCompania;
  if (sigueSiendoAdmin) return { permitido: true };
  if (e.otrosAdministradoresActivos >= 1) return { permitido: true };
  return { permitido: false, error: MENSAJE_ULTIMO_ADMINISTRADOR };
}

// Conexión de mysql2 (server.ts usa `connection: any` en sus transacciones).
type Conexion = any;

/**
 * Bloquea (FOR UPDATE) a TODOS los administradores activos de la empresa, siempre en el mismo orden (id), y
 * devuelve sus ids. Dos transacciones que quiten el cargo a administradores distintos se serializan en vez de
 * leer ambas "queda otro" y dejar la empresa sin ninguno. Debe llamarse dentro de la transacción que escribe.
 */
export async function bloquearAdministradoresActivos(conn: Conexion, idCompania: number): Promise<number[]> {
  const [rows] = await conn.query(
    "SELECT id_usuario FROM usuarios WHERE idCompania = ? AND rol = 'Administrador' AND activo = 1 ORDER BY id_usuario FOR UPDATE",
    [idCompania]
  );
  return (rows as any[]).map(r => Number(r.id_usuario));
}

/** Cuántos administradores activos hay aparte del usuario afectado, dada la lista que devolvió el bloqueo. */
export function otrosAdministradores(idsAdministradoresActivos: readonly number[], idUsuario: number): number {
  return idsAdministradoresActivos.filter(id => id !== idUsuario).length;
}
