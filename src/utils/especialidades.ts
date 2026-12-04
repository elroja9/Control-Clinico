// Especialidades de una clínica (perfil 'Ambas' = Nutrición + Fisioterapia). La lista de especialidades
// vive en la BD (perfiles_compania.especialidades); aquí solo hay utilidades puras para manejarla.
// Compartido entre servidor y cliente.

/** String recortado; vacío o no-string → null. */
export function normalizarEspecialidad(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

/** Separa por coma, recorta, quita vacíos y duplicados conservando el orden. */
export function parsearEspecialidades(v: string | null | undefined): string[] {
  if (typeof v !== 'string') return [];
  const resultado: string[] = [];
  for (const parte of v.split(',')) {
    const t = parte.trim();
    if (t !== '' && !resultado.includes(t)) resultado.push(t);
  }
  return resultado;
}

/** true si la clínica ofrece más de una especialidad. */
export function hayVariasEspecialidades(lista: string[] | null | undefined): boolean {
  return Array.isArray(lista) && lista.length > 1;
}

/** true si alguno de los dos es null/vacío (atiende todas) o si son iguales. */
export function profesionalAtiende(
  especialidadProfesional: string | null | undefined,
  especialidad: string | null | undefined
): boolean {
  const a = normalizarEspecialidad(especialidadProfesional);
  const b = normalizarEspecialidad(especialidad);
  return a === null || b === null || a === b;
}

/** Misma semántica que profesionalAtiende, para el servicio (null = aplica a todas). */
export function servicioDeEspecialidad(
  especialidadServicio: string | null | undefined,
  especialidad: string | null | undefined
): boolean {
  return profesionalAtiende(especialidadServicio, especialidad);
}

/** Especialidad de una cita: la primera no vacía entre elegida, servicio y profesional. */
export function especialidadDeCita(p: {
  elegida?: string | null;
  servicio?: string | null;
  profesional?: string | null;
}): string | null {
  return normalizarEspecialidad(p.elegida) ?? normalizarEspecialidad(p.servicio) ?? normalizarEspecialidad(p.profesional);
}
