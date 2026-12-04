import { describe, it, expect, vi, afterEach } from "vitest";
import { bloquearArchivosInternos, cabecerasSeguridad, mensajeErrorPublico } from "./seguridadHttp";

const GENERICO = "Ocurrió un error interno. Intente de nuevo o contacte al soporte.";

function resSimulado() {
  const cabeceras: Record<string, string> = {};
  const res: any = {
    cabeceras,
    codigo: 200,
    cuerpo: undefined as unknown,
    tipo: undefined as unknown,
    setHeader(k: string, v: string) { cabeceras[k] = v; return res; },
    status(c: number) { res.codigo = c; return res; },
    type(t: string) { res.tipo = t; return res; },
    send(b: unknown) { res.cuerpo = b; return res; },
  };
  return res;
}

describe("bloquearArchivosInternos", () => {
  it.each(["/server.cjs", "/server.cjs.map", "/assets/app.js.map", "/SERVER.CJS", "/Server.Map"])(
    "responde 404 para %s",
    (ruta) => {
      const res = resSimulado();
      const next = vi.fn();
      bloquearArchivosInternos({ path: ruta } as any, res, next);
      expect(res.codigo).toBe(404);
      expect(res.cuerpo).toBe("No encontrado");
      expect(res.tipo).toBe("text/plain");
      expect(next).not.toHaveBeenCalled();
    }
  );

  it.each(["/", "/assets/app.js", "/index.html", "/api/pacientes", "/mapa"])("deja pasar %s", (ruta) => {
    const res = resSimulado();
    const next = vi.fn();
    bloquearArchivosInternos({ path: ruta } as any, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.codigo).toBe(200);
  });
});

describe("cabecerasSeguridad", () => {
  it("pone las cabeceras de seguridad y continúa", () => {
    const res = resSimulado();
    const next = vi.fn();
    cabecerasSeguridad({ path: "/assets/app.js" } as any, res, next);
    expect(res.cabeceras["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
    expect(res.cabeceras["X-Content-Type-Options"]).toBe("nosniff");
    expect(res.cabeceras["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(res.cabeceras["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(res.cabeceras["Content-Security-Policy"]).toBe("frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
    expect(res.cabeceras["Permissions-Policy"]).toBe("camera=(), microphone=(), usb=(), payment=()");
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("no pone Cache-Control fuera de /api/", () => {
    const res = resSimulado();
    cabecerasSeguridad({ path: "/index.html" } as any, res, vi.fn());
    expect(res.cabeceras["Cache-Control"]).toBeUndefined();
  });

  it("pone no-store en /api/ y una ruta posterior puede sobrescribirlo", () => {
    const res = resSimulado();
    cabecerasSeguridad({ path: "/api/pacientes" } as any, res, vi.fn());
    expect(res.cabeceras["Cache-Control"]).toBe("no-store");
    res.setHeader("Cache-Control", "public, max-age=60");
    expect(res.cabeceras["Cache-Control"]).toBe("public, max-age=60");
  });
});

describe("mensajeErrorPublico", () => {
  afterEach(() => vi.restoreAllMocks());

  it("devuelve el mensaje de errores propios de la app", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mensajeErrorPublico(new Error("El paciente no existe."))).toBe("El paciente no existe.");
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    ["sqlMessage", { message: "x", sqlMessage: "Unknown column" }],
    ["sql", { message: "x", sql: "SELECT 1" }],
    ["sqlState", { message: "x", sqlState: "42S22" }],
    ["code ER_", { message: "x", code: "ER_BAD_FIELD_ERROR" }],
    ["code ECONNREFUSED", { message: "connect ECONNREFUSED", code: "ECONNREFUSED" }],
    ["code ETIMEDOUT", { message: "x", code: "ETIMEDOUT" }],
    ["code ENOTFOUND", { message: "x", code: "ENOTFOUND" }],
    ["code EPIPE", { message: "x", code: "EPIPE" }],
    ["errno numérico", { message: "x", errno: -111 }],
  ])("oculta y registra el error de BD o sistema (%s)", (_n, e) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mensajeErrorPublico(Object.assign(new Error(e.message), e))).toBe(GENERICO);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("SQLSTATE 45000 (SIGNAL de triggers y procedimientos) devuelve el texto para el usuario sin el prefijo", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const senal = (msg: string) => Object.assign(new Error(msg), { code: "ER_SIGNAL_EXCEPTION", errno: 1644, sqlState: "45000", sqlMessage: msg });
    expect(mensajeErrorPublico(senal("E403|No se permite borrar registros financieros: anúlelos."))).toBe("No se permite borrar registros financieros: anúlelos.");
    expect(mensajeErrorPublico(senal("E409P|D104|2026-11"))).toBe("D104|2026-11");
    expect(mensajeErrorPublico(senal("E400|Uno | dos"))).toBe("Uno | dos");
    expect(mensajeErrorPublico(senal("Mensaje sin prefijo"))).toBe("Mensaje sin prefijo");
    expect(mensajeErrorPublico(Object.assign(new Error("E404|No existe."), { sqlState: "45000" }))).toBe("No existe.");
    expect(spy).not.toHaveBeenCalled();
  });

  it("no confunde códigos propios de la app con errores de sistema", () => {
    expect(mensajeErrorPublico(Object.assign(new Error("Falta dato"), { code: "validacion" }))).toBe("Falta dato");
    expect(mensajeErrorPublico(Object.assign(new Error("Falta dato"), { code: "USUARIO_BLOQUEADO" }))).toBe("Falta dato");
  });

  it("devuelve el genérico si no es objeto, no tiene message o está vacío", () => {
    expect(mensajeErrorPublico(null)).toBe(GENERICO);
    expect(mensajeErrorPublico(undefined)).toBe(GENERICO);
    expect(mensajeErrorPublico("texto")).toBe(GENERICO);
    expect(mensajeErrorPublico({})).toBe(GENERICO);
    expect(mensajeErrorPublico({ message: 5 })).toBe(GENERICO);
    expect(mensajeErrorPublico(new Error(""))).toBe(GENERICO);
    expect(mensajeErrorPublico({ message: "   " })).toBe(GENERICO);
  });
});
