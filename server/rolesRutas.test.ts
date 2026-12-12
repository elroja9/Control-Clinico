import { describe, it, expect } from "vitest";
import {
  claveNombreRol, cargarModulosDeUsuario, decidirRolUsuario, enteroPositivo, interpretarIdRol, nombreRolEnUso,
  validarCrearRol, validarEditarRol, validarModulosRol, validarModulosRolBase, validarNombreRol, validarRolBaseEditable,
  type EntradaRolUsuario
} from "./rolesRutas";

describe("validarNombreRol", () => {
  it("recorta y colapsa espacios", () => {
    expect(validarNombreRol("  Recepción   norte ")).toEqual({ ok: true, valor: "Recepción norte" });
  });
  it("rechaza vacío, no texto, largo y caracteres de control", () => {
    expect(validarNombreRol("   ").ok).toBe(false);
    expect(validarNombreRol(undefined).ok).toBe(false);
    expect(validarNombreRol(5).ok).toBe(false);
    expect(validarNombreRol("x".repeat(61)).ok).toBe(false);
    expect(validarNombreRol("x".repeat(60)).ok).toBe(true);
    expect(validarNombreRol("a\u0000b").ok).toBe(false);
    expect(validarNombreRol("a\nb").ok).toBe(false);
  });
  it("no permite los nombres de los roles base, con otras mayúsculas o sin tildes", () => {
    for (const n of ["Administrador", "profesional", "CONTADOR", " contador "]) expect(validarNombreRol(n).ok, n).toBe(false);
    expect(validarNombreRol("Contador externo").ok).toBe(true);
  });
});

describe("nombreRolEnUso", () => {
  const existentes = [{ id: 1, nombre: "Recepción" }, { id: 2, nombre: "Auditor" }];
  it("ignora mayúsculas y tildes", () => {
    expect(nombreRolEnUso("recepcion", existentes)).toBe(true);
    expect(nombreRolEnUso("AUDITOR", existentes)).toBe(true);
    expect(nombreRolEnUso("Otro", existentes)).toBe(false);
  });
  it("al editar no choca consigo mismo", () => {
    expect(nombreRolEnUso("Auditor", existentes, 2)).toBe(false);
    expect(nombreRolEnUso("Auditor", existentes, 1)).toBe(true);
    expect(claveNombreRol("Ñandú")).toBe("nandu");
  });
});

describe("validarModulosRol", () => {
  it("quita repetidos y devuelve el orden canónico", () => {
    expect(validarModulosRol("Profesional", ["agenda", "patients", "agenda"])).toEqual({ ok: true, valor: ["patients", "agenda"] });
  });
  it("rechaza ids inexistentes, tipos raros y listas vacías", () => {
    expect(validarModulosRol("Profesional", ["nada"]).ok).toBe(false);
    expect(validarModulosRol("Profesional", [1]).ok).toBe(false);
    expect(validarModulosRol("Profesional", []).ok).toBe(false);
    expect(validarModulosRol("Profesional", "agenda").ok).toBe(false);
    expect(validarModulosRol("Profesional", null).ok).toBe(false);
    expect(validarModulosRol("Profesional", Array(201).fill("agenda")).ok).toBe(false);
  });
  it("rechaza módulos que el rol base no permite (un Contador no entra a la clínica)", () => {
    const v = validarModulosRol("Contador", ["facturacion", "patients"]);
    expect(v.ok).toBe(false);
    expect(validarModulosRol("Contador", ["facturacion", "cxp"]).ok).toBe(true);
  });
});

