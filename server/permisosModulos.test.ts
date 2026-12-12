import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  TABLA_RUTAS_MODULOS, decidirAccesoModulo, entradasCoincidentes, esRolBase, modulosEfectivos, requiereFiltroModulos
} from "./permisosModulos";
import { MODULOS, MODULOS_POR_ROL_BASE, RUTA_ROLES, esModuloId } from "../src/utils/rolesModulos";
import { RUTAS_REPORTE_IVA } from "../src/utils/reportesIva";
import { normalizarRuta } from "./accesoContador";

const TODOS = MODULOS.map(m => m.id);

describe("modulosEfectivos", () => {
  it("sin fila de rol rigen los módulos por omisión del rol base", () => {
    expect(modulosEfectivos("Profesional", null)).toEqual([...MODULOS_POR_ROL_BASE.Profesional]);
    expect(modulosEfectivos("Contador", undefined)).toEqual([...MODULOS_POR_ROL_BASE.Contador]);
    expect(modulosEfectivos("Administrador", null)).toEqual(TODOS);
  });
  it("recorta a lo que permite el rol base: un Contador nunca gana módulos clínicos", () => {
    expect(modulosEfectivos("Contador", ["patients", "facturacion", "agenda", "cxp"])).toEqual(["facturacion", "cxp"]);
  });
  it("ignora ids inválidos y repetidos, y conserva el orden de MODULOS", () => {
    expect(modulosEfectivos("Profesional", ["agenda", "inventado", "patients", "agenda", 5 as any])).toEqual(["patients", "agenda"]);
  });
  it("una fila sin módulos deja al usuario sin ninguno (no vuelve a los de omisión)", () => {
    expect(modulosEfectivos("Profesional", [])).toEqual([]);
  });
  it("un rol base desconocido no tiene módulos", () => {
    expect(modulosEfectivos("Superusuario", null)).toEqual([]);
    expect(modulosEfectivos("", TODOS)).toEqual([]);
    expect(modulosEfectivos("profesional", TODOS)).toEqual([]);
  });
});

describe("requiereFiltroModulos", () => {
  it("nunca para el Administrador", () => {
    expect(requiereFiltroModulos("Administrador", [])).toBe(false);
  });
  it("se omite si el usuario conserva todos los módulos de su rol base", () => {
    expect(requiereFiltroModulos("Profesional", modulosEfectivos("Profesional", null))).toBe(false);
    expect(requiereFiltroModulos("Contador", modulosEfectivos("Contador", null))).toBe(false);
    expect(requiereFiltroModulos("Contador", modulosEfectivos("Contador", TODOS))).toBe(false);
    expect(requiereFiltroModulos("Profesional", modulosEfectivos("Profesional", TODOS))).toBe(false);
  });
  it("se aplica en cuanto falta algún módulo", () => {
    expect(requiereFiltroModulos("Profesional", modulosEfectivos("Profesional", ["agenda"]))).toBe(true);
    expect(requiereFiltroModulos("Profesional", [])).toBe(true);
    expect(requiereFiltroModulos("Contador", ["facturacion"])).toBe(true);
  });
  it("con un rol base desconocido se aplica (falla cerrado)", () => {
    expect(requiereFiltroModulos("Otro", TODOS)).toBe(true);
  });
  it("esRolBase solo acepta los tres roles exactos", () => {
    expect(esRolBase("Administrador")).toBe(true);
    expect(esRolBase("administrador")).toBe(false);
    expect(esRolBase(undefined)).toBe(false);
  });
});

