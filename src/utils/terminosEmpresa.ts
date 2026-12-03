import { terminoPersona } from './terminoPersona';

// Textos por perfil que el servidor entrega en `company.terminos` (viven en BD, no en el código).
export interface TerminosEmpresa {
  empresa: string;  // «clínica», «despacho»…
  persona: string;  // «paciente», «cliente»…
  personas: string; // plural
}

interface ConTerminos {
  terminos?: TerminosEmpresa | null;
  perfilCompania?: string;
}

/**
 * Términos propios del perfil Legal. Para cualquier otro perfil devuelve null: ese perfil conserva
 * exactamente los textos originales (clínica, paciente…), así que quien llama usa su literal de siempre.
 * En Legal, si el servidor no envía `terminos`, un texto de respaldo («despacho», cliente/clientes).
 */
export function terminosEmpresa(company?: ConTerminos | null): TerminosEmpresa | null {
  if (company?.perfilCompania !== 'Legal') return null;
  if (company.terminos) return company.terminos;
  const p = terminoPersona('Legal');
  return { empresa: 'despacho', persona: p.minuscula, personas: p.minusculaPlural };
}

/** Primera letra en mayúscula («clínica» → «Clínica»). */
export const capitalizar = (texto: string) => (texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto);
