// Acceso por módulo de los roles de empresa (sin dependencias de Express/MySQL para poder probarlo).
//
// Es una capa EXTRA que solo restringe: usuarios.rol sigue guardando el rol base y cada regla por rol que ya
// existe en el código (Administrador/Profesional/Contador, lista blanca del Contador) sigue decidiendo qué se
// puede hacer DENTRO de un módulo. Esta capa solo decide a qué módulos entra el usuario; nunca concede nada.
//
// Cómo funciona:
//  - Módulos efectivos = módulos de la fila del rol de la empresa  ∩  módulos máximos del rol base.
//    Sin fila (rol base que la empresa no ajustó, idRol NULL) rigen los módulos por omisión del rol base.
//  - Si los módulos efectivos igualan todos los del rol base, la capa se OMITE (nada cambia para ese usuario).
//  - Al Administrador (y al administrador SaaS) nunca se le restringe nada.
//  - Cada ruta /api debe estar en TABLA_RUTAS_MODULOS. Una ruta que no esté se NIEGA a un usuario restringido
//    (falla cerrado). server/permisosModulos.test.ts recorre las rutas registradas en server.ts y server/*.ts y
//    falla nombrando las que falten, para que una ruta nueva no se olvide.

import { normalizarRuta, type UsuarioVigente } from "./accesoContador";
import { MODULOS, MODULOS_POR_ROL_BASE, esModuloId, type ModuloId, type RolBase } from "../src/utils/rolesModulos";

const ROLES_BASE: readonly RolBase[] = ["Administrador", "Profesional", "Contador"];

export function esRolBase(valor: unknown): valor is RolBase {
  return typeof valor === "string" && (ROLES_BASE as readonly string[]).includes(valor);
}

/** Usuario vigente de la caché de sesión con lo que la capa de módulos necesita guardar junto a él. */
export type UsuarioVigenteConModulos = UsuarioVigente & {
  /** usuarios.idRol (null = rol base tal cual). */
  idRol?: number | null;
  /** Módulos efectivos ya calculados; null = sin restricción (capa omitida). */
  modulos?: ModuloId[] | null;
};

/**
 * Módulos efectivos de un usuario: los del rol de la empresa recortados a lo que permite su rol base.
 * `modulosDelRol` = null/undefined significa que no hay fila de rol (rigen los de omisión del rol base).
 * Un rol base desconocido no tiene ningún módulo (falla cerrado). El resultado va sin repetidos y en el orden de MODULOS.
 */
export function modulosEfectivos(rolBase: string, modulosDelRol: readonly string[] | null | undefined): ModuloId[] {
  if (!esRolBase(rolBase)) return [];
  const maximos = MODULOS_POR_ROL_BASE[rolBase];
  if (modulosDelRol === null || modulosDelRol === undefined) return [...maximos];
  const pedidos = new Set(modulosDelRol.filter(esModuloId));
  return MODULOS.map(m => m.id).filter(id => pedidos.has(id) && maximos.includes(id));
}

/**
 * ¿Hay que aplicar el filtro por módulo? No para el Administrador ni cuando el usuario conserva todos los módulos
 * de su rol base (así nadie ve cambios hasta que la empresa restrinja un rol). Con un rol base desconocido sí.
 */
export function requiereFiltroModulos(rolBase: string, efectivos: readonly string[]): boolean {
  if (rolBase === "Administrador") return false;
  if (!esRolBase(rolBase)) return true;
  return MODULOS_POR_ROL_BASE[rolBase].some(m => !efectivos.includes(m));
}

/** Rutas de las que se puede pedir un comprobante: facturación y los módulos clínicos que facturan desde su pantalla. */
const FACTURAR: readonly ModuloId[] = ["facturacion", "agenda", "patients", "consultations", "casos"];
/** Pantallas que muestran u ofrecen elegir a los pacientes/clientes. */
const PACIENTES: readonly ModuloId[] = ["dashboard", "patients", "consultations", "agenda", "casos", "facturacion"];

export interface RutaModulo {
  /** GET, POST, PUT, DELETE… o ANY. HEAD se trata como GET (Express responde HEAD con la ruta GET). */
  metodo: string;
  /** Se prueba contra la ruta NORMALIZADA (minúsculas, sin barra final): escríbala en minúsculas. */
  patron: RegExp;
  /**
   * 'COMUN': lo que toda sesión necesita (entrar, salir, su perfil, catálogos públicos...).
   * Lista: basta tener CUALQUIERA de esos módulos. Lista vacía: nadie restringido entra (solo Administrador).
   */
  modulos: readonly ModuloId[] | "COMUN";
}