describe("decidirAccesoModulo", () => {
  const soloAgenda = ["agenda"];

  it("permite lo común a cualquier usuario restringido", () => {
    for (const [m, p] of [
      ["GET", "/api/me"], ["GET", "/api/companies"], ["POST", "/api/logout"], ["POST", "/api/me/contrasena"],
      ["GET", "/api/me/politica-contrasena"], ["POST", "/api/users"], ["GET", "/api/public/clinicas"], ["POST", "/api/public/citas"],
      ["GET", "/api/db-status"], ["GET", "/api/mi-calendario"]
    ]) expect(decidirAccesoModulo(m, p, []), `${m} ${p}`).toBe("permitido");
  });
  it("permite lo de sus módulos y niega lo de otros", () => {
    expect(decidirAccesoModulo("GET", "/api/citas", soloAgenda)).toBe("permitido");
    expect(decidirAccesoModulo("POST", "/api/citas/5/cancelar", soloAgenda)).toBe("permitido");
    expect(decidirAccesoModulo("GET", "/api/cxp", soloAgenda)).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/reportes/d104", soloAgenda)).toBe("prohibido");
    expect(decidirAccesoModulo("POST", "/api/hacienda-config", soloAgenda)).toBe("prohibido");
  });
  it("basta con cualquiera de los módulos listados en la ruta", () => {
    expect(decidirAccesoModulo("GET", "/api/patients", ["casos"])).toBe("permitido");
    expect(decidirAccesoModulo("GET", "/api/patients", ["cxp"])).toBe("prohibido");
  });
  it("el método cuenta: un módulo de lectura no escribe", () => {
    expect(decidirAccesoModulo("GET", "/api/patients", ["dashboard"])).toBe("permitido");
    expect(decidirAccesoModulo("DELETE", "/api/patients/3", ["dashboard"])).toBe("prohibido");
    expect(decidirAccesoModulo("PUT", "/api/patients", ["dashboard", "patients"])).toBe("prohibido");
  });
  it("HEAD se trata como GET", () => {
    expect(decidirAccesoModulo("HEAD", "/api/citas", soloAgenda)).toBe("permitido");
    expect(decidirAccesoModulo("HEAD", "/api/cxp", soloAgenda)).toBe("prohibido");
  });
  it("una ruta /api fuera de la tabla se niega", () => {
    expect(decidirAccesoModulo("GET", "/api/ruta-que-no-existe", TODOS)).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/patients/extra/otro", TODOS)).toBe("prohibido");
    expect(decidirAccesoModulo("PATCH", "/api/patients", TODOS)).toBe("prohibido");
  });
  it("las rutas de solo Administrador se niegan aunque tenga todos los módulos", () => {
    expect(decidirAccesoModulo("GET", "/api/roles", TODOS)).toBe("prohibido");
    expect(decidirAccesoModulo("PUT", "/api/roles/base/Profesional", TODOS)).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/saas/integracion-erp", TODOS)).toBe("prohibido");
    expect(decidirAccesoModulo("POST", "/api/companies/3/estado-saas", TODOS)).toBe("prohibido");
  });
  it("mayúsculas, barra final y %xx no evaden el filtro", () => {
    expect(decidirAccesoModulo("GET", "/API/CXP", soloAgenda)).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/cxp/", soloAgenda)).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/%63xp", soloAgenda)).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/Api/Citas/", soloAgenda)).toBe("permitido");
    expect(decidirAccesoModulo("GET", "/api/%E0%A4%A", soloAgenda)).toBe("invalida");
  });
  it("lo que no es /api no se filtra aquí", () => {
    expect(decidirAccesoModulo("GET", "/assets/app.js", [])).toBe("no-api");
    expect(decidirAccesoModulo("GET", "/", [])).toBe("no-api");
  });
  it("el reporte de IVA sigue al módulo que lo muestra", () => {
    expect(decidirAccesoModulo("GET", RUTAS_REPORTE_IVA.ventas, ["facturacion"])).toBe("permitido");
    expect(decidirAccesoModulo("GET", RUTAS_REPORTE_IVA.ventasExcel, ["facturacion"])).toBe("permitido");
    expect(decidirAccesoModulo("GET", RUTAS_REPORTE_IVA.compras, ["facturacion"])).toBe("prohibido");
    expect(decidirAccesoModulo("GET", RUTAS_REPORTE_IVA.comprasExcel, ["cxp"])).toBe("permitido");
  });
  it("sin módulos solo queda lo común", () => {
    expect(decidirAccesoModulo("GET", "/api/servicios", [])).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/facturas", [])).toBe("prohibido");
    expect(decidirAccesoModulo("GET", "/api/me", [])).toBe("permitido");
  });
});

describe("TABLA_RUTAS_MODULOS", () => {
  it("solo usa módulos válidos y patrones en minúsculas", () => {
    for (const e of TABLA_RUTAS_MODULOS) {
      if (e.modulos !== "COMUN") for (const m of e.modulos) expect(esModuloId(m), `${e.metodo} ${e.patron}: módulo ${m}`).toBe(true);
      expect(e.patron.source, `${e.metodo} ${e.patron} debe ir en minúsculas`).toBe(e.patron.source.toLowerCase());
      expect(e.metodo).toBe(e.metodo.toUpperCase());
    }
  });
});

