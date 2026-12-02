// Cálculo puro de los reportes fiscales D-104 (IVA mensual) y D-101 (renta anual): reciben datos ya
// obtenidos (de MySQL o del fallback local) y devuelven el reporte, para que el GET y el cierre
// compartan exactamente la misma lógica y se puedan probar sin servidor.

import type { Company, ReporteD104, ReporteD101, GastosManualesAnuales, TarifaD104Fila, BienCapitalD101 } from "../src/data/mockData";
import { calcularImpuestoRenta, type ParametrosRenta } from "./impuestoRenta";
import { mapearCodigoTarifaIva } from "./haciendaFactura";
import type { EntradaCatalogo } from "./haciendaReglas";

const redondear2 = (n: number) => Math.round(n * 100) / 100;

interface AcumuladorTarifa { base: number; iva: number; porcentaje: number; }

/** Suma las líneas por código de tarifa de Hacienda; las líneas viejas sin código lo derivan de su porcentaje. */
function acumularLineasD104(lineas: any[], signo: 1 | -1, acc: Map<string, AcumuladorTarifa>) {
  for (const l of lineas || []) {
    const porcentaje = Number(l.porcentajeIva) || 0;
    const codigo = String(l.codigoTarifaIva ?? "").trim() || mapearCodigoTarifaIva(porcentaje);
    const fila = acc.get(codigo) ?? { base: 0, iva: 0, porcentaje };
    fila.base += (Number(l.subTotal) || 0) * signo;
    fila.iva += (Number(l.montoIva) || 0) * signo;
    acc.set(codigo, fila);
  }
}

/**
 * D-104: una fila por cada código de tarifa presente en el período, con su descripción y tarifa del
 * catálogo CODIGO_TARIFA_IVA, en el orden del catálogo. Un código que el catálogo no conoce se
 * muestra igual (con el porcentaje de sus líneas) y va al final.
 */
export function construirReporteD104(
  periodo: string,
  company: Company,
  facturasMes: any[],
  notasCreditoMes: any[],
  notasDebitoMes: any[],
  creditoFiscal: number,
  yaCerrado: boolean,
  fechaCierre: string | null,
  catalogoTarifas: EntradaCatalogo[]
): ReporteD104 {
  const acc = new Map<string, AcumuladorTarifa>();
  facturasMes.forEach(f => acumularLineasD104(f.lineas, 1, acc));
  notasDebitoMes.forEach(f => acumularLineasD104(f.lineas, 1, acc));
  notasCreditoMes.forEach(f => acumularLineasD104(f.lineas, -1, acc));

  const catalogo = new Map(catalogoTarifas.filter(e => e.tipo === "CODIGO_TARIFA_IVA").map(e => [e.codigo, e]));
  const ordenDe = (codigo: string) => catalogo.get(codigo)?.orden ?? Number.MAX_SAFE_INTEGER;
  const codigos = Array.from(acc.keys()).sort((a, b) => ordenDe(a) - ordenDe(b) || a.localeCompare(b));

  const tarifas: TarifaD104Fila[] = codigos.map(codigo => {
    const fila = acc.get(codigo)!;
    const entrada = catalogo.get(codigo);
    return {
      codigo,
      descripcion: entrada?.descripcion ?? `Código de tarifa ${codigo}`,
      tarifa: entrada?.tarifa != null ? Number(entrada.tarifa) : fila.porcentaje,
      base: redondear2(fila.base),
      iva: redondear2(fila.iva)
    };
  });

  const debitoFiscal = codigos.reduce((s, c) => s + acc.get(c)!.iva, 0);

  return {
    periodo,
    regimenSimplificado: !!company.regimenSimplificado,
    tarifas,
    debitoFiscal: redondear2(debitoFiscal),
    creditoFiscal: redondear2(creditoFiscal),
    saldoAPagar: redondear2(debitoFiscal - creditoFiscal),
    cantidadFacturas: facturasMes.length,
    cantidadNotasCredito: notasCreditoMes.length,
    cantidadNotasDebito: notasDebitoMes.length,
    yaCerrado,
    fechaCierre
  };
}

