// Detalle de un comprobante electrónico RECIBIDO de un proveedor (factura, tiquete, nota de crédito o
// de débito) tal como lo muestra la bandeja de correo y el "Cargar XML". Módulo compartido entre el
// servidor (que arma el detalle leyendo el XML) y el navegador (que lo pinta): sin dependencias de Node.
// Los códigos son los catálogos oficiales de Hacienda (v4.4), no valores de negocio configurables.

/** Cómo se trata el IVA de una compra: 01 crédito total, 02 parcial, 03 bien de capital, 04 sin crédito. */
export type CondicionImpuesto = '01' | '02' | '03' | '04';

export const CONDICIONES_IMPUESTO: { codigo: CondicionImpuesto; nombre: string; descripcion: string }[] = [
  { codigo: '01', nombre: 'Genera crédito de IVA', descripcion: 'Compra relacionada con la actividad: todo el IVA es acreditable.' },
  { codigo: '02', nombre: 'Crédito parcial de IVA', descripcion: 'Solo una parte del IVA es acreditable (indique el monto).' },
  { codigo: '03', nombre: 'Bien de capital', descripcion: 'Activo depreciable: IVA acreditable y se deprecia en el D-101.' },
  { codigo: '04', nombre: 'Gasto sin crédito fiscal', descripcion: 'Gasto corriente que no genera crédito de IVA.' },
];

export interface ParteComprobante {
  nombre: string | null;
  nombreComercial: string | null;
  tipoIdentificacion: string | null;
  identificacion: string | null;
  correo: string | null;
  telefono: string | null;
  provincia: string | null;
  canton: string | null;
  distrito: string | null;
  otrasSenas: string | null;
}

export interface ExoneracionLinea {
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  institucion: string | null;
  fechaEmision: string | null;
  porcentaje: number | null;
  monto: number;
}

export interface ImpuestoLinea {
  codigo: string | null;
  codigoTarifa: string | null;
  tarifa: number | null;
  monto: number;
  esIva: boolean;
  exoneracion: ExoneracionLinea | null;
}

export interface LineaComprobante {
  numeroLinea: number;
  codigoCabys: string | null;
  codigosComerciales: { tipo: string | null; codigo: string }[];
  detalle: string;
  cantidad: number;
  unidadMedida: string | null;
  precioUnitario: number;
  montoTotal: number;
  descuento: number;
  naturalezaDescuento: string | null;
  subTotal: number;
  baseImponible: number | null;
  impuestos: ImpuestoLinea[];
  impuestoNeto: number;
  montoTotalLinea: number;
}

export interface OtroCargo {
  tipoDocumento: string | null;
  detalle: string | null;
  porcentaje: number | null;
  monto: number;
}

export interface ReferenciaComprobante {
  tipoDocumento: string | null;
  numero: string | null;
  fechaEmision: string | null;
  codigo: string | null;
  razon: string | null;
}

export interface ResumenComprobante {
  totalServGravados: number;
  totalServExentos: number;
  totalServExonerado: number;
  totalServNoSujeto: number;
  totalMercanciasGravadas: number;
  totalMercanciasExentas: number;
  totalMercExonerada: number;
  totalMercNoSujeta: number;
  totalGravado: number;
  totalExento: number;
  totalExonerado: number;
  totalNoSujeto: number;
  totalVenta: number;
  totalDescuentos: number;
  totalVentaNeta: number;
  totalImpuesto: number;
  totalIVADevuelto: number;
  totalOtrosCargos: number;
  totalComprobante: number;
  desgloseImpuesto: { codigo: string | null; codigoTarifa: string | null; total: number }[];
}

export interface DetalleComprobante {
  tipoDocumento: string;
  nombreTipo: string;
  version: string | null;
  clave: string | null;
  numeroConsecutivo: string | null;
  fechaEmision: string | null;
  codigoActividadEmisor: string | null;
  codigoActividadReceptor: string | null;
  emisor: ParteComprobante;
  receptor: ParteComprobante | null;
  condicionVenta: string | null;
  condicionVentaNombre: string | null;
  plazoCredito: number | null;
  mediosPago: { codigo: string; nombre: string; monto: number | null }[];
  moneda: string;
  tipoCambio: number;
  lineas: LineaComprobante[];
  otrosCargos: OtroCargo[];
  referencias: ReferenciaComprobante[];
  /** Montos en la moneda del comprobante. */
  resumen: ResumenComprobante;
  totalComprobanteColones: number;
  totalImpuestoColones: number;
  /** En colones, misma regla que importar-xml (0 si tiquete o sin receptor). */
  ivaAcreditableSugerido: number;
  /** false si es tiquete (04) o no trae receptor. */
  permiteCreditoFiscal: boolean;
  advertencias: string[];
  // Solo los llena el servidor según la empresa de la sesión:
  receptorEsLaEmpresa: boolean | null;
  proveedorExistente: { id: number; nombre: string } | null;
}

export interface FacturaCorreoResumen {
  pendientes: number;
}

// --- Catálogos de Hacienda (nombres para mostrar) ---

