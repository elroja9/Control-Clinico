import { describe, expect, it, vi } from "vitest";
import {
  consultarEstadoProcedimientos,
  cuerpoDeError,
  errorDeProcedimiento,
  estadoDeVersiones,
  llamarProcedimiento,
  mensajeDepreciacionCerrada,
  parsearVersion
} from "./procedimientos";
import { mensajePeriodoCerrado } from "./cxpReglas";

const errorSql = (sqlMessage: string) => Object.assign(new Error(sqlMessage), { code: "ER_SIGNAL_EXCEPTION", errno: 1644, sqlState: "45000", sqlMessage });

describe("errorDeProcedimiento", () => {
  it("traduce cada código a su estado HTTP con el texto del procedimiento", () => {
    expect(errorDeProcedimiento(errorSql("E400|El monto del abono debe ser mayor a cero."))).toMatchObject({ status: 400, error: "El monto del abono debe ser mayor a cero.", codigo: "E400" });
    expect(errorDeProcedimiento(errorSql("E403|No se permite borrar registros financieros: anúlelos."))).toMatchObject({ status: 403, codigo: "E403" });
    expect(errorDeProcedimiento(errorSql("E404|Cuenta por pagar no encontrada."))).toMatchObject({ status: 404, error: "Cuenta por pagar no encontrada." });
    expect(errorDeProcedimiento(errorSql("E409|Ese comprobante ya había sido procesado."))).toMatchObject({ status: 409 });
    expect(errorDeProcedimiento(errorSql("E503|Falta configurar el parámetro del sistema «x»."))).toMatchObject({ status: 503, codigo: "E503" });
  });

  it("E409P pide confirmación con el texto del período (D-104 y D-101)", () => {
    const d104 = errorDeProcedimiento(errorSql("E409P|D104|2026-11"));
    expect(d104).toMatchObject({ status: 409, requiereConfirmacion: "PERIODO_CERRADO", error: mensajePeriodoCerrado("D104", "2026-11") });
    const d101 = errorDeProcedimiento(errorSql("E409P|D101|2025"));
    expect(d101.error).toBe(mensajePeriodoCerrado("D101", "2025"));
    expect(cuerpoDeError(d101)).toEqual({ error: d101.error, requiereConfirmacion: "PERIODO_CERRADO" });
  });

  it("E409P|BIEN usa el texto del D-101 afectado por un bien de capital", () => {
    expect(errorDeProcedimiento(errorSql("E409P|BIEN|2026")).error).toBe(mensajeDepreciacionCerrada("2026"));
  });

  it("sustituye una clave corta por el texto completo (con o sin argumentos)", () => {
    const sustituciones = {
      NC_APLICADAS: "Esta cuenta tiene notas de crédito del proveedor aplicadas.",
      STOCK: (a: string[]) => `del artículo «${a[0]}» hay ${a[1]} y se ingresó ${a[2]}`
    };
    expect(errorDeProcedimiento(errorSql("E400|NC_APLICADAS"), sustituciones).error).toBe("Esta cuenta tiene notas de crédito del proveedor aplicadas.");
    expect(errorDeProcedimiento(errorSql("E409|STOCK|Guantes|2|5"), sustituciones)).toMatchObject({ status: 409, error: "del artículo «Guantes» hay 2 y se ingresó 5" });
  });

  it("un texto normal con barra vertical no se confunde con una clave", () => {
    expect(errorDeProcedimiento(errorSql("E400|Uno | dos"), { NC_APLICADAS: "x" }).error).toBe("Uno | dos");
  });

  it("procedimiento inexistente: 503 con la instrucción de instalar", () => {
    const e = errorDeProcedimiento({ errno: 1305, code: "ER_SP_DOES_NOT_EXIST", message: "PROCEDURE x.sp_cxp_anular does not exist" }, {}, "2026.12.03-1");
    expect(e).toMatchObject({ status: 503, error: "Faltan los procedimientos almacenados de la base de datos (versión 2026.12.03-1). Ejecute npm run db:procedimientos." });
  });

  it("cualquier otro error es un 500 con su mensaje", () => {
    expect(errorDeProcedimiento(new Error("Deadlock found"))).toMatchObject({ status: 500, error: "Deadlock found", codigo: null });
    expect(errorDeProcedimiento(errorSql("sin código")).status).toBe(500);
  });

  it("un error crudo de MySQL no filtra su texto: 500 con el mensaje genérico", () => {
    const crudo = Object.assign(new Error("Unknown column 'x' in 'field list'"), { code: "ER_BAD_FIELD_ERROR", errno: 1054, sqlState: "42S22", sqlMessage: "Unknown column 'x' in 'field list'" });
    const vacio = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(errorDeProcedimiento(crudo)).toEqual({ status: 500, error: "Ocurrió un error interno. Intente de nuevo o contacte al soporte.", codigo: null });
    expect(vacio).toHaveBeenCalled();
    vacio.mockRestore();
  });
});

describe("llamarProcedimiento", () => {
  it("arma el CALL con marcadores y devuelve solo los conjuntos de filas", async () => {
    const llamadas: Array<{ sql: string; valores: any[] }> = [];
    const conexion = {
      async query(sql: string, valores: any[] = []) {
        llamadas.push({ sql, valores });
        return [[[{ id: 1 }], [{ x: 2 }], { affectedRows: 0 }], []];
      }
    };
    const r = await llamarProcedimiento(conexion, "sp_prueba", [1, undefined, "a"]);
    expect(llamadas[0]).toEqual({ sql: "CALL sp_prueba(?, ?, ?)", valores: [1, null, "a"] });
    expect(r).toEqual([[{ id: 1 }], [{ x: 2 }]]);
  });

  it("sin SELECT devuelve []", async () => {
    const conexion = { query: async () => [{ affectedRows: 0 }, undefined] };
    expect(await llamarProcedimiento(conexion, "sp_vacio", [])).toEqual([]);
  });

  it("rechaza nombres que no son un identificador", async () => {
    await expect(llamarProcedimiento({ query: async () => [[]] }, "sp_x; DROP TABLE cuentas_pagar", [])).rejects.toThrow("inválido");
  });
});

describe("versión de los procedimientos", () => {
  it("parsea version.json", () => {
    expect(parsearVersion('{"version": "2026.12.03-1"}')).toBe("2026.12.03-1");
    expect(parsearVersion("no es json")).toBeNull();
    expect(parsearVersion('{"version": ""}')).toBeNull();
    expect(parsearVersion("{}")).toBeNull();
  });

  it("ok solo si la instalada coincide con la esperada", () => {
    expect(estadoDeVersiones("1", "1").ok).toBe(true);
    expect(estadoDeVersiones("2", "1").ok).toBe(false);
    expect(estadoDeVersiones("1", null).ok).toBe(false);
    expect(estadoDeVersiones(null, null).ok).toBe(false);
  });

  it("consulta esquema_procedimientos y tolera que la tabla no exista", async () => {
    expect(await consultarEstadoProcedimientos({ query: async () => [[{ version: "7" }], []] }, "7")).toEqual({ esperada: "7", instalada: "7", ok: true });
    expect(await consultarEstadoProcedimientos({ query: async () => [[], []] }, "7")).toEqual({ esperada: "7", instalada: null, ok: false });
    expect(await consultarEstadoProcedimientos({ query: async () => { throw new Error("no existe"); } }, "7")).toEqual({ esperada: "7", instalada: null, ok: false });
  });
});
