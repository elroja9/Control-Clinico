// Reportes de IVA por período (compras desde el XML del proveedor y ventas desde los comprobantes
// emitidos), con filtros y exportación a Excel. Contrato compartido entre el servidor (que arma las
// filas) y el navegador (que las pinta y pide el Excel): sin dependencias de Node.
//
// Todos los montos de las filas están en COLONES. Si el comprobante vino en otra moneda, se
// convirtieron con el tipo de cambio que el propio comprobante declara (columnas moneda/tipoCambio).
// Las notas de crédito restan: sus montos van en NEGATIVO, para que las sumas den el neto del período.

/** Filtros comunes. Fechas 'YYYY-MM-DD' (hora de Costa Rica), ambas inclusive. */
export interface FiltrosReporteIva {
  desde: string;
  hasta: string;
  /** Código de tarifa de IVA del catálogo de Hacienda (CODIGO_TARIFA_IVA: '08' = 13 %, '01' = 0 %...). */
  tarifa?: string;
  /** Tipo de documento: '01' factura, '02' nota de débito, '03' nota de crédito, '04' tiquete. */
  tipoDocumento?: string;
}

export interface FiltrosReporteIvaCompras extends FiltrosReporteIva {
  /** Texto: coincide con la cédula (solo dígitos) o con parte del nombre del proveedor. */
  proveedor?: string;
  /** Estado del comprobante en el sistema: PENDIENTE, IMPORTADA o DESCARTADA. */
  estado?: string;
  /** Actividad económica del emisor (código CIIU del XML). */
  actividad?: string;
}

export interface FiltrosReporteIvaVentas extends FiltrosReporteIva {
  /** Texto: coincide con la identificación (solo dígitos) o con parte del nombre del cliente. */
  cliente?: string;
  /** 'declarables' (por omisión: lo que entra al D-104) o 'todos' (incluye rechazados, pendientes...). */
  alcance?: 'declarables' | 'todos';
}

/** Una línea de un comprobante RECIBIDO (compra), leída del XML guardado. */
export interface FilaCompraIva {
  idComprobante: number;
  /** De dónde llegó el XML: bandeja de correo o importación manual del archivo. */
  origen: 'CORREO' | 'MANUAL';
  estado: string;
  idCuentaPagar: number | null;
  /** Condición de impuesto con que se registró la cuenta por pagar (null si no está registrada). */
  condicionImpuesto: string | null;
  tipoDocumento: string;
  nombreTipo: string;
  clave: string | null;
  consecutivo: string | null;
  fechaEmision: string | null;
  proveedorNombre: string | null;
  proveedorNombreComercial: string | null;
  proveedorTipoIdentificacion: string | null;
  proveedorIdentificacion: string | null;
  actividadEmisor: string | null;
  receptorIdentificacion: string | null;
  condicionVenta: string | null;
  condicionVentaNombre: string | null;
  plazoCredito: number | null;
  /** Medios de pago del comprobante, por nombre, separados por coma. */
  mediosPago: string;
  moneda: string;
  tipoCambio: number;
  numeroLinea: number;
  codigoCabys: string | null;
  codigoComercial: string | null;
  detalle: string;
  cantidad: number;
  unidadMedida: string | null;
  precioUnitario: number;
  descuento: number;
  /** Base de la línea después del descuento (SubTotal). */
  base: number;
  codigoTarifaIva: string | null;
  porcentajeIva: number;
  /** IVA neto de la línea (lo exonerado no se pagó). */
  montoIva: number;
  montoExonerado: number;
  /** "tipo número (institución)" de la exoneración, o null. */
  exoneracion: string | null;
  /** Impuestos de la línea que no son IVA (selectivo, específicos...). */
  otrosImpuestos: number;
  totalLinea: number;
}

/** Una línea de un comprobante EMITIDO por la empresa (venta). */
export interface FilaVentaIva {
  idFactura: number;
  tipoDocumento: string;
  nombreTipo: string;
  clave: string | null;
  consecutivo: string | null;
  fechaEmision: string;
  estado: string;
  clienteNombre: string | null;
  clienteTipoIdentificacion: string | null;
  clienteIdentificacion: string | null;
  condicionVenta: string | null;
  medioPago: string | null;
  /** Clave del documento que corrige (notas de crédito y débito), o null. */
  referencia: string | null;
  numeroLinea: number;
  codigoCabys: string | null;
  detalle: string;
  cantidad: number;
  unidadMedida: string | null;
  precioUnitario: number;
  descuento: number;
  base: number;
  codigoTarifaIva: string | null;
  porcentajeIva: number;
  montoIva: number;
  totalLinea: number;
}

/** Cuenta por pagar del período que no tiene XML guardado (registrada a mano): solo trae el IVA total. */
export interface GastoSinXml {
  idCuentaPagar: number;
  fecha: string;
  proveedorNombre: string | null;
  proveedorIdentificacion: string | null;
  numeroFactura: string | null;
  claveComprobante: string | null;
  esServicio: boolean;
  condicionImpuesto: string | null;
  montoTotal: number;
  ivaAcreditable: number;
}

export interface ResumenTarifaIva {
  codigoTarifaIva: string | null;
  descripcion: string;
  porcentajeIva: number;
  lineas: number;
  base: number;
  iva: number;
  total: number;
}

export interface TotalesReporteIva {
  documentos: number;
  lineas: number;
  base: number;
  iva: number;
  total: number;
}

export interface ReporteIvaCompras {
  filtros: FiltrosReporteIvaCompras;
  filas: FilaCompraIva[];
  resumenPorTarifa: ResumenTarifaIva[];
  totales: TotalesReporteIva;
  gastosSinXml: GastoSinXml[];
  /** Comprobantes que no se pudieron leer, y otras advertencias para el usuario. */
  avisos: string[];
}

export interface ReporteIvaVentas {
  filtros: FiltrosReporteIvaVentas;
  filas: FilaVentaIva[];
  resumenPorTarifa: ResumenTarifaIva[];
  totales: TotalesReporteIva;
  avisos: string[];
}

/** Rutas de la API (GET). La de Excel recibe los mismos parámetros y responde un .xlsx. */
export const RUTAS_REPORTE_IVA = {
  compras: '/api/reportes/iva-compras',
  comprasExcel: '/api/reportes/iva-compras/excel',
  ventas: '/api/reportes/iva-ventas',
  ventasExcel: '/api/reportes/iva-ventas/excel',
} as const;