const TIPOS_DOCUMENTO: Record<string, string> = {
  '01': 'Factura electrónica',
  '02': 'Nota de débito',
  '03': 'Nota de crédito',
  '04': 'Tiquete electrónico',
  '08': 'Factura electrónica de compra',
  '09': 'Factura electrónica de exportación',
};

const CONDICIONES_VENTA: Record<string, string> = {
  '01': 'Contado',
  '02': 'Crédito',
  '03': 'Consignación',
  '04': 'Apartado',
  '05': 'Arrendamiento con opción de compra',
  '06': 'Arrendamiento en función financiera',
  '07': 'Cobro a favor de un tercero',
  '08': 'Servicios prestados al Estado a crédito',
  '09': 'Pago del servicio prestado al Estado',
  '10': 'Venta a crédito en IVA hasta 90 días',
  '12': 'Venta mercancía no nacionalizada',
  '13': 'Venta bienes usados no contribuyente',
  '14': 'Arrendamiento operativo',
  '15': 'Arrendamiento financiero',
  '99': 'Otros',
};

const MEDIOS_PAGO: Record<string, string> = {
  '01': 'Efectivo',
  '02': 'Tarjeta',
  '03': 'Cheque',
  '04': 'Transferencia – depósito bancario',
  '05': 'Recaudado por terceros',
  '06': 'SINPE Móvil',
  '07': 'Plataforma digital',
  '99': 'Otros',
};

const TIPOS_IDENTIFICACION: Record<string, string> = {
  '01': 'Física',
  '02': 'Jurídica',
  '03': 'DIMEX',
  '04': 'NITE',
  '05': 'Extranjero no domiciliado',
  '06': 'No contribuyente',
};

const CODIGOS_IMPUESTO: Record<string, string> = {
  '01': 'IVA',
  '02': 'Selectivo de consumo',
  '03': 'Combustibles',
  '04': 'Específico de bebidas envasadas sin alcohol y jabones de tocador',
  '05': 'Específico sobre las bebidas alcohólicas',
  '06': 'Específico sobre cervezas',
  '07': 'IVA cálculo especial',
  '08': 'IVA régimen de bienes usados',
  '12': 'Impuesto específico al cemento',
  '99': 'Otros',
};

export function nombreCondicionImpuesto(codigo: string | null | undefined): string {
  const c = CONDICIONES_IMPUESTO.find(x => x.codigo === codigo);
  return c ? c.nombre : (codigo ? `Condición ${codigo}` : 'Sin clasificar');
}

export function nombreTipoDocumento(codigo: string | null | undefined): string {
  return (codigo && TIPOS_DOCUMENTO[codigo]) || (codigo ? `Comprobante ${codigo}` : 'Comprobante');
}

export function nombreCondicionVenta(codigo: string | null | undefined): string {
  return (codigo && CONDICIONES_VENTA[codigo]) || (codigo ? `Condición ${codigo}` : '');
}

export function nombreMedioPago(codigo: string | null | undefined): string {
  return (codigo && MEDIOS_PAGO[codigo]) || (codigo ? `Medio ${codigo}` : '');
}

export function nombreTipoIdentificacion(codigo: string | null | undefined): string {
  return (codigo && TIPOS_IDENTIFICACION[codigo]) || (codigo ? `Tipo ${codigo}` : '');
}

export function nombreCodigoImpuesto(codigo: string | null | undefined): string {
  return (codigo && CODIGOS_IMPUESTO[codigo]) || (codigo ? `Impuesto ${codigo}` : 'Impuesto');
}

const TARIFAS_IVA: Record<string, string> = {
  '01': '0 %',
  '02': '1 %',
  '03': '2 %',
  '04': '4 %',
  '05': '0 % transitorio',
  '06': '4 % transitorio',
  '07': '8 % transitorio',
  '08': '13 %',
  '09': '0,5 %',
  '10': 'Exento',
  '11': '0 % sin derecho a crédito'
};

/** Tarifa legible ("2 %"): la numérica si viene; si no, la del catálogo de Hacienda por código de tarifa. */
export function nombreCodigoTarifa(codigo: string | null | undefined, tarifa?: number | null): string {
  if (tarifa != null && Number.isFinite(Number(tarifa))) return `${String(Number(tarifa)).replace('.', ',')} %`;
  return (codigo && TARIFAS_IVA[codigo]) || (codigo ? `tarifa ${codigo}` : '');
}

/**
 * Condición de impuesto de una cuenta por pagar ya registrada: la guardada, o la deducida de lo que
 * tiene (bien de capital, IVA acreditable).
 */
export function condicionImpuestoDeCuenta(cuenta: {
  esBienCapital?: boolean | number | null;
  condicionImpuesto?: string | null;
  ivaAcreditable?: number | null;
}): CondicionImpuesto {
  if (cuenta.esBienCapital) return '03';
  const guardada = CONDICIONES_IMPUESTO.find(c => c.codigo === cuenta.condicionImpuesto);
  if (guardada) return guardada.codigo;
  if ((Number(cuenta.ivaAcreditable) || 0) > 0) return '01';
  return '04';
}
