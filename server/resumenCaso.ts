// Resumen financiero de un caso legal (lo facturado, lo cobrado y lo que falta por cobrar).
// Función pura: el servidor le pasa los comprobantes y las cuentas por cobrar ya leídos.

import type { ResumenFinancieroCaso } from "../src/data/mockData";

export interface ComprobanteCaso {
  id: number;
  consecutivo: string;
  tipoDocumento: string; // 01 factura, 02 nota de débito, 03 nota de crédito, 04 tiquete
  fechaEmision: string;
  total: number;
  /** Venta neta sin IVA (facturas.subtotal = total − IVA, ya neta de descuentos); si falta se usa el total. */
  subtotal?: number;
  estado: string;
  idFacturaReferencia: number | null;
}

export interface CuentaCobrarCaso {
  idFactura: number;
  saldoPendiente: number;
  estado: string;
}

// Estados de un comprobante que nunca existió ante el cliente (Hacienda lo rechazó o falló antes de salir).
const ESTADOS_SIN_EFECTO = new Set(["RECHAZADA", "ERROR"]);

const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * facturado = facturas/tiquetes (01/04) − notas de crédito (03) + notas de débito (02) que los referencian;
 * porCobrar = saldo de las cuentas por cobrar de esas facturas; cobrado = facturado − porCobrar (mín. 0).
 * Solo cuentan comprobantes reales: los SIMULADA (de prueba) van aparte en facturadoPrueba. Una factura
 * ANULADA no cuenta ni como real ni como de prueba, y sus notas tampoco.
 */
export type CalculoHonorarios = "MONTO" | "CONSULTA" | "SIN_COBRO";

export interface OpcionesResumenCaso {
  /** Código de la modalidad de honorarios del caso (null = sin modalidad, se trata como monto). */
  modalidad?: string | null;
  /** Nombre de la modalidad, para que la pantalla no tenga que buscarlo. */
  nombreModalidad?: string | null;
  /** Cómo se calcula lo que falta por facturar (columna `calculo` de la modalidad). Por omisión MONTO. */
  calculo?: CalculoHonorarios;
  /** true (por omisión) = el monto pactado incluye IVA y se compara con lo facturado con IVA. */
  incluyeIva?: boolean;
  /** Solo CONSULTA: citas completadas del caso sin factura vigente. */
  consultasPorFacturar?: number | null;
}

/** Estados de comprobante que ya existen ante el cliente: una cita con uno de ellos ligada por idCita está facturada. */
const ESTADOS_NO_VIGENTES = new Set(["ANULADA", "RECHAZADA", "ERROR"]);

/**
 * Citas COMPLETADAS de un caso que todavía no tienen una factura/tiquete vigente (01/04 que no esté
 * ANULADA, RECHAZADA ni en ERROR) ligada por idCita. Una factura de prueba (SIMULADA) cuenta como vigente.
 */
export function contarConsultasPorFacturar(
  citas: Array<{ id: number; estadoCita: string }>,
  facturas: Array<{ idCita: number | null; tipoDocumento: string; estado: string }>
): number {
  const facturadas = new Set(
    facturas
      .filter(f => f.idCita != null && (f.tipoDocumento === "01" || f.tipoDocumento === "04") && !ESTADOS_NO_VIGENTES.has(f.estado))
      .map(f => f.idCita as number)
  );
  return citas.filter(c => c.estadoCita === "COMPLETADA" && !facturadas.has(c.id)).length;
}

/**
 * facturado = facturas/tiquetes (01/04) − notas de crédito (03) + notas de débito (02) que los referencian;
 * porCobrar = saldo de las cuentas por cobrar de esas facturas; cobrado = facturado − porCobrar (mín. 0).
 * Solo cuentan comprobantes reales: los SIMULADA (de prueba) van aparte en facturadoPrueba. Una factura
 * ANULADA no cuenta ni como real ni como de prueba, y sus notas tampoco.
 * facturadoSinIva: lo mismo con la venta neta sin IVA. Con modalidad MONTO, porFacturar/facturadoDeMas son
 * pactado − facturado (con o sin IVA según `incluyeIva`); con CONSULTA o SIN_COBRO quedan en null.
 */
