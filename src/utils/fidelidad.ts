// Programa de fidelidad (tarjeta de sellos): tipos de la API, cliente HTTP y textos compartidos por
// FidelidadProgramasManager, FidelidadPacientePanel y FidelidadTarjetaPublica.

export type EstadoTarjeta = 'ACTIVA' | 'COMPLETA' | 'CANJEADA' | 'VENCIDA' | 'ANULADA';
export type TipoMovimiento = 'SELLO' | 'REVERSO' | 'CANJE' | 'AJUSTE' | 'VENCIMIENTO';
export type TipoTarjetaCompania = 'WEB' | 'WEB_WALLET';

export interface ProgramaFidelidadApi {
  id: number;
  nombre: string;
  descripcion: string | null;
  sellosRequeridos: number;
  idServicioPremio: number;
  servicioPremioNombre: string | null;
  vigenciaMeses: number | null;
  colorFondo: string | null;
  colorTexto: string | null;
  activo: boolean;
  idsServicios: number[];
  tarjetasEnCurso: number;
}

export interface MovimientoFidelidadApi {
  id: number;
  tipo: TipoMovimiento;
  cantidad: number;
  idFactura: number | null;
  facturaConsecutivo: string | null;
  idCita: number | null;
  idUsuario: number | null;
  motivo: string | null;
  creadoEn: string;
}

export interface TarjetaFidelidadApi {
  id: number;
  idPrograma: number;
  idPaciente: number;
  sellos: number;
  estado: EstadoTarjeta;
  iniciadaEn: string;
  completadaEn: string | null;
  canjeadaEn: string | null;
  venceEn: string | null;
  idCitaCanje: number | null;
  tieneEnlace: boolean;
  programa: {
    nombre: string;
    sellosRequeridos: number;
    colorFondo: string | null;
    colorTexto: string | null;
    idServicioPremio: number;
    servicioPremioNombre: string | null;
    activo: boolean;
  };
  movimientos: MovimientoFidelidadApi[];
}

export interface TarjetasPacienteApi {
  fidelidadActiva: boolean;
  tarjetas: TarjetaFidelidadApi[];
}

export interface ConfiguracionFidelidadApi {
  idCompania: number;
  fidelidadActiva: boolean;
  fidelidadTipoTarjeta: TipoTarjetaCompania;
  puedeElegirWallet: boolean;
}

export interface TarjetaPublicaApi {
  clinica: { nombre: string; logoUrl: string | null; colorPrimario: string | null };
  programa: {
    nombre: string;
    descripcion: string | null;
    sellosRequeridos: number;
    colorFondo: string | null;
    colorTexto: string | null;
    premio: string | null;
  };
  paciente: { primerNombre: string };
  sellos: number;
  estado: EstadoTarjeta;
  /** Hay al menos una tarjeta COMPLETA sin canjear (sesión gratis ganada), aunque se muestre otra más nueva. */
  premioPendiente: boolean;
  premiosPendientes: number;
  venceEn: string | null;
}

/** Colores de respaldo SOLO de presentación, para programas que no definieron los suyos. */
export const COLOR_FONDO_RESPALDO = '#0d9488';
export const COLOR_TEXTO_RESPALDO = '#ffffff';

export const ETIQUETA_ESTADO: Record<EstadoTarjeta, string> = {
  ACTIVA: 'En curso',
  COMPLETA: 'Completa: sesión gratis disponible',
  CANJEADA: 'Canjeada',
  VENCIDA: 'Vencida',
  ANULADA: 'Anulada'
};

export const ETIQUETA_MOVIMIENTO: Record<TipoMovimiento, string> = {
  SELLO: 'Sello por factura',
  REVERSO: 'Reverso de sello',
  CANJE: 'Canje de sesión gratis',
  AJUSTE: 'Ajuste manual',
  VENCIMIENTO: 'Vencimiento'
};

/** Llamada a la API con cookies de sesión; lanza Error con el mensaje en español que devuelve el servidor. */
export async function pedirFidelidad<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? 'GET',
      headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Revise su conexión e intente de nuevo.');
  }
  let cuerpo: any = null;
  try {
    cuerpo = await res.json();
  } catch {
    cuerpo = null;
  }
  if (!res.ok) throw new Error(cuerpo?.error || 'No se pudo completar la operación.');
  return cuerpo as T;
}

/** Convierte la ruta relativa que devuelve el servidor (/fidelidad/<token>) en URL completa con el origen actual. */
export function urlAbsoluta(rutaRelativa: string): string {
  return `${window.location.origin}${rutaRelativa}`;
}

/** Texto del WhatsApp que se envía al paciente con el enlace de su tarjeta. */
export function mensajeWhatsappTarjeta(primerNombre: string, nombrePrograma: string, url: string): string {
  const saludo = primerNombre ? `Hola ${primerNombre}` : 'Hola';
  return `${saludo}, aquí puede ver su tarjeta de fidelidad "${nombrePrograma}" y cuántos sellos lleva: ${url}`;
}

export function formatearFecha(valor: string | null | undefined): string {
  if (!valor) return '';
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-CR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function plural(n: number, singular: string, pluralTexto: string): string {
  return `${n} ${Math.abs(n) === 1 ? singular : pluralTexto}`;
}
