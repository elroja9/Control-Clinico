import { DOMParser } from "@xmldom/xmldom";
import { CODIGOS_IVA, calcularIvaLinea } from "./xmlProveedorParser";
import {
  nombreCondicionVenta,
  nombreMedioPago,
  nombreTipoDocumento,
  type DetalleComprobante,
  type ExoneracionLinea,
  type ImpuestoLinea,
  type LineaComprobante,
  type OtroCargo,
  type ParteComprobante,
  type ReferenciaComprobante,
  type ResumenComprobante
} from "../src/utils/comprobanteRecibido";

// Lee TODO el contenido de un comprobante electrónico recibido (factura, tiquete, nota de crédito o
// de débito, versiones 4.3 y 4.4) para mostrarlo en pantalla antes de importarlo. A diferencia de
// parsearFacturaProveedorXML (que solo extrae lo necesario para registrar la compra y exige datos
// completos), éste NUNCA falla por un campo opcional ausente: lo ausente queda en null o 0.
// Solo lanza ante un XML mal formado o una raíz no soportada.
//
// Los campos receptorEsLaEmpresa y proveedorExistente quedan en null: los llena el servidor según la
// empresa de la sesión.

const TIPO_POR_RAIZ: Record<string, string> = {
  FacturaElectronica: "01",
  NotaDebitoElectronica: "02",
  NotaCreditoElectronica: "03",
  TiqueteElectronico: "04"
};

const redondear5 = (n: number): number => Math.round(n * 100000) / 100000;

function nombreEtiqueta(el: Element): string {
  return (el as any).localName || el.tagName;
}

/** Hijos DIRECTOS con ese nombre (getElementsByTagName también baja a los nietos). */
function hijos(padre: Element | null, tag: string): Element[] {
  const salida: Element[] = [];
  if (!padre) return salida;
  for (let n = padre.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && nombreEtiqueta(n as Element) === tag) salida.push(n as Element);
  }
  return salida;
}

function hijo(padre: Element | null, tag: string): Element | null {
  return hijos(padre, tag)[0] || null;
}

/** Texto del primer hijo directo, o null si falta o está vacío. Acepta varios nombres (v4.3 / v4.4). */
function texto(padre: Element | null, ...tags: string[]): string | null {
  for (const tag of tags) {
    const v = hijo(padre, tag)?.textContent?.trim();
    if (v) return v;
  }
  return null;
}