/**
 * D-101. `comprasCxPAnio` ya excluye los bienes de capital (esos entran por `bienesCapital`, con la
 * depreciación del año como gasto). Si los gastos superan los ingresos se informa la pérdida del
 * período y el impuesto queda en 0; no se arrastra a otros años.
 */
export function construirReporteD101(
  anio: number,
  company: Company,
  facturasAnio: any[],
  notasCreditoAnio: any[],
  notasDebitoAnio: any[],
  comprasCxPAnio: number,
  gastosManuales: GastosManualesAnuales,
  yaCerrado: boolean,
  fechaCierre: string | null,
  parametrosRenta: ParametrosRenta | null,
  bienesCapital: BienCapitalD101[] = []
): ReporteD101 {
  // Una Nota de Débito ACEPTADA es un ingreso adicional y una Nota de Crédito ACEPTADA (parcial o
  // de anulación) lo rebaja — igual que en el D-104, cada una en el año en que se emitió.
  const sumar = (docs: any[], campo: string) => docs.reduce((s, f) => s + (Number(f[campo]) || 0), 0);
  const ventasNetas = sumar(facturasAnio, "subtotal") + sumar(notasDebitoAnio, "subtotal") - sumar(notasCreditoAnio, "subtotal");
  const ivaAnual = sumar(facturasAnio, "totalIva") + sumar(notasDebitoAnio, "totalIva") - sumar(notasCreditoAnio, "totalIva");
  const depreciacion = bienesCapital.reduce((s, b) => s + b.depreciacionAnio, 0);
  const totalGastosDeducibles = comprasCxPAnio + depreciacion + gastosManuales.alquileres + gastosManuales.servicios + gastosManuales.planilla + gastosManuales.otros;
  const rentaNeta = ventasNetas - totalGastosDeducibles;
  const utilidadNeta = Math.max(0, rentaNeta);
  const perdidaPeriodo = Math.max(0, -rentaNeta);
  // Cédula física (01) y DIMEX (03) son personas físicas; jurídica (02) y NITE (04) tributan como jurídicas.
  const tipoContribuyente: "fisica" | "juridica" = company.tipoIdentificacion === "01" || company.tipoIdentificacion === "03" ? "fisica" : "juridica";
  // Los ingresos brutos (ventas sin IVA) deciden si una persona jurídica califica para la escala reducida.
  let impuestoRenta = 0;
  let tramos: string[] = ["No hay tramos de renta configurados: el administrador SaaS debe registrarlos en Administración SaaS › Tramos de renta."];
  if (parametrosRenta) {
    const calculo = calcularImpuestoRenta(utilidadNeta, tipoContribuyente, ventasNetas, parametrosRenta);
    impuestoRenta = calculo.total;
    tramos = parametrosRenta.anio === anio
      ? calculo.tramos
      : [`No hay tramos registrados para ${anio}: se usaron los del período ${parametrosRenta.anio}. Verifique los vigentes.`, ...calculo.tramos];
  }

  return {
    anio,
    regimenSimplificado: !!company.regimenSimplificado,
    tipoContribuyente,
    ventasNetas: redondear2(ventasNetas),
    ivaAnual: redondear2(ivaAnual),
    comprasCxP: redondear2(comprasCxPAnio),
    gastosManuales,
    depreciacion: redondear2(depreciacion),
    bienesCapital,
    totalGastosDeducibles: redondear2(totalGastosDeducibles),
    utilidadNeta: redondear2(utilidadNeta),
    perdidaPeriodo: redondear2(perdidaPeriodo),
    impuestoRenta,
    tramos,
    referenciaTramos: parametrosRenta ? `${parametrosRenta.referenciaLegal || 'Tramos registrados'} (período ${parametrosRenta.anio})` : null,
    cantidadFacturas: facturasAnio.length,
    cantidadNotasCredito: notasCreditoAnio.length,
    cantidadNotasDebito: notasDebitoAnio.length,
    yaCerrado,
    fechaCierre
  };
}