// --- Cobertura: toda ruta registrada en el servidor debe estar en la tabla ---

const RAIZ = fileURLToPath(new URL("../", import.meta.url));
const CONSTANTES: Record<string, string> = {
  RUTA_ROLES,
  ...Object.fromEntries(Object.entries(RUTAS_REPORTE_IVA).map(([k, v]) => [`RUTAS_REPORTE_IVA.${k}`, v]))
};

interface RutaRegistrada { archivo: string; metodo: string; ruta: string }

function archivosConRutas(): string[] {
  const dir = join(RAIZ, "server");
  const sueltos = readdirSync(dir).filter(f => f.endsWith(".ts") && !f.endsWith(".test.ts")).map(f => join(dir, f));
  return [join(RAIZ, "server.ts"), ...sueltos];
}

/** Rutas `app.get|post|put|delete|patch|all(...)` con la ruta literal o una constante conocida. Las no resolubles se devuelven aparte. */
function extraerRutas(): { rutas: RutaRegistrada[]; noResolubles: string[] } {
  const rutas: RutaRegistrada[] = [];
  const noResolubles: string[] = [];
  const patron = /\bapp\.(get|post|put|delete|patch|all)\(\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`|([A-Za-z_][\w.]*))/g;
  for (const archivo of archivosConRutas()) {
    const nombre = archivo.slice(RAIZ.length).replace(/\\/g, "/");
    // Sin comentarios de línea ni de bloque que mencionen rutas de ejemplo.
    const codigo = readFileSync(archivo, "utf8")
      .split(/\r?\n/)
      .filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join("\n");
    for (const m of codigo.matchAll(patron)) {
      const metodo = m[1] === "all" ? "GET" : m[1].toUpperCase();
      const literal = m[2] ?? m[3] ?? m[4];
      let ruta: string | undefined = literal;
      if (m[5] !== undefined) ruta = CONSTANTES[m[5]];
      if (ruta === undefined || ruta.includes("${")) { noResolubles.push(`${nombre}: app.${m[1]}(${m[5] ?? literal ?? ""})`); continue; }
      if (!ruta.startsWith("/api/")) continue;
      rutas.push({ archivo: nombre, metodo, ruta });
    }
  }
  return { rutas, noResolubles };
}

const muestra = (ruta: string) => ruta.replace(/:[A-Za-z_]\w*/g, "1");

describe("cobertura de rutas del servidor", () => {
  const { rutas, noResolubles } = extraerRutas();

  it("encuentra las rutas (si no, esta prueba no estaría comprobando nada)", () => {
    expect(rutas.length).toBeGreaterThan(100);
    expect(rutas.some(r => r.metodo === "GET" && r.ruta === "/api/patients")).toBe(true);
    expect(rutas.some(r => r.archivo === "server/fidelidadRutas.ts")).toBe(true);
    expect(rutas.some(r => r.ruta === RUTAS_REPORTE_IVA.compras)).toBe(true);
  });

  it("ninguna ruta /api se registra con una ruta que no se pueda leer aquí", () => {
    expect(noResolubles, "Registre la ruta con un literal o agregue la constante a CONSTANTES").toEqual([]);
  });

  it("toda ruta /api registrada está en la tabla de módulos", () => {
    const faltantes = rutas
      .filter(r => entradasCoincidentes(r.metodo, normalizarRuta(muestra(r.ruta)) ?? "").length === 0)
      .map(r => `${r.metodo} ${r.ruta} (${r.archivo})`);
    expect(faltantes, `Agregue estas rutas a TABLA_RUTAS_MODULOS en server/permisosModulos.ts:\n${faltantes.join("\n")}`).toEqual([]);
  });

  it("ninguna ruta coincide con más de una entrada (el orden de la tabla no importa)", () => {
    const ambiguas = rutas
      .filter(r => entradasCoincidentes(r.metodo, normalizarRuta(muestra(r.ruta)) ?? "").length > 1)
      .map(r => `${r.metodo} ${r.ruta}`);
    expect(ambiguas).toEqual([]);
  });

  it("las rutas de roles son solo para Administrador", () => {
    for (const r of rutas.filter(x => x.ruta.startsWith(RUTA_ROLES))) {
      const e = entradasCoincidentes(r.metodo, normalizarRuta(muestra(r.ruta)) ?? "");
      expect(e.length, `${r.metodo} ${r.ruta}`).toBe(1);
      expect(e[0].modulos).toEqual([]);
    }
  });
});
