/** Minúsculas, sin tildes ni marcas diacríticas y con espacios colapsados. */
export function normalizarTexto(v: unknown): string {
  return String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Filtra personas por nombre (todas las palabras, en cualquier orden) o por identificación
 * (texto contenido, o solo dígitos si la consulta es numérica). Sin consulta devuelve todas.
 * Devuelve una copia ordenada por nombre; no muta la entrada.
 */
export function buscarPersonas<T extends { nombreCompleto: string; identificacion?: string | null }>(
  personas: T[],
  consulta: string
): T[] {
  const q = normalizarTexto(consulta);
  const ordenadas = (lista: T[]) =>
    [...lista].sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));
  if (!q) return ordenadas(personas);

  const palabras = q.split(' ');
  const qDigitos = q.replace(/\D/g, '');
  const soloNumerica = /^[\d\s-]+$/.test(q) && qDigitos !== '';

  return ordenadas(personas.filter(p => {
    const nombre = normalizarTexto(p.nombreCompleto);
    if (palabras.every(w => nombre.includes(w))) return true;
    const ident = normalizarTexto(p.identificacion);
    if (ident.includes(q)) return true;
    return soloNumerica && ident.replace(/\D/g, '').includes(qDigitos);
  }));
}