const r = (metodo: string, patron: RegExp, modulos: readonly ModuloId[] | "COMUN"): RutaModulo => ({ metodo, patron, modulos });

/**
 * Tabla de rutas. Construida mirando qué pantalla de src/App.tsx y src/components/* llama a cada endpoint.
 * Los datos compartidos (pacientes, servicios, facturas...) listan todos los módulos que los usan.
 * Cada ruta debe coincidir con UNA sola entrada (lo verifica la prueba): así el orden no importa.
 */
export const TABLA_RUTAS_MODULOS: readonly RutaModulo[] = [
  // --- Comunes a toda sesión ---
  r("ANY", /^\/api\/(login|forgot-password|solicitar-desbloqueo|logout)$/, "COMUN"),
  r("GET", /^\/api\/(me|me\/politica-contrasena|db-status|companies)$/, "COMUN"),
  r("POST", /^\/api\/me\/contrasena$/, "COMUN"),
  // Mi perfil edita al propio usuario por aquí (el handler limita a un no administrador a sí mismo).
  r("POST", /^\/api\/users$/, "COMUN"),
  r("GET", /^\/api\/mi-calendario$/, "COMUN"),
  r("POST", /^\/api\/mi-calendario$/, "COMUN"),
  // Reservas públicas, calendario ICS, tarjeta de fidelidad pública, consulta pública de contribuyente...
  r("ANY", /^\/api\/public\/.*$/, "COMUN"),

  // --- Solo Administrador (lista vacía: un usuario restringido nunca entra) ---
  r("ANY", /^\/api\/roles(\/.*)?$/, []),
  r("ANY", /^\/api\/saas\/.*$/, []),
  r("ANY", /^\/api\/companies\/[^/]+\/(estado-saas|pagos)$/, []),
  r("PUT", /^\/api\/parametros-renta\/[^/]+$/, []),

  // --- Usuarios y empresa ---
  r("GET", /^\/api\/users$/, ["dashboard", "patients", "consultations", "agenda", "casos", "branding"]),
  r("POST", /^\/api\/companies$/, ["branding"]),
  r("POST", /^\/api\/companies\/[^/]+\/servicios-defecto$/, ["branding"]),

  // --- Pacientes / clientes ---
  r("GET", /^\/api\/patients$/, PACIENTES),
  r("POST", /^\/api\/patients$/, PACIENTES),
  r("DELETE", /^\/api\/patients\/[^/]+$/, ["patients"]),
  // Receptores de factura de un paciente (el modal de facturar).
  r("GET", /^\/api\/pacientes\/[^/]+\/receptores-factura$/, FACTURAR),
  r("POST", /^\/api\/pacientes\/[^/]+\/receptores-factura$/, FACTURAR),
  r("DELETE", /^\/api\/pacientes\/[^/]+\/receptores-factura\/[^/]+$/, FACTURAR),

  // --- Consultas (historial de citas / expedientes) ---
  r("GET", /^\/api\/consultations$/, ["dashboard", "patients", "consultations", "agenda"]),
  r("POST", /^\/api\/consultations$/, ["patients", "consultations", "agenda"]),
  r("POST", /^\/api\/consultations\/[^/]+\/estado$/, ["patients", "consultations", "agenda"]),
  r("DELETE", /^\/api\/consultations\/[^/]+$/, ["patients", "consultations"]),
  r("GET", /^\/api\/porcentajes-dieta$/, ["patients", "consultations", "agenda", "branding"]),
  r("GET", /^\/api\/plantillas-dieta$/, ["patients", "consultations", "agenda", "branding"]),
  r("POST", /^\/api\/(porcentajes-dieta|plantillas-dieta)$/, ["branding"]),
  r("DELETE", /^\/api\/(porcentajes-dieta|plantillas-dieta)\/[^/]+$/, ["branding"]),

  // --- Agenda ---
  r("GET", /^\/api\/citas$/, ["dashboard", "agenda", "patients", "consultations", "casos"]),
  // Al terminar una consulta se marca la cita como completada (POST /api/citas).
  r("POST", /^\/api\/citas$/, ["agenda", "consultations", "patients"]),
  r("POST", /^\/api\/citas\/[^/]+\/(cancelar|reprogramar)$/, ["agenda"]),
  r("GET", /^\/api\/citas\/[^/]+\/historial$/, ["agenda"]),
  r("GET", /^\/api\/calendar-blocks$/, ["agenda"]),
  r("POST", /^\/api\/calendar-blocks$/, ["agenda"]),
  r("DELETE", /^\/api\/calendar-blocks\/[^/]+$/, ["agenda"]),
  r("GET", /^\/api\/notification-logs$/, ["agenda"]),
  r("POST", /^\/api\/notification-logs$/, ["agenda", "consultations", "patients", "casos"]),
  r("POST", /^\/api\/notifications\/send$/, ["agenda", "consultations", "patients"]),
  r("GET", /^\/api\/smtp-configs$/, ["agenda", "branding"]),
  r("POST", /^\/api\/smtp-configs(\/probar)?$/, ["branding"]),

  // --- Casos y documentos (despachos) ---
  r("GET", /^\/api\/casos$/, ["dashboard", "patients", "agenda", "facturacion", "casos"]),
  r("GET", /^\/api\/casos\/modalidades-honorarios$/, ["casos"]),
  r("POST", /^\/api\/casos$/, ["casos"]),
  r("DELETE", /^\/api\/casos\/[^/]+$/, ["casos"]),
  r("POST", /^\/api\/casos\/[^/]+\/(documentos|actuaciones|recordatorio)$/, ["casos"]),
  r("DELETE", /^\/api\/(documentos-caso|actuaciones-caso)\/[^/]+$/, ["casos"]),

  // --- Fidelidad ---
  r("GET", /^\/api\/fidelidad\/configuracion$/, ["agenda", "patients", "branding"]),
  r("PUT", /^\/api\/fidelidad\/configuracion$/, ["branding"]),
  r("GET", /^\/api\/fidelidad\/programas$/, ["branding"]),
  r("POST", /^\/api\/fidelidad\/programas$/, ["branding"]),
  r("POST", /^\/api\/fidelidad\/programas\/[^/]+\/activo$/, ["branding"]),
  r("GET", /^\/api\/fidelidad\/pacientes\/[^/]+\/tarjetas$/, ["agenda", "patients"]),
  r("POST", /^\/api\/fidelidad\/tarjetas\/[^/]+\/canjear$/, ["agenda", "patients"]),
  r("POST", /^\/api\/fidelidad\/tarjetas\/[^/]+\/(ajuste|enlace)$/, ["patients"]),

  // --- Servicios e inventario (catálogo compartido) ---
  r("GET", /^\/api\/servicios$/, ["dashboard", "patients", "consultations", "agenda", "facturacion", "cxp", "cxp-recibidas", "casos", "branding"]),
  r("POST", /^\/api\/servicios$/, ["branding", "cxp", "cxp-recibidas"]),
  r("POST", /^\/api\/servicios\/[^/]+\/ajustar-stock$/, ["branding"]),
  r("GET", /^\/api\/movimientos-inventario$/, ["branding"]),

  // --- Configuración de Hacienda y correo (Personalizar empresa) ---
  r("GET", /^\/api\/hacienda-config\/[^/]+$/, ["dashboard", "branding", "facturacion"]),
  r("POST", /^\/api\/hacienda-config(\/ajustar-numeracion)?$/, ["branding"]),
  r("POST", /^\/api\/hacienda\/(verificar-certificado|probar-configuracion)$/, ["branding"]),
  r("POST", /^\/api\/hacienda\/firmar$/, ["branding", "facturacion"]),
  r("GET", /^\/api\/hacienda\/cabys\/verificar$/, ["branding"]),
  r("GET", /^\/api\/imap-config(\/carpetas)?$/, ["branding"]),
  r("POST", /^\/api\/imap-config(\/probar)?$/, ["branding"]),

  // --- Consultas a Hacienda usadas también al facturar y al registrar compras ---
  r("GET", /^\/api\/(cabys|hacienda\/cabys|hacienda\/cabys\/sugeridos)$/, [...FACTURAR, "branding", "consultas-hacienda", "cxp", "cxp-recibidas"]),
  r("GET", /^\/api\/hacienda\/contribuyente\/[^/]+$/, [...FACTURAR, "consultas-hacienda", "cxp", "proveedores"]),
  r("GET", /^\/api\/hacienda\/(tipo-cambio|exoneracion\/[^/]+)$/, [...FACTURAR, "consultas-hacienda", "cxp"]),
  r("GET", /^\/api\/hacienda\/comprobantes(\/[^/]+)?$/, ["consultas-hacienda"]),
  r("GET", /^\/api\/hacienda\/catalogos$/, [...FACTURAR, "consultas-hacienda", "cxp", "cxp-recibidas"]),

  // --- Facturación y cuentas por cobrar ---
  r("GET", /^\/api\/facturas$/, ["dashboard", ...FACTURAR]),
  r("POST", /^\/api\/facturas$/, FACTURAR),
  r("POST", /^\/api\/facturas\/[^/]+\/estado$/, FACTURAR),
  r("POST", /^\/api\/facturas\/[^/]+\/(anular|nota-credito|nota-debito|reintentar-envio|reintentar-clave-nueva|reenviar-correo)$/, ["facturacion"]),
  r("GET", /^\/api\/facturas\/[^/]+\/historial-rechazos$/, ["facturacion"]),
  r("GET", /^\/api\/cxc$/, ["facturacion"]),
  r("POST", /^\/api\/cxc\/[^/]+\/pagos$/, ["facturacion"]),
  r("GET", /^\/api\/saldos-favor$/, ["facturacion"]),
  r("POST", /^\/api\/saldos-favor\/[^/]+\/(aplicar|devolver)$/, ["facturacion"]),
  r("GET", /^\/api\/reportes\/iva-ventas(\/excel)?$/, ["facturacion"]),

  // --- Cuentas por pagar, proveedores y facturas recibidas ---
  r("GET", /^\/api\/proveedores$/, ["cxp", "proveedores", "cxp-recibidas"]),
  r("POST", /^\/api\/proveedores$/, ["proveedores", "cxp", "cxp-recibidas"]),
  r("GET", /^\/api\/cxp$/, ["cxp", "proveedores", "cxp-recibidas"]),
  r("POST", /^\/api\/cxp$/, ["cxp"]),
  r("POST", /^\/api\/cxp\/[^/]+\/(clasificacion|pagos|anular)$/, ["cxp"]),
  r("POST", /^\/api\/cxp\/[^/]+\/pagos\/[^/]+\/anular$/, ["cxp"]),
  r("POST", /^\/api\/cxp\/importar-xml$/, ["cxp", "cxp-recibidas"]),
  r("GET", /^\/api\/activos-categorias$/, ["cxp", "cxp-recibidas"]),
  r("GET", /^\/api\/reportes\/iva-compras(\/excel)?$/, ["cxp"]),
  r("GET", /^\/api\/facturas-correo(\/resumen)?$/, ["cxp-recibidas"]),
  r("GET", /^\/api\/facturas-correo\/[^/]+\/(detalle|xml)$/, ["cxp-recibidas", "cxp"]),
  r("POST", /^\/api\/facturas-correo\/[^/]+\/estado$/, ["cxp-recibidas"]),
  r("POST", /^\/api\/facturas-correo\/revisar-ahora$/, ["cxp-recibidas"]),
  r("POST", /^\/api\/comprobantes-recibidos\/detalle$/, ["cxp", "cxp-recibidas"]),

  // --- Reportes ---
  r("GET", /^\/api\/reportes\/clientes-sesiones$/, ["reporteria"]),
  r("GET", /^\/api\/reportes\/(d104|d101|cierres)$/, ["reportes-fiscales"]),
  r("POST", /^\/api\/reportes\/(d104|d101)\/cerrar$/, ["reportes-fiscales"]),
  r("PUT", /^\/api\/reportes\/d101-gastos-manuales$/, ["reportes-fiscales"]),
  r("GET", /^\/api\/parametros-renta$/, ["reportes-fiscales"]),
];