/** Número del primer hijo directo, o null si falta o no es numérico. */
function numero(padre: Element | null, ...tags: string[]): number | null {
  const t = texto(padre, ...tags);
  if (t == null) return null;
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

const numeroOCero = (padre: Element | null, ...tags: string[]): number => numero(padre, ...tags) ?? 0;

function parteDe(el: Element | null): ParteComprobante | null {
  if (!el) return null;
  const identificacion = hijo(el, "Identificacion");
  const ubicacion = hijo(el, "Ubicacion");
  const numeroId = (texto(identificacion, "Numero") || "").replace(/[^0-9]/g, "");
  return {
    nombre: texto(el, "Nombre"),
    nombreComercial: texto(el, "NombreComercial"),
    tipoIdentificacion: texto(identificacion, "Tipo"),
    identificacion: numeroId || null,
    correo: texto(el, "CorreoElectronico"),
    telefono: texto(hijo(el, "Telefono"), "NumTelefono"),
    provincia: texto(ubicacion, "Provincia"),
    canton: texto(ubicacion, "Canton"),
    distrito: texto(ubicacion, "Distrito"),
    otrasSenas: texto(ubicacion, "OtrasSenas")
  };
}

function exoneracionDe(el: Element | null): ExoneracionLinea | null {
  if (!el) return null;
  return {
    tipoDocumento: texto(el, "TipoDocumentoEX1", "TipoDocumento"),
    numeroDocumento: texto(el, "NumeroDocumento"),
    institucion: texto(el, "NombreInstitucion"),
    fechaEmision: texto(el, "FechaEmisionEX", "FechaEmision"),
    porcentaje: numero(el, "TarifaExonerada", "PorcentajeExoneracion"),
    monto: numeroOCero(el, "MontoExoneracion", "MontoImpuesto")
  };
}

function impuestoDe(el: Element): ImpuestoLinea {
  const codigo = texto(el, "Codigo");
  return {
    codigo,
    codigoTarifa: texto(el, "CodigoTarifaIVA", "CodigoTarifa"),
    tarifa: numero(el, "Tarifa"),
    monto: numeroOCero(el, "Monto"),
    esIva: !codigo || CODIGOS_IVA.has(codigo),
    exoneracion: exoneracionDe(hijo(el, "Exoneracion"))
  };
}

export function parsearDetalleComprobante(xml: string): DetalleComprobante {
  // xmldom no lanza ante un XML mal formado: lo reporta al errorHandler y devuelve lo que alcanzó a leer.
  let errorDeParseo: string | null = null;
  const doc = new DOMParser({
    errorHandler: {
      warning: (msg: string) => { errorDeParseo = errorDeParseo || msg; },
      error: (msg: string) => { errorDeParseo = errorDeParseo || msg; },
      fatalError: (msg: string) => { errorDeParseo = errorDeParseo || msg; }
    }
  }).parseFromString(String(xml || ""), "application/xml");
  if (errorDeParseo) throw new Error("El archivo seleccionado no es un XML válido.");

  const raiz = doc.documentElement;
  const tipoDocumento = raiz ? TIPO_POR_RAIZ[nombreEtiqueta(raiz)] : undefined;
  if (!raiz || !tipoDocumento) {
    throw new Error("El archivo no es una Factura, Tiquete, Nota de Crédito o Nota de Débito Electrónica (se esperaba <FacturaElectronica>, <TiqueteElectronico>, <NotaCreditoElectronica> o <NotaDebitoElectronica> como elemento raíz).");
  }

  const advertencias: string[] = [];
  const espacioNombres = raiz.namespaceURI || raiz.getAttribute("xmlns") || "";
  const version = /v(\d+\.\d+)/i.exec(espacioNombres)?.[1] ?? null;

  const emisor = parteDe(hijo(raiz, "Emisor"));
  if (!emisor) advertencias.push("El comprobante no trae el nodo <Emisor>.");
  const receptor = parteDe(hijo(raiz, "Receptor"));

  // Moneda y tipo de cambio. Sin un tipo de cambio válido NO se adivina: los montos en colones
  // quedan en 0 y se avisa (importar-xml tampoco convierte sin tipo de cambio).
  const resumenEl = hijo(raiz, "ResumenFactura");
  const monedaEl = hijo(resumenEl, "CodigoTipoMoneda");
  const moneda = (texto(monedaEl, "CodigoMoneda") || "CRC").toUpperCase();
  const enOtraMoneda = moneda !== "CRC";
  const tipoCambioRaw = numero(monedaEl, "TipoCambio");
  let tipoCambio = 1;
  if (enOtraMoneda) {
    if (tipoCambioRaw != null && tipoCambioRaw > 0) {
      tipoCambio = tipoCambioRaw;
    } else {
      tipoCambio = 0;
      advertencias.push(`El comprobante está en ${moneda} pero no trae un tipo de cambio válido: no se pueden calcular los montos en colones.`);
    }
  }
  const aColones = (monto: number): number => enOtraMoneda ? Math.round(monto * tipoCambio * 100) / 100 : monto;

  // Líneas
  const lineas: LineaComprobante[] = [];
  const lineaEls = hijos(hijo(raiz, "DetalleServicio"), "LineaDetalle");
  if (lineaEls.length === 0) advertencias.push("El comprobante no trae líneas de detalle.");
  let sumaIvaColones = 0;
  lineaEls.forEach((lineaEl, index) => {
    const cantidad = numeroOCero(lineaEl, "Cantidad");
    const precioUnitario = numeroOCero(lineaEl, "PrecioUnitario");
    const montoTotal = numero(lineaEl, "MontoTotal") ?? cantidad * precioUnitario;

    // v4.4: uno o más <Descuento>; v4.3: <MontoDescuento> directo en la línea.
    const descuentosEl = hijos(lineaEl, "Descuento");
    const descuento = descuentosEl.reduce((s, d) => s + numeroOCero(d, "MontoDescuento"), 0) + numeroOCero(lineaEl, "MontoDescuento");
    const naturalezaDescuento = texto(descuentosEl[0] || null, "NaturalezaDescuento") || texto(lineaEl, "NaturalezaDescuento");

    const subTotal = numero(lineaEl, "SubTotal") ?? (montoTotal - descuento);
    const impuestos = hijos(lineaEl, "Impuesto").map(impuestoDe);
    // Misma regla de crédito fiscal que la importación (calcularIvaLinea); sirve para el IVA sugerido.
    const { montoIva } = calcularIvaLinea(lineaEl, subTotal);
    sumaIvaColones += aColones(montoIva);

    const impuestoNeto = numero(lineaEl, "ImpuestoNeto")
      ?? impuestos.reduce((s, i) => s + i.monto - (i.exoneracion?.monto || 0), 0);
    const codigosComerciales = hijos(lineaEl, "CodigoComercial")
      .map(c => ({ tipo: texto(c, "Tipo"), codigo: texto(c, "Codigo") || "" }))
      .filter(c => c.codigo);

    lineas.push({
      numeroLinea: numero(lineaEl, "NumeroLinea") ?? index + 1,
      codigoCabys: texto(lineaEl, "CodigoCABYS", "Codigo"),
      codigosComerciales,
      detalle: texto(lineaEl, "Detalle") || "",
      cantidad,
      unidadMedida: texto(lineaEl, "UnidadMedida"),
      precioUnitario,
      montoTotal,
      descuento,
      naturalezaDescuento,
      subTotal,
      baseImponible: numero(lineaEl, "BaseImponible"),
      impuestos,
      impuestoNeto,
      montoTotalLinea: numero(lineaEl, "MontoTotalLinea") ?? subTotal + impuestoNeto
    });
  });

  const otrosCargos: OtroCargo[] = hijos(raiz, "OtrosCargos").map(o => ({
    tipoDocumento: texto(o, "TipoDocumentoOC", "TipoDocumento"),
    detalle: texto(o, "Detalle"),
    porcentaje: numero(o, "PorcentajeOC", "Porcentaje"),
    monto: numeroOCero(o, "MontoCargo")
  }));

  const referencias: ReferenciaComprobante[] = hijos(raiz, "InformacionReferencia").map(r => ({
    tipoDocumento: texto(r, "TipoDocIR", "TipoDoc"),
    numero: texto(r, "Numero"),
    fechaEmision: texto(r, "FechaEmisionIR", "FechaEmision"),
    codigo: texto(r, "Codigo"),
    razon: texto(r, "Razon")
  }));

  // Medios de pago: v4.4 dentro de ResumenFactura (con monto); v4.3 un <MedioPago> con el código en la raíz.
  const mediosPago: DetalleComprobante["mediosPago"] = [];
  for (const m of hijos(resumenEl, "MedioPago")) {
    const codigo = texto(m, "TipoMedioPago");
    if (codigo) mediosPago.push({ codigo, nombre: nombreMedioPago(codigo), monto: numero(m, "TotalMedioPago") });
  }
  if (mediosPago.length === 0) {
    for (const m of hijos(raiz, "MedioPago")) {
      const codigo = (m.textContent || "").trim();
      if (codigo) mediosPago.push({ codigo, nombre: nombreMedioPago(codigo), monto: null });
    }
  }

  // Resumen (en la moneda del comprobante). Sin total declarado se arma con las líneas.
  const sumaImpuestoLineas = lineas.reduce((s, l) => s + l.impuestoNeto, 0);
  const totalOtrosCargos = numero(resumenEl, "TotalOtrosCargos") ?? otrosCargos.reduce((s, o) => s + o.monto, 0);
  const resumen: ResumenComprobante = {
    totalServGravados: numeroOCero(resumenEl, "TotalServGravados"),
    totalServExentos: numeroOCero(resumenEl, "TotalServExentos"),
    totalServExonerado: numeroOCero(resumenEl, "TotalServExonerado"),
    totalServNoSujeto: numeroOCero(resumenEl, "TotalServNoSujeto"),
    totalMercanciasGravadas: numeroOCero(resumenEl, "TotalMercanciasGravadas"),
    totalMercanciasExentas: numeroOCero(resumenEl, "TotalMercanciasExentas"),
    totalMercExonerada: numeroOCero(resumenEl, "TotalMercExonerada"),
    totalMercNoSujeta: numeroOCero(resumenEl, "TotalMercNoSujeta"),
    totalGravado: numeroOCero(resumenEl, "TotalGravado"),
    totalExento: numeroOCero(resumenEl, "TotalExento"),
    totalExonerado: numeroOCero(resumenEl, "TotalExonerado"),
    totalNoSujeto: numeroOCero(resumenEl, "TotalNoSujeto"),
    totalVenta: numeroOCero(resumenEl, "TotalVenta"),
    totalDescuentos: numeroOCero(resumenEl, "TotalDescuentos"),
    totalVentaNeta: numeroOCero(resumenEl, "TotalVentaNeta"),
    totalImpuesto: numero(resumenEl, "TotalImpuesto") ?? sumaImpuestoLineas,
    totalIVADevuelto: numeroOCero(resumenEl, "TotalIVADevuelto"),
    totalOtrosCargos,
    totalComprobante: numero(resumenEl, "TotalComprobante") ?? lineas.reduce((s, l) => s + l.montoTotalLinea, 0) + totalOtrosCargos,
    desgloseImpuesto: hijos(resumenEl, "TotalDesgloseImpuesto").map(d => ({
      codigo: texto(d, "Codigo"),
      codigoTarifa: texto(d, "CodigoTarifaIVA"),
      total: numeroOCero(d, "TotalMontoImpuesto")
    }))
  };

  // Crédito fiscal: solo una factura a nombre de alguien (la empresa, que el servidor verifica) lo da;
  // un tiquete o un comprobante sin receptor no. Mismo criterio que POST /api/cxp/importar-xml.
  const sinReceptor = !receptor?.identificacion;
  const permiteCreditoFiscal = tipoDocumento !== "04" && !sinReceptor;
  if (tipoDocumento === "04") advertencias.push("Es un Tiquete Electrónico: no da derecho a crédito fiscal.");
  else if (sinReceptor) advertencias.push("El comprobante no trae receptor: no da derecho a crédito fiscal.");

  const condicionVenta = texto(raiz, "CondicionVenta");
  const plazoRaw = numero(raiz, "PlazoCredito");
  const claveTexto = (texto(raiz, "Clave") || "").replace(/\D/g, "");

  return {
    tipoDocumento,
    nombreTipo: nombreTipoDocumento(tipoDocumento),
    version,
    clave: claveTexto || null,
    numeroConsecutivo: texto(raiz, "NumeroConsecutivo"),
    fechaEmision: texto(raiz, "FechaEmision"),
    codigoActividadEmisor: texto(raiz, "CodigoActividadEmisor", "CodigoActividad"),
    codigoActividadReceptor: texto(raiz, "CodigoActividadReceptor"),
    emisor: emisor || { nombre: null, nombreComercial: null, tipoIdentificacion: null, identificacion: null, correo: null, telefono: null, provincia: null, canton: null, distrito: null, otrasSenas: null },
    receptor,
    condicionVenta,
    condicionVentaNombre: condicionVenta ? nombreCondicionVenta(condicionVenta) : null,
    plazoCredito: plazoRaw != null ? Math.trunc(plazoRaw) : null,
    mediosPago,
    moneda,
    tipoCambio,
    lineas,
    otrosCargos,
    referencias,
    resumen,
    totalComprobanteColones: aColones(resumen.totalComprobante),
    totalImpuestoColones: aColones(resumen.totalImpuesto),
    ivaAcreditableSugerido: permiteCreditoFiscal ? redondear5(sumaIvaColones) : 0,
    permiteCreditoFiscal,
    advertencias,
    receptorEsLaEmpresa: null,
    proveedorExistente: null
  };
}
