// Verificación de un código CABYS contra el catálogo de Hacienda, con caché en memoria.
// Funciones sin acceso a BD ni a la red (la consulta se inyecta) para poder probarlas.
//
// Import exclusivo del servidor.

export type EstadoCabys = "EXISTE" | "NO_EXISTE" | "SIN_RESPUESTA";

export interface ResultadoCabys {
  estado: EstadoCabys;
  descripcion?: string;
  /** Tarifa de IVA (%) que indica Hacienda, si la trae. */
  impuesto?: number | null;
}

interface EntradaCacheCabys {
  existe: boolean;
  descripcion: string;
  impuesto: number | null;
  /** Instante (ms) en que la entrada deja de valer. */
  vence: number;
}

export type CacheCabys = Map<string, EntradaCacheCabys>;

const RE_CODIGO_CABYS = /^\d{13}$/;
/** Tope de entradas antes de purgar las vencidas (evita crecer sin límite con códigos arbitrarios). */
const CABYS_CACHE_PURGA_DESDE = 5000;

export function crearCacheCabys(): CacheCabys {
  return new Map();
}

/**
 * Verifica un CABYS. NO_EXISTE solo si Hacienda respondió y no lo encontró; un error de red, un
 * timeout o una respuesta no válida es SIN_RESPUESTA y NO se guarda en la caché.
 * `consultar` devuelve los ítems que Hacienda encontró para el código.
 */
export async function verificarCabysConCache(
  cache: CacheCabys,
  codigo: string,
  consultar: (codigo: string) => Promise<Array<{ codigo: string; descripcion: string; impuesto: number | null }>>,
  ttlMs: number,
  ahora: () => number = Date.now
): Promise<ResultadoCabys> {
  const cod = String(codigo ?? "").trim();
  // Un código mal formado no existe en el catálogo: no hace falta preguntar.
  if (!RE_CODIGO_CABYS.test(cod)) return { estado: "NO_EXISTE" };

  const enCache = cache.get(cod);
  if (enCache && enCache.vence > ahora()) {
    return enCache.existe
      ? { estado: "EXISTE", descripcion: enCache.descripcion, impuesto: enCache.impuesto }
      : { estado: "NO_EXISTE" };
  }

  let items: Array<{ codigo: string; descripcion: string; impuesto: number | null }>;
  try {
    items = await consultar(cod);
  } catch {
    return { estado: "SIN_RESPUESTA" };
  }

  const encontrado = items.find(i => i.codigo === cod);
  if (cache.size >= CABYS_CACHE_PURGA_DESDE) {
    const t = ahora();
    for (const [k, v] of cache) if (v.vence <= t) cache.delete(k);
  }
  cache.set(cod, {
    existe: !!encontrado,
    descripcion: encontrado?.descripcion ?? "",
    impuesto: encontrado?.impuesto ?? null,
    vence: ahora() + ttlMs
  });
  return encontrado
    ? { estado: "EXISTE", descripcion: encontrado.descripcion, impuesto: encontrado.impuesto }
    : { estado: "NO_EXISTE" };
}
