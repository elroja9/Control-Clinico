// Lógica pura del acceso por módulo en el navegador (el servidor es la barrera real: esto solo decide
// qué mostrar). Los módulos coinciden con las pestañas (ver src/utils/rolesModulos.ts); "Mi Perfil",
// "Manual de Usuario" y "Administración SaaS" nunca se filtran por módulo.

import { esModuloId, type ModuloId } from './rolesModulos';

/** Pestañas a las que todo usuario entra, sin importar sus módulos. */
export const TABS_SIN_FILTRO: readonly string[] = ['mi-perfil', 'manual', 'saas-admin'];

/** Pestaña a la que se va cuando no hay ninguna otra permitida. */
export const TAB_RESPALDO = 'mi-perfil';

/**
 * Convierte lo que responde el servidor en la lista de módulos. Devuelve null si no es una lista
 * (servidor anterior a los roles por empresa): en ese caso no se filtra nada.
 */
export function normalizarModulos(valor: unknown): ModuloId[] | null {
  if (!Array.isArray(valor)) return null;
  return valor.filter(esModuloId);
}

/** ¿Puede entrar a la pestaña? Con `modulos` null (sin información) siempre sí. */
export function tabPermitidaPorModulos(tab: string, modulos: readonly ModuloId[] | null): boolean {
  if (modulos === null) return true;
  if (TABS_SIN_FILTRO.includes(tab)) return true;
  return esModuloId(tab) && modulos.includes(tab);
}

/**
 * ¿El módulo existe para el perfil de la empresa? Casos y documentos es solo de un despacho (Legal);
 * el historial de citas y la reportería cuentan sesiones clínicas y no aplican a un despacho.
 */
export function moduloAplicaAPerfil(modulo: ModuloId, perfilCompania: string | null | undefined): boolean {
  const esLegal = perfilCompania === 'Legal';
  if (modulo === 'casos') return esLegal;
  if (modulo === 'consultations' || modulo === 'reporteria') return !esLegal;
  return true;
}

/**
 * Marca o desmarca los módulos `visibles` sin tocar el resto: los que no se muestran (p. ej. por el
 * perfil de la empresa) conservan su valor guardado.
 */
export function aplicarSeleccion(actuales: readonly ModuloId[], visibles: readonly ModuloId[], marcar: boolean): ModuloId[] {
  const resto = actuales.filter(m => !visibles.includes(m));
  return marcar ? [...resto, ...visibles] : resto;
}

/**
 * Pestaña que se debe mostrar: la pedida si está permitida; si no, la primera permitida de
 * `candidatas` (en el orden del menú) y, si no hay ninguna, Mi Perfil.
 */
export function tabDeAterrizaje<T extends string>(
  tab: T,
  modulos: readonly ModuloId[] | null,
  candidatas: readonly T[]
): T | typeof TAB_RESPALDO {
  if (tabPermitidaPorModulos(tab, modulos)) return tab;
  return candidatas.find(c => tabPermitidaPorModulos(c, modulos)) ?? TAB_RESPALDO;
}