describe("validaciones de las peticiones", () => {
  it("validarCrearRol exige nombre, rol base editable y módulos", () => {
    expect(validarCrearRol({ nombre: "Caja", rolBase: "Contador", modulos: ["facturacion"] })).toEqual({
      ok: true, valor: { nombre: "Caja", rolBase: "Contador", modulos: ["facturacion"] }
    });
    expect(validarCrearRol({ nombre: "Caja", rolBase: "Administrador", modulos: ["facturacion"] }).ok).toBe(false);
    expect(validarCrearRol({ nombre: "Caja", rolBase: "Otro", modulos: ["facturacion"] }).ok).toBe(false);
    expect(validarCrearRol({ nombre: "Caja", rolBase: "Contador", modulos: ["agenda"] }).ok).toBe(false);
    expect(validarCrearRol(null).ok).toBe(false);
    expect(validarCrearRol([]).ok).toBe(false);
  });
  it("validarEditarRol ignora el rolBase del body y valida con el del rol", () => {
    expect(validarEditarRol({ nombre: "Caja", rolBase: "Profesional", modulos: ["agenda"] }, "Contador").ok).toBe(false);
    expect(validarEditarRol({ nombre: "Caja", rolBase: "Profesional", modulos: ["cxp"] }, "Contador")).toEqual({
      ok: true, valor: { nombre: "Caja", modulos: ["cxp"] }
    });
  });
  it("validarModulosRolBase solo acepta Profesional o Contador", () => {
    expect(validarModulosRolBase("Profesional", { modulos: ["agenda"] }).ok).toBe(true);
    expect(validarModulosRolBase("Administrador", { modulos: ["agenda"] }).ok).toBe(false);
    expect(validarModulosRolBase("profesional", { modulos: ["agenda"] }).ok).toBe(false);
    expect(validarModulosRolBase("Contador", { modulos: ["agenda"] }).ok).toBe(false);
    expect(validarModulosRolBase("Contador", undefined).ok).toBe(false);
    expect(validarRolBaseEditable("Contador").ok).toBe(true);
  });
  it("enteroPositivo", () => {
    expect(enteroPositivo(5)).toBe(5);
    expect(enteroPositivo("12")).toBe(12);
    for (const x of [0, -1, 1.5, "1.5", "abc", "", null, undefined, true, "1e3", NaN]) expect(enteroPositivo(x), String(x)).toBeNull();
  });
});

describe("interpretarIdRol", () => {
  it("distingue ausente, null, un id y lo inválido", () => {
    expect(interpretarIdRol(undefined)).toEqual({ tipo: "sin-cambio" });
    expect(interpretarIdRol(null)).toEqual({ tipo: "ninguno" });
    expect(interpretarIdRol(7)).toEqual({ tipo: "rol", id: 7 });
    expect(interpretarIdRol("7")).toEqual({ tipo: "rol", id: 7 });
    expect(interpretarIdRol(0)).toEqual({ tipo: "invalido" });
    expect(interpretarIdRol("x")).toEqual({ tipo: "invalido" });
    expect(interpretarIdRol({})).toEqual({ tipo: "invalido" });
  });
});

describe("decidirRolUsuario", () => {
  const base: EntradaRolUsuario = {
    esAdmin: true, existente: { rol: "Profesional", idRol: 9, idCompania: 1 }, idCompaniaFinal: 1,
    rolSolicitado: "Profesional", idRol: { tipo: "sin-cambio" }, rolResuelto: null
  };
  it("un no administrador nunca cambia rol ni idRol", () => {
    expect(decidirRolUsuario({ ...base, esAdmin: false, rolSolicitado: "Administrador", idRol: { tipo: "ninguno" } }))
      .toEqual({ ok: true, rol: "Profesional", idRol: 9 });
    expect(decidirRolUsuario({ ...base, esAdmin: false, existente: null }).ok).toBe(false);
  });
  it("idRol ausente al editar conserva el rol propio; al crear queda en el rol base", () => {
    expect(decidirRolUsuario(base)).toEqual({ ok: true, rol: "Profesional", idRol: 9 });
    expect(decidirRolUsuario({ ...base, existente: null })).toEqual({ ok: true, rol: "Profesional", idRol: null });
  });
  it("si cambia el rol base sin mandar idRol, el idRol anterior ya no corresponde", () => {
    expect(decidirRolUsuario({ ...base, rolSolicitado: "Contador" })).toEqual({ ok: true, rol: "Contador", idRol: null });
  });
  it("si cambia de empresa sin mandar idRol, se limpia", () => {
    expect(decidirRolUsuario({ ...base, idCompaniaFinal: 2 })).toEqual({ ok: true, rol: "Profesional", idRol: null });
  });
  it("idRol null deja el rol base explícito", () => {
    expect(decidirRolUsuario({ ...base, idRol: { tipo: "ninguno" } })).toEqual({ ok: true, rol: "Profesional", idRol: null });
  });
  it("con un rol de la empresa, el rol base sale de ese rol e ignora `rol`", () => {
    expect(decidirRolUsuario({ ...base, rolSolicitado: "Administrador", idRol: { tipo: "rol", id: 4 }, rolResuelto: { rolBase: "Contador", idRolAGuardar: 4 } }))
      .toEqual({ ok: true, rol: "Contador", idRol: 4 });
  });
  it("un rol base personalizado se normaliza a idRol NULL", () => {
    expect(decidirRolUsuario({ ...base, idRol: { tipo: "rol", id: 3 }, rolResuelto: { rolBase: "Profesional", idRolAGuardar: null } }))
      .toEqual({ ok: true, rol: "Profesional", idRol: null });
  });
  it("un rol inexistente o de otra empresa, o un id inválido, se rechaza", () => {
    expect(decidirRolUsuario({ ...base, idRol: { tipo: "rol", id: 99 }, rolResuelto: null }).ok).toBe(false);
    expect(decidirRolUsuario({ ...base, idRol: { tipo: "invalido" } }).ok).toBe(false);
  });
  it("rechaza un rol base inválido cuando se usa", () => {
    expect(decidirRolUsuario({ ...base, rolSolicitado: "Root" }).ok).toBe(false);
    expect(decidirRolUsuario({ ...base, rolSolicitado: undefined }).ok).toBe(false);
  });
});

