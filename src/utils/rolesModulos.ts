// Roles por empresa y módulos a los que entra cada uno. Contrato compartido entre el servidor (que
// autoriza) y el navegador (que arma el menú y el mantenimiento de roles): sin dependencias de Node.
//
// Un rol de empresa siempre parte de un ROL BASE ('Profesional' o 'Contador') y solo RESTRINGE: marca a
// qué módulos entra. Dentro de un módulo manda el rol base (p. ej. anular facturas sigue siendo solo del
// Administrador y el Contador sigue siendo de solo lectura). Nunca da más acceso que su rol base.
// El Administrador es fijo: entra a todo y no se edita.

export type RolBase = 'Administrador' | 'Profesional' | 'Contador';
/** Roles base que se pueden ajustar y de los que pueden partir los roles propios de la empresa. */
export type RolBaseEditable = Exclude<RolBase, 'Administrador'>;

export const ROLES_BASE_EDITABLES: readonly RolBaseEditable[] = ['Profesional', 'Contador'];

/** Los ids coinciden con las pestañas de la aplicación (TabId en src/App.tsx). */
export type ModuloId =
  | 'dashboard' | 'patients' | 'casos' | 'agenda' | 'consultations'
  | 'facturacion' | 'cxp' | 'cxp-recibidas' | 'proveedores' | 'reportes-fiscales' | 'consultas-hacienda' | 'reporteria'
  | 'branding' | 'reservas-online';

export interface DefinicionModulo {
  id: ModuloId;
  nombre: string;
  grupo: 'Clínica' | 'Finanzas' | 'Configuración';
}

// "Mi Perfil" y "Manual de Usuario" no aparecen: todo usuario entra siempre. "Administración SaaS"
// tampoco: depende de la empresa de plataforma, no del rol.
export const MODULOS: readonly DefinicionModulo[] = [
  { id: 'dashboard', nombre: 'Resumen', grupo: 'Clínica' },
  { id: 'patients', nombre: 'Pacientes / Clientes', grupo: 'Clínica' },
  { id: 'casos', nombre: 'Casos y Documentos', grupo: 'Clínica' },
  { id: 'agenda', nombre: 'Agenda y Calendario', grupo: 'Clínica' },
  { id: 'consultations', nombre: 'Historial de Citas', grupo: 'Clínica' },
  { id: 'facturacion', nombre: 'Facturación', grupo: 'Finanzas' },
  { id: 'cxp', nombre: 'Cuentas por pagar', grupo: 'Finanzas' },
  { id: 'cxp-recibidas', nombre: 'Facturas recibidas', grupo: 'Finanzas' },
  { id: 'proveedores', nombre: 'Proveedores', grupo: 'Finanzas' },
  { id: 'reportes-fiscales', nombre: 'Reportes Fiscales', grupo: 'Finanzas' },
  { id: 'consultas-hacienda', nombre: 'Consultas Hacienda', grupo: 'Finanzas' },
  { id: 'reporteria', nombre: 'Reportería', grupo: 'Finanzas' },
  { id: 'branding', nombre: 'Personalizar empresa', grupo: 'Configuración' },
  { id: 'reservas-online', nombre: 'Reservas en Línea', grupo: 'Configuración' }
];

const TODOS: readonly ModuloId[] = MODULOS.map(m => m.id);

/** Lo máximo que permite cada rol base (y lo que tiene mientras la empresa no lo ajuste). */
export const MODULOS_POR_ROL_BASE: Record<RolBase, readonly ModuloId[]> = {
  Administrador: TODOS,
  Profesional: TODOS,
  Contador: ['facturacion', 'cxp', 'cxp-recibidas', 'proveedores', 'reportes-fiscales', 'consultas-hacienda']
};

export function esModuloId(valor: unknown): valor is ModuloId {
  return typeof valor === 'string' && (TODOS as readonly string[]).includes(valor);
}

export interface RolCompania {
  /** null = rol base que la empresa todavía no ha ajustado (usa los módulos por omisión). */
  id: number | null;
  nombre: string;
  rolBase: RolBase;
  /** true en los tres roles base: no se renombran ni se borran. */
  esSistema: boolean;
  /** false solo en el Administrador. */
  editable: boolean;
  modulos: ModuloId[];
  /** Usuarios (activos e inactivos) que tienen este rol. */
  usuarios: number;
}

/** POST (crear) y PUT (editar) de un rol propio. Al editar, rolBase no cambia y se ignora. */
export interface GuardarRolPeticion {
  nombre: string;
  rolBase: RolBaseEditable;
  modulos: ModuloId[];
}

/**
 * API, solo para el Administrador de la empresa (el administrador SaaS puede indicar ?idCompania=):
 *   GET    /api/roles                 → { roles: RolCompania[] } (primero los base: Administrador, Profesional, Contador)
 *   POST   /api/roles                 GuardarRolPeticion   → { rol: RolCompania }
 *   PUT    /api/roles/:id             GuardarRolPeticion   → { rol: RolCompania }
 *   PUT    /api/roles/base/:rolBase   { modulos }          → { rol: RolCompania } (Profesional o Contador)
 *   DELETE /api/roles/:id             → { ok: true }; 409 si tiene usuarios asignados
 * Errores: { error } con 4xx.
 *
 * Usuarios: POST /api/users acepta `idRol` (number | null) junto a `rol`. Con idRol, el servidor toma el
 * rol base de ese rol e ignora `rol`; con null se usa el rol base de `rol`. GET /api/users devuelve `idRol`.
 * Sesión: login y /api/me devuelven `modulos: ModuloId[]`, los módulos efectivos del usuario.
 */
export const RUTA_ROLES = '/api/roles';
