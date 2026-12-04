// Seguridad HTTP: bloqueo de archivos internos, cabeceras de seguridad y mensajes de error públicos.
import type { Request, Response, NextFunction } from "express";

const MENSAJE_ERROR_GENERICO = "Ocurrió un error interno. Intente de nuevo o contacte al soporte.";

/**
 * Responde 404 a cualquier petición de archivos internos del build (.cjs y .map). Sin esto,
 * express.static(dist) publicaría el código del servidor (server.cjs y su mapa de fuentes).
 */
export function bloquearArchivosInternos(req: Request, res: Response, next: NextFunction): void {
  if (/\.(cjs|map)$/i.test(req.path)) {
    res.status(404).type("text/plain").send("No encontrado");
    return;
  }
  next();
}

/**
 * Cabeceras de seguridad en todas las respuestas. La CSP se limita a frame-ancestors, base-uri y
 * object-src a propósito: restringir script/style/img/connect rompería Google Maps, los estilos
 * inline y los logos data:. Las rutas que fijen su propio Cache-Control pueden sobrescribir el de /api/.
 */
export function cabecerasSeguridad(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), usb=(), payment=()");
  // Datos clínicos: nunca deben quedar en cachés del navegador ni de intermediarios.
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
}

/** True si el error proviene de la base de datos o del sistema (detalles internos que no deben llegar al usuario). */
function esErrorDeBdOSistema(err: Record<string, unknown>): boolean {
  if (err.sqlMessage !== undefined || err.sql !== undefined || err.sqlState !== undefined) return true;
  if (typeof err.code === "string" && (err.code.startsWith("ER_") || /^E[A-Z0-9_]+$/.test(err.code))) return true;
  if (typeof err.errno === "number") return true;
  return false;
}

/**
 * Mensaje apto para mostrar al usuario. Los errores de BD o de sistema devuelven un texto genérico
 * (el detalle real queda en el log del servidor); los errores propios de la app traen mensajes
 * pensados para el usuario y se devuelven tal cual.
 */
export function mensajeErrorPublico(err: unknown): string {
  if (!err || typeof err !== "object") return MENSAJE_ERROR_GENERICO;
  const e = err as Record<string, unknown>;
  const mensaje = e.message;
  if (typeof mensaje !== "string" || mensaje.trim() === "") return MENSAJE_ERROR_GENERICO;
  // Los triggers y procedimientos señalan errores de negocio con SIGNAL SQLSTATE '45000'; su texto
  // ('E403|mensaje') está pensado para el usuario: se devuelve sin el prefijo de código.
  if (e.sqlState === "45000") {
    const mensajeSql = typeof e.sqlMessage === "string" && e.sqlMessage.trim() !== "" ? e.sqlMessage : mensaje;
    return /^E\d{3}P?\|/.test(mensajeSql) ? mensajeSql.slice(mensajeSql.indexOf("|") + 1) : mensajeSql;
  }
  if (esErrorDeBdOSistema(e)) {
    console.error("[Error interno]", err);
    return MENSAJE_ERROR_GENERICO;
  }
  return mensaje;
}
