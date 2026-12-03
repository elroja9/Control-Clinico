// Lista blanca de rutas que un usuario con contraseña temporal (debeCambiarContrasena) puede usar
// hasta que cree una contraseña propia. Función pura, sin dependencias de Express/MySQL.

import { normalizarRuta } from "./accesoContador";

const RUTAS_PERMITIDAS: Array<{ metodo: string; patron: RegExp }> = [
  { metodo: "GET", patron: /^\/api\/me$/ },
  { metodo: "GET", patron: /^\/api\/me\/politica-contrasena$/ },
  { metodo: "POST", patron: /^\/api\/me\/contrasena$/ },
  { metodo: "POST", patron: /^\/api\/logout$/ },
  { metodo: "POST", patron: /^\/api\/login$/ },
  { metodo: "POST", patron: /^\/api\/forgot-password$/ },
  { metodo: "POST", patron: /^\/api\/solicitar-desbloqueo$/ },
  { metodo: "GET", patron: /^\/api\/db-status$/ },
  // Cualquier método; sin segmentos "." ni ".." para que /api/public/../users no se cuele.
  { metodo: "ANY", patron: /^\/api\/public\/(?!(?:.*\/)?\.\.?(?:\/|$)).*$/ },
];

/** true si la petición puede continuar mientras la contraseña temporal sigue pendiente de cambio. */
export function rutaPermitidaConCambioPendiente(metodo: string, ruta: string): boolean {
  const normalizada = normalizarRuta(ruta);
  if (normalizada === null) return false;
  const m = String(metodo).toUpperCase();
  return RUTAS_PERMITIDAS.some(r => (r.metodo === "ANY" || r.metodo === m) && r.patron.test(normalizada));
}
