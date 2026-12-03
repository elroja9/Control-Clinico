// Decisión pura de bloquear/desbloquear a un usuario desde el panel SaaS (sin Express/MySQL para
// poder probarla). El servidor aporta los conteos leídos dentro de la transacción.

export interface EntradaCambioEstado {
  activoActual: boolean;
  activoNuevo: boolean;
  /** El administrador intenta cambiar su propio usuario. */
  esPropio: boolean;
  esCompaniaPlataforma: boolean;
  rol: string;
  /** Usuarios activos de la empresa (antes del cambio). */
  activosEnEmpresa: number;
  maxUsuarios: number;
  /** Administradores activos de la empresa sin contar al usuario afectado. */
  otrosAdminsActivos: number;
}

export interface DecisionCambioEstado {
  resultado: "propio" | "sin-cambio" | "limite" | "ultimo-admin" | "aplicar";
  /** Mensaje para el cliente cuando el cambio se rechaza. */
  error?: string;
}

export function decidirCambioEstado(e: EntradaCambioEstado): DecisionCambioEstado {
  if (e.esPropio) return { resultado: "propio", error: "No puede bloquear su propio usuario." };
  if (e.activoActual === e.activoNuevo) return { resultado: "sin-cambio" };
  if (e.activoNuevo) {
    if (e.activosEnEmpresa >= e.maxUsuarios) {
      return { resultado: "limite", error: `Límite de usuarios alcanzado (máximo ${e.maxUsuarios}). Aumente el límite de la empresa para desbloquear.` };
    }
    return { resultado: "aplicar" };
  }
  // Bloqueo: la plataforma nunca se queda sin administradores activos.
  if (e.esCompaniaPlataforma && e.rol === "Administrador" && e.otrosAdminsActivos < 1) {
    return { resultado: "ultimo-admin", error: "Debe quedar al menos un administrador activo en la plataforma." };
  }
  return { resultado: "aplicar" };
}
