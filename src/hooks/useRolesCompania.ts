import { useCallback, useEffect, useState } from 'react';
import { RUTA_ROLES, type RolCompania } from '../utils/rolesModulos';

/** Clave estable de un rol para los selectores: los roles base no llevan idRol; los propios, sí. */
export const claveRol = (rol: Pick<RolCompania, 'id' | 'esSistema' | 'rolBase'>): string =>
  rol.esSistema || rol.id === null ? `base:${rol.rolBase}` : `rol:${rol.id}`;

/**
 * Roles de la empresa (GET /api/roles, solo Administrador). Si `activo` es false no pide nada.
 * Un fallo no rompe la pantalla: deja `error` con el motivo y la lista vacía.
 */
export function useRolesCompania(activo: boolean) {
  const [roles, setRoles] = useState<RolCompania[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    setCargando(true);
    try {
      const res = await fetch(RUTA_ROLES);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'No se pudieron cargar los roles.');
      setRoles(Array.isArray(data?.roles) ? data.roles : []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los roles.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (activo) void recargar();
  }, [activo, recargar]);

  return { roles, cargando, error, recargar };
}