// Conexión simulada: responde según el texto del SQL.
function conexion(respuestas: Array<[RegExp, any[] | Error]>) {
  return {
    async query(sql: string) {
      for (const [patron, r] of respuestas) {
        if (patron.test(sql)) {
          if (r instanceof Error) throw r;
          return [r];
        }
      }
      throw new Error(`SQL inesperado: ${sql}`);
    }
  };
}

describe("cargarModulosDeUsuario", () => {
  it("el Administrador no consulta nada", async () => {
    expect(await cargarModulosDeUsuario(conexion([]), { idCompania: 1, rol: "Administrador", idRol: null })).toBeNull();
  });
  it("sin fila de rol base personalizada devuelve null (rigen los de omisión)", async () => {
    const c = conexion([[/FROM roles_compania WHERE idCompania/, []]]);
    expect(await cargarModulosDeUsuario(c, { idCompania: 1, rol: "Profesional", idRol: null })).toBeNull();
  });
  it("con fila de rol base personalizada devuelve sus módulos válidos", async () => {
    const c = conexion([
      [/FROM roles_compania WHERE idCompania/, [{ id: 3 }]],
      [/FROM rol_modulos/, [{ modulo: "agenda" }, { modulo: "inventado" }]]
    ]);
    expect(await cargarModulosDeUsuario(c, { idCompania: 1, rol: "Profesional", idRol: null })).toEqual(["agenda"]);
  });
  it("un idRol de otra empresa, de otro rol base o inexistente falla cerrado con lista vacía", async () => {
    const otraEmpresa = conexion([[/FROM roles_compania WHERE id = \?/, [{ id: 5, idCompania: 2, rolBase: "Profesional" }]]]);
    expect(await cargarModulosDeUsuario(otraEmpresa, { idCompania: 1, rol: "Profesional", idRol: 5 })).toEqual([]);
    const otroRol = conexion([[/FROM roles_compania WHERE id = \?/, [{ id: 5, idCompania: 1, rolBase: "Contador" }]]]);
    expect(await cargarModulosDeUsuario(otroRol, { idCompania: 1, rol: "Profesional", idRol: 5 })).toEqual([]);
    const noExiste = conexion([[/FROM roles_compania WHERE id = \?/, []]]);
    expect(await cargarModulosDeUsuario(noExiste, { idCompania: 1, rol: "Profesional", idRol: 5 })).toEqual([]);
  });
  it("con las tablas ausentes (migración sin aplicar) devuelve null; otro error se propaga", async () => {
    const sinTablas = conexion([[/roles_compania/, Object.assign(new Error("no table"), { errno: 1146 })]]);
    expect(await cargarModulosDeUsuario(sinTablas, { idCompania: 1, rol: "Profesional", idRol: null })).toBeNull();
    const caida = conexion([[/roles_compania/, Object.assign(new Error("conexión perdida"), { errno: 2013 })]]);
    await expect(cargarModulosDeUsuario(caida, { idCompania: 1, rol: "Profesional", idRol: null })).rejects.toThrow("conexión perdida");
  });
});