export function calcularResumenCaso(
  pactado: number | null,
  comprobantes: ComprobanteCaso[],
  cuentas: CuentaCobrarCaso[],
  opciones: OpcionesResumenCaso = {}
): ResumenFinancieroCaso {
  const vigentes = comprobantes.filter(c => !ESTADOS_SIN_EFECTO.has(c.estado));
  const montoDe = (c: ComprobanteCaso, sinIva: boolean) => Number(sinIva ? (c.subtotal ?? c.total) : c.total) || 0;
  const sumar = (lista: ComprobanteCaso[], sinIva: boolean) => lista.reduce((acc, c) => acc + montoDe(c, sinIva), 0);

  // Facturado de un conjunto de comprobantes (reales o de prueba) con la regla de notas.
  const facturadoDe = (docs: ComprobanteCaso[]): { total: number; sinIva: number; idsBase: Set<number> } => {
    // Una factura ANULADA ya quedó sin efecto (la anuló su nota de crédito, que no debe restarse otra vez):
    // ni ella ni las notas que la referencian cuentan.
    const bases = docs.filter(c => (c.tipoDocumento === "01" || c.tipoDocumento === "04") && c.estado !== "ANULADA");
    const idsBase = new Set(bases.map(c => c.id));
    const notas = docs.filter(c => (c.tipoDocumento === "02" || c.tipoDocumento === "03") && c.idFacturaReferencia != null && idsBase.has(c.idFacturaReferencia));
    const neto = (sinIva: boolean) => redondear(
      sumar(bases, sinIva) - sumar(notas.filter(n => n.tipoDocumento === "03"), sinIva) + sumar(notas.filter(n => n.tipoDocumento === "02"), sinIva)
    );
    return { total: neto(false), sinIva: neto(true), idsBase };
  };

  // Los SIMULADA (de prueba) no son facturación real: se totalizan aparte.
  const reales = facturadoDe(vigentes.filter(c => c.estado !== "SIMULADA"));
  const facturado = reales.total;
  const facturadoSinIva = reales.sinIva;
  const facturadoPrueba = facturadoDe(vigentes.filter(c => c.estado === "SIMULADA")).total;
  const idsBase = reales.idsBase;

  const calculo = opciones.calculo ?? "MONTO";
  let porFacturar: number | null = null;
  let facturadoDeMas: number | null = null;
  if (calculo === "MONTO" && pactado != null) {
    const diferencia = redondear(pactado - ((opciones.incluyeIva ?? true) ? facturado : facturadoSinIva));
    porFacturar = Math.max(0, diferencia);
    facturadoDeMas = Math.max(0, redondear(-diferencia));
  }

  const cuentasVigentes = cuentas.filter(c => idsBase.has(c.idFactura) && c.estado !== "ANULADA");
  const porCobrar = redondear(cuentasVigentes.reduce((acc, c) => acc + Number(c.saldoPendiente || 0), 0));
  const cobrado = redondear(Math.max(0, facturado - porCobrar));

  const saldoDe = (idFactura: number): number | null => {
    const propias = cuentas.filter(c => c.idFactura === idFactura && c.estado !== "ANULADA");
    return propias.length === 0 ? null : redondear(propias.reduce((acc, c) => acc + Number(c.saldoPendiente || 0), 0));
  };

  const lista = [...comprobantes]
    .filter(c => ["01", "02", "03", "04"].includes(c.tipoDocumento))
    .sort((a, b) => (a.fechaEmision === b.fechaEmision ? a.id - b.id : a.fechaEmision < b.fechaEmision ? -1 : 1))
    .map(c => ({
      id: c.id,
      consecutivo: c.consecutivo,
      tipoDocumento: c.tipoDocumento,
      fechaEmision: c.fechaEmision,
      total: Number(c.total || 0),
      estado: c.estado,
      saldoPendiente: saldoDe(c.id)
    }));

  return {
    pactado, facturado, cobrado, porCobrar, facturadoPrueba, facturadoSinIva,
    modalidad: opciones.modalidad ?? null,
    nombreModalidad: opciones.nombreModalidad ?? null,
    calculo,
    porFacturar, facturadoDeMas,
    consultasPorFacturar: calculo === "CONSULTA" ? (opciones.consultasPorFacturar ?? 0) : null,
    facturas: lista
  };
}