/** Entradas de la tabla que coinciden con la petición (la ruta ya normalizada). */
export function entradasCoincidentes(metodo: string, rutaNormalizada: string): RutaModulo[] {
  const m = metodo.toUpperCase() === "HEAD" ? "GET" : metodo.toUpperCase();
  return TABLA_RUTAS_MODULOS.filter(e => (e.metodo === "ANY" || e.metodo === m) && e.patron.test(rutaNormalizada));
}

export type DecisionModulo = "no-api" | "permitido" | "prohibido" | "invalida";

/**
 * Decide si un usuario RESTRINGIDO (ver requiereFiltroModulos) puede hacer la petición según sus módulos efectivos.
 * La ruta se normaliza igual que en la lista blanca del Contador (mayúsculas, barra final y %xx no la evaden).
 * Una ruta /api que no esté en la tabla se niega.
 */
export function decidirAccesoModulo(metodo: string, path: string, modulos: readonly string[]): DecisionModulo {
  const ruta = normalizarRuta(path);
  if (ruta === null) return "invalida";
  if (!ruta.startsWith("/api/")) return "no-api";
  const entradas = entradasCoincidentes(metodo, ruta);
  // Sin entrada: se niega. Con varias (la prueba lo impide para las rutas reales) basta con que todas lo permitan.
  if (entradas.length === 0) return "prohibido";
  const ok = entradas.every(e => e.modulos === "COMUN" || e.modulos.some(m => modulos.includes(m)));
  return ok ? "permitido" : "prohibido";
}
