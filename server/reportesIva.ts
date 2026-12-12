// Reportes de IVA por período (compras y ventas): reglas PURAS, sin base de datos, para que el
// servidor y las pruebas compartan exactamente el mismo cálculo. Los datos (XML guardados, facturas y
// líneas) los lee server.ts y los entrega aquí ya cargados.
//
// El IVA de cada línea comprada sale de parsearDetalleComprobante (server/xmlDetalleComprobante.ts):
// ésa es la única regla de qué es IVA y qué no. Todos los montos de las filas quedan en COLONES y las
// notas de crédito en NEGATIVO (cantidad y precio unitario no se suman, así que conservan su signo).

import {
  nombreCondicionImpuesto,
  nombreCondicionVenta,
  nombreMedioPago,
  nombreTipoDocumento,
  nombreTipoIdentificacion,
  type DetalleComprobante
} from "../src/utils/comprobanteRecibido";
import type {
  FilaCompraIva,
  FilaVentaIva,
  FiltrosReporteIvaCompras,
  FiltrosReporteIvaVentas,
  GastoSinXml,
  ReporteIvaCompras,
  ReporteIvaVentas,
  ResumenTarifaIva,
  TotalesReporteIva
} from "../src/utils/reportesIva";
import { fechaHoraCR } from "../src/utils/fechaCR";
import { mapearCodigoTarifaIva } from "./haciendaFactura";
import type { CeldaXlsx, ColumnaXlsx, HojaXlsx } from "./xlsx";

const redondear2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// --- Validación de filtros ---

export const TIPOS_DOCUMENTO_REPORTE_IVA = ["01", "02", "03", "04"] as const;
export const ESTADOS_COMPROBANTE_REPORTE_IVA = ["PENDIENTE", "IMPORTADA", "DESCARTADA"] as const;
export const ALCANCES_REPORTE_IVA = ["declarables", "todos"] as const;
/** Largo máximo de los filtros de texto (proveedor, cliente, actividad). */
export const MAX_CARACTERES_FILTRO_TEXTO = 100;

export type ResultadoFiltros<T> = { ok: true; filtros: T } | { ok: false; error: string };

class ErrorFiltro extends Error {}

/** Valor de un parámetro de la consulta: undefined si falta o está vacío; error si no es un texto simple. */
function textoDe(entrada: Record<string, unknown>, nombre: string): string | undefined {
  const valor = entrada[nombre];
  if (valor == null) return undefined;
  if (typeof valor !== "string") throw new ErrorFiltro(`El parámetro «${nombre}» no es válido.`);
  const limpio = valor.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return limpio || undefined;
}

function textoLibre(entrada: Record<string, unknown>, nombre: string): string | undefined {
  const t = textoDe(entrada, nombre);
  if (t !== undefined && t.length > MAX_CARACTERES_FILTRO_TEXTO) {
    throw new ErrorFiltro(`El filtro «${nombre}» es demasiado largo (máximo ${MAX_CARACTERES_FILTRO_TEXTO} caracteres).`);
  }
  return t;
}

function fechaReal(texto: string | undefined, nombre: string): string {
  if (!texto || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) throw new ErrorFiltro(`La fecha «${nombre}» es obligatoria y debe tener el formato AAAA-MM-DD.`);
  const [a, m, d] = texto.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new ErrorFiltro(`La fecha «${nombre}» no es una fecha real.`);
  }
  return texto;
}

/** Días que abarca el rango, ambas fechas inclusive. */
export function diasDelRango(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) + 1;
}

function opcionDe<T extends string>(texto: string | undefined, permitidos: readonly T[], nombre: string): T | undefined {
  if (texto === undefined) return undefined;
  if (!(permitidos as readonly string[]).includes(texto)) throw new ErrorFiltro(`El filtro «${nombre}» debe ser uno de: ${permitidos.join(", ")}.`);
  return texto as T;
}

function filtrosComunes(entrada: Record<string, unknown>, maxDias: number) {
  const desde = fechaReal(textoDe(entrada, "desde"), "desde");
  const hasta = fechaReal(textoDe(entrada, "hasta"), "hasta");
  if (desde > hasta) throw new ErrorFiltro("La fecha «desde» no puede ser posterior a la fecha «hasta».");
  if (diasDelRango(desde, hasta) > maxDias) throw new ErrorFiltro(`El rango no puede superar ${maxDias} días. Acórtelo o genere el reporte por partes.`);
  const tarifaTexto = textoDe(entrada, "tarifa");
  if (tarifaTexto !== undefined && !/^\d{2}$/.test(tarifaTexto)) throw new ErrorFiltro("La tarifa debe ser un código de dos dígitos del catálogo de Hacienda.");
  return {
    desde,
    hasta,
    tarifa: tarifaTexto,
    tipoDocumento: opcionDe(textoDe(entrada, "tipoDocumento"), TIPOS_DOCUMENTO_REPORTE_IVA, "tipoDocumento")
  };
}

/** Quita los filtros sin valor para que el objeto devuelto (y el JSON) solo lleve los aplicados. */
function sinVacios<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/** Filtros del reporte de compras ya validados y normalizados, o el mensaje de error para el usuario. */
export function validarFiltrosCompras(entrada: Record<string, unknown>, maxDias: number): ResultadoFiltros<FiltrosReporteIvaCompras> {
  try {
    const comunes = filtrosComunes(entrada, maxDias);
    return {
      ok: true,
      filtros: sinVacios({
        ...comunes,
        proveedor: textoLibre(entrada, "proveedor"),
        estado: opcionDe(textoDe(entrada, "estado"), ESTADOS_COMPROBANTE_REPORTE_IVA, "estado"),
        actividad: textoLibre(entrada, "actividad")
      })
    };
  } catch (err) {
    if (err instanceof ErrorFiltro) return { ok: false, error: err.message };
    throw err;
  }
}

/** Filtros del reporte de ventas ya validados y normalizados ('declarables' por omisión). */
export function validarFiltrosVentas(entrada: Record<string, unknown>, maxDias: number): ResultadoFiltros<FiltrosReporteIvaVentas> {
  try {
    const comunes = filtrosComunes(entrada, maxDias);
    return {
      ok: true,
      filtros: sinVacios({
        ...comunes,
        cliente: textoLibre(entrada, "cliente"),
        alcance: opcionDe(textoDe(entrada, "alcance"), ALCANCES_REPORTE_IVA, "alcance") ?? "declarables"
      })
    };
  } catch (err) {
    if (err instanceof ErrorFiltro) return { ok: false, error: err.message };
    throw err;
  }
}

// --- Búsqueda de texto ---

/** Minúsculas y sin tildes, para comparar nombres sin distinguir acentos ni mayúsculas. */
export function normalizarTexto(texto: string | null | undefined): string {
  return String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** "3-101-123456" → "3101123456"; null si el texto no es solo dígitos (con guiones o espacios). */
export function soloDigitosDeBusqueda(texto: string): string | null {
  const sinSeparadores = texto.replace(/[\s-]/g, "");
  return /^\d+$/.test(sinSeparadores) ? sinSeparadores : null;
}

/** ¿Coincide la persona con la búsqueda? Dígitos: contra la identificación; si no, parte del nombre. */
function coincidePersona(busqueda: string, identificacion: string | null, nombre: string | null): boolean {
  const digitos = soloDigitosDeBusqueda(busqueda);
  if (digitos) return String(identificacion ?? "").replace(/\D/g, "").includes(digitos);
  return normalizarTexto(nombre).includes(normalizarTexto(busqueda));
}

// --- Compras (XML recibido) ---

export interface MetaComprobanteCompra {
  idComprobante: number;
  origen: "CORREO" | "MANUAL";
  estado: string;
  idCuentaPagar: number | null;
  condicionImpuesto: string | null;
}

const vacioANull = (t: string | null | undefined): string | null => (t && t.trim() ? t.trim() : null);

/** Una fila por línea del comprobante, en colones; la nota de crédito va en negativo. */
export function filasCompraDesdeDetalle(detalle: DetalleComprobante, meta: MetaComprobanteCompra): FilaCompraIva[] {
  const signo = detalle.tipoDocumento === "03" ? -1 : 1;
  // Un comprobante en otra moneda sin tipo de cambio válido trae tipoCambio 0: sus colones quedan en 0.
  const factor = detalle.moneda === "CRC" ? 1 : detalle.tipoCambio;
  const colones = (monto: number): number => redondear2((Number(monto) || 0) * factor) * signo || 0;
  const mediosPago = detalle.mediosPago.map(m => m.nombre).join(", ");

  return detalle.lineas.map(linea => {
    const ivas = linea.impuestos.filter(i => i.esIva);
    const otros = linea.impuestos.filter(i => !i.esIva);
    const exonerado = (i: { exoneracion: { monto: number } | null }) => i.exoneracion?.monto || 0;
    const principal = ivas.find(i => i.codigoTarifa || i.tarifa != null) ?? ivas[0];
    const codigoTarifaIva = principal
      ? vacioANull(principal.codigoTarifa) ?? (principal.tarifa != null ? mapearCodigoTarifaIva(principal.tarifa) : null)
      : null;
    const exoneraciones = ivas
      .filter(i => i.exoneracion)
      .map(i => {
        const e = i.exoneracion!;
        const documento = [e.tipoDocumento, e.numeroDocumento].filter(Boolean).join(" ");
        return [documento, e.institucion ? `(${e.institucion})` : ""].filter(Boolean).join(" ") || "Exoneración";
      });

    return {
      idComprobante: meta.idComprobante,
      origen: meta.origen,
      estado: meta.estado,
      idCuentaPagar: meta.idCuentaPagar,
      condicionImpuesto: meta.condicionImpuesto,
      tipoDocumento: detalle.tipoDocumento,
      nombreTipo: detalle.nombreTipo,
      clave: detalle.clave,
      consecutivo: detalle.numeroConsecutivo,
      fechaEmision: detalle.fechaEmision,
      proveedorNombre: detalle.emisor.nombre,
      proveedorNombreComercial: detalle.emisor.nombreComercial,
      proveedorTipoIdentificacion: detalle.emisor.tipoIdentificacion,
      proveedorIdentificacion: detalle.emisor.identificacion,
      actividadEmisor: detalle.codigoActividadEmisor,
      receptorIdentificacion: detalle.receptor?.identificacion ?? null,
      condicionVenta: detalle.condicionVenta,
      condicionVentaNombre: detalle.condicionVentaNombre,
      plazoCredito: detalle.plazoCredito,
      mediosPago,
      moneda: detalle.moneda,
      tipoCambio: detalle.tipoCambio,
      numeroLinea: linea.numeroLinea,
      codigoCabys: linea.codigoCabys,
      codigoComercial: linea.codigosComerciales[0]?.codigo ?? null,
      detalle: linea.detalle,
      cantidad: linea.cantidad,
      unidadMedida: linea.unidadMedida,
      precioUnitario: redondear2((Number(linea.precioUnitario) || 0) * factor),
      descuento: colones(linea.descuento),
      base: colones(linea.subTotal),
      codigoTarifaIva,
      porcentajeIva: principal?.tarifa ?? 0,
      // Misma regla que calcularIvaLinea (la de la importación): si todos los impuestos de la línea son
      // IVA vale <ImpuestoNeto> (puede ser 0 si el emisor asume el impuesto); si no, la suma por impuesto.
      montoIva: colones(otros.length === 0 ? linea.impuestoNeto : ivas.reduce((s, i) => s + i.monto - exonerado(i), 0)),
      montoExonerado: colones(ivas.reduce((s, i) => s + exonerado(i), 0)),
      exoneracion: exoneraciones.length > 0 ? exoneraciones.join("; ") : null,
      otrosImpuestos: colones(otros.reduce((s, i) => s + i.monto - exonerado(i), 0)),
      totalLinea: colones(linea.montoTotalLinea)
    };
  });
}

/** Aplica los filtros que no se resuelven en SQL (tarifa, actividad) y repite los demás por seguridad. */
export function filtrarFilasCompra(filas: FilaCompraIva[], filtros: FiltrosReporteIvaCompras): FilaCompraIva[] {
  const actividad = filtros.actividad ? normalizarTexto(filtros.actividad) : null;
  return filas.filter(f => {
    if (filtros.tarifa && f.codigoTarifaIva !== filtros.tarifa) return false;
    if (filtros.tipoDocumento && f.tipoDocumento !== filtros.tipoDocumento) return false;
    if (filtros.estado && f.estado !== filtros.estado) return false;
    if (actividad && !normalizarTexto(f.actividadEmisor).startsWith(actividad)) return false;
    if (filtros.proveedor && !coincidePersona(filtros.proveedor, f.proveedorIdentificacion, f.proveedorNombre)) return false;
    return true;
  });
}

// --- Ventas (comprobantes emitidos) ---

export interface LineaVentaDato {
  numeroLinea: number;
  codigoCabys: string | null;
  detalle: string;
  unidadMedida: string | null;
  cantidad: number | string;
  precioUnitario: number | string;
  porcentajeIva: number | string;
  codigoTarifaIva: string | null;
  montoDescuento: number | string;
  subTotal: number | string;
  montoIva: number | string;
  montoTotalLinea: number | string;
}

export interface FacturaVentaDato {
  idFactura: number;
  tipoDocumento: string;
  clave: string | null;
  consecutivo: string | null;
  fechaEmision: string;
  estado: string;
  clienteNombre: string | null;
  clienteTipoIdentificacion: string | null;
  clienteIdentificacion: string | null;
  condicionVenta: string | null;
  medioPago: string | null;
  referencia: string | null;
  lineas: LineaVentaDato[];
}

/** Una fila por línea de cada comprobante emitido; la nota de crédito va en negativo. */
export function filasVentaDesde(facturas: FacturaVentaDato[]): FilaVentaIva[] {
  const filas: FilaVentaIva[] = [];
  for (const f of facturas) {
    const signo = f.tipoDocumento === "03" ? -1 : 1;
    const monto = (v: number | string): number => redondear2(Number(v) || 0) * signo || 0;
    f.lineas.forEach((l, i) => {
      const porcentaje = Number(l.porcentajeIva) || 0;
      filas.push({
        idFactura: f.idFactura,
        tipoDocumento: f.tipoDocumento,
        nombreTipo: nombreTipoDocumento(f.tipoDocumento),
        clave: f.clave,
        consecutivo: f.consecutivo,
        fechaEmision: f.fechaEmision,
        estado: f.estado,
        clienteNombre: vacioANull(f.clienteNombre),
        clienteTipoIdentificacion: vacioANull(f.clienteTipoIdentificacion),
        clienteIdentificacion: vacioANull(f.clienteIdentificacion),
        condicionVenta: vacioANull(f.condicionVenta),
        medioPago: vacioANull(f.medioPago),
        referencia: f.referencia,
        numeroLinea: l.numeroLinea ?? i + 1,
        codigoCabys: l.codigoCabys,
        detalle: l.detalle,
        cantidad: Number(l.cantidad) || 0,
        unidadMedida: l.unidadMedida,
        precioUnitario: redondear2(Number(l.precioUnitario) || 0),
        descuento: monto(l.montoDescuento),
        base: monto(l.subTotal),
        // Igual que el D-104: las líneas viejas sin código lo derivan de su porcentaje.
        codigoTarifaIva: String(l.codigoTarifaIva ?? "").trim() || mapearCodigoTarifaIva(porcentaje),
        porcentajeIva: porcentaje,
        montoIva: monto(l.montoIva),
        totalLinea: monto(l.montoTotalLinea)
      });
    });
  }
  return filas;
}

export function filtrarFilasVenta(filas: FilaVentaIva[], filtros: FiltrosReporteIvaVentas): FilaVentaIva[] {
  return filas.filter(f => {
    if (filtros.tarifa && f.codigoTarifaIva !== filtros.tarifa) return false;
    if (filtros.tipoDocumento && f.tipoDocumento !== filtros.tipoDocumento) return false;
    if (filtros.cliente && !coincidePersona(filtros.cliente, f.clienteIdentificacion, f.clienteNombre)) return false;
    return true;
  });
}

// --- Resumen y totales (comunes) ---

interface FilaSumable {
  codigoTarifaIva: string | null;
  porcentajeIva: number;
  base: number;
  montoIva: number;
  totalLinea: number;
}

/**
 * Una fila por código de tarifa presente. El orden es el de `descripciones` (el catálogo CODIGO_TARIFA_IVA
 * por su orden); un código que el catálogo no conoce va después, y las líneas sin tarifa al final.
 */
export function resumenPorTarifa(filas: FilaSumable[], descripciones: Map<string, string>): ResumenTarifaIva[] {
  const grupos = new Map<string, ResumenTarifaIva>();
  for (const f of filas) {
    const clave = f.codigoTarifaIva ?? "";
    let g = grupos.get(clave);
    if (!g) {
      g = {
        codigoTarifaIva: f.codigoTarifaIva,
        descripcion: f.codigoTarifaIva ? descripciones.get(f.codigoTarifaIva) ?? `Código de tarifa ${f.codigoTarifaIva}` : "Sin tarifa de IVA",
        porcentajeIva: f.porcentajeIva,
        lineas: 0, base: 0, iva: 0, total: 0
      };
      grupos.set(clave, g);
    }
    g.lineas += 1;
    g.base += f.base;
    g.iva += f.montoIva;
    g.total += f.totalLinea;
  }
  const orden = [...descripciones.keys()];
  const posicion = (codigo: string | null): number => {
    if (codigo === null) return Number.MAX_SAFE_INTEGER;
    const i = orden.indexOf(codigo);
    return i >= 0 ? i : Number.MAX_SAFE_INTEGER - 1;
  };
  return [...grupos.values()]
    .sort((a, b) => posicion(a.codigoTarifaIva) - posicion(b.codigoTarifaIva) || String(a.codigoTarifaIva).localeCompare(String(b.codigoTarifaIva)))
    .map(g => ({ ...g, base: redondear2(g.base), iva: redondear2(g.iva), total: redondear2(g.total) }));
}

/**
 * Aviso cuando los totales incluyen comprobantes descartados (no se registraron como compra) porque no
 * se filtró por estado; null si no aplica. Las filas se conservan: solo se advierte al contador.
 */
export function avisoComprobantesDescartados(filas: FilaCompraIva[], filtros: { estado?: string }): string | null {
  if (filtros.estado) return null;
  const descartados = filas.filter(f => f.estado === "DESCARTADA");
  if (descartados.length === 0) return null;
  const cantidad = new Set(descartados.map(f => f.idComprobante)).size;
  const iva = redondear2(descartados.reduce((s, f) => s + f.montoIva, 0));
  const monto = iva.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `El total incluye ${cantidad} ${cantidad === 1 ? "comprobante descartado" : "comprobantes descartados"} (IVA ₡${monto}). Filtre por estado para excluirlos.`;
}

/** Totales del reporte; `idDocumento` identifica el comprobante de cada línea para contarlo una sola vez. */
export function totalesReporte<F extends FilaSumable>(filas: F[], idDocumento: (fila: F) => number): TotalesReporteIva {
  const documentos = new Set<number>();
  let base = 0, iva = 0, total = 0;
  for (const f of filas) {
    documentos.add(idDocumento(f));
    base += f.base;
    iva += f.montoIva;
    total += f.totalLinea;
  }
  return { documentos: documentos.size, lineas: filas.length, base: redondear2(base), iva: redondear2(iva), total: redondear2(total) };
}

// --- Excel ---

interface DefColumna<F> extends ColumnaXlsx {
  valor: (fila: F) => CeldaXlsx;
}

function hojaDesdeDefs<F>(nombre: string, defs: DefColumna<F>[], filas: F[]): HojaXlsx {
  return {
    nombre,
    columnas: defs.map(({ titulo, tipo, ancho }) => ({ titulo, tipo, ancho })),
    filas: filas.map(f => defs.map(d => d.valor(f)))
  };
}

/** "08 - 13 %" a partir del catálogo; solo el código si no hay descripción. */
function codigoYNombre(codigo: string | null | undefined, nombre: string | null | undefined): string | null {
  if (!codigo) return null;
  return nombre ? `${codigo} - ${nombre}` : codigo;
}

function hojaResumen(resumen: ResumenTarifaIva[], totales: TotalesReporteIva): HojaXlsx {
  const filas: CeldaXlsx[][] = resumen.map(r => [r.codigoTarifaIva, r.descripcion, r.porcentajeIva, r.lineas, r.base, r.iva, r.total]);
  filas.push(["", "TOTAL", null, totales.lineas, totales.base, totales.iva, totales.total]);
  return {
    nombre: "Resumen por tasa",
    columnas: [
      { titulo: "Código de tarifa", tipo: "texto", ancho: 16 },
      { titulo: "Descripción", tipo: "texto", ancho: 36 },
      { titulo: "Tarifa (%)", tipo: "porcentaje", ancho: 12 },
      { titulo: "Líneas", tipo: "numero", ancho: 10 },
      { titulo: "Base", tipo: "moneda", ancho: 18 },
      { titulo: "IVA", tipo: "moneda", ancho: 18 },
      { titulo: "Total", tipo: "moneda", ancho: 18 }
    ],
    filas
  };
}

/** Hoja con los filtros aplicados, los totales, los avisos y cuándo se generó (hora de Costa Rica). */
function hojaFiltros(
  periodo: { desde: string; hasta: string },
  aplicados: Array<[string, string | undefined]>,
  totales: TotalesReporteIva,
  avisos: string[],
  ahora: Date
): HojaXlsx {
  const filas: CeldaXlsx[][] = [
    ["Desde", periodo.desde],
    ["Hasta", periodo.hasta],
    ...aplicados.map(([nombre, valor]): CeldaXlsx[] => [nombre, valor ?? "Todos"]),
    ["Comprobantes", String(totales.documentos)],
    ["Líneas", String(totales.lineas)],
    ["Generado", `${fechaHoraCR(ahora).slice(0, 19).replace("T", " ")} (hora de Costa Rica)`],
    ...avisos.map((a): CeldaXlsx[] => ["Aviso", a])
  ];
  return {
    nombre: "Filtros",
    columnas: [{ titulo: "Filtro", tipo: "texto", ancho: 22 }, { titulo: "Valor", tipo: "texto", ancho: 80 }],
    filas
  };
}

function mapaDescripciones(resumen: ResumenTarifaIva[]): Map<string, string> {
  return new Map(resumen.filter(r => r.codigoTarifaIva).map(r => [r.codigoTarifaIva as string, r.descripcion]));
}

export function hojasExcelCompras(reporte: ReporteIvaCompras, ahora: Date = new Date()): HojaXlsx[] {
  const tarifas = mapaDescripciones(reporte.resumenPorTarifa);
  const defs: DefColumna<FilaCompraIva>[] = [
    { titulo: "Fecha de emisión", tipo: "fecha", ancho: 16, valor: f => f.fechaEmision },
    { titulo: "Tipo de documento", tipo: "texto", ancho: 24, valor: f => codigoYNombre(f.tipoDocumento, f.nombreTipo) },
    { titulo: "Consecutivo", tipo: "texto", ancho: 24, valor: f => f.consecutivo },
    { titulo: "Clave", tipo: "texto", ancho: 52, valor: f => f.clave },
    { titulo: "Proveedor", tipo: "texto", ancho: 34, valor: f => f.proveedorNombre },
    { titulo: "Nombre comercial", tipo: "texto", ancho: 28, valor: f => f.proveedorNombreComercial },
    { titulo: "Tipo de identificación", tipo: "texto", ancho: 20, valor: f => codigoYNombre(f.proveedorTipoIdentificacion, nombreTipoIdentificacion(f.proveedorTipoIdentificacion)) },
    { titulo: "Identificación del proveedor", tipo: "texto", ancho: 20, valor: f => f.proveedorIdentificacion },
    { titulo: "Actividad económica del emisor", tipo: "texto", ancho: 20, valor: f => f.actividadEmisor },
    { titulo: "Identificación del receptor", tipo: "texto", ancho: 20, valor: f => f.receptorIdentificacion },
    { titulo: "Origen", tipo: "texto", ancho: 10, valor: f => f.origen },
    { titulo: "Estado", tipo: "texto", ancho: 14, valor: f => f.estado },
    { titulo: "Cuenta por pagar", tipo: "numero", ancho: 16, valor: f => f.idCuentaPagar },
    { titulo: "Condición de impuesto", tipo: "texto", ancho: 30, valor: f => codigoYNombre(f.condicionImpuesto, f.condicionImpuesto ? nombreCondicionImpuesto(f.condicionImpuesto) : null) },
    { titulo: "Condición de venta", tipo: "texto", ancho: 24, valor: f => codigoYNombre(f.condicionVenta, f.condicionVentaNombre ?? nombreCondicionVenta(f.condicionVenta)) },
    { titulo: "Plazo de crédito (días)", tipo: "numero", ancho: 14, valor: f => f.plazoCredito },
    { titulo: "Medios de pago", tipo: "texto", ancho: 24, valor: f => f.mediosPago },
    { titulo: "Moneda", tipo: "texto", ancho: 9, valor: f => f.moneda },
    { titulo: "Tipo de cambio", tipo: "numero", ancho: 14, valor: f => f.tipoCambio },
    { titulo: "Línea", tipo: "numero", ancho: 8, valor: f => f.numeroLinea },
    { titulo: "CABYS", tipo: "texto", ancho: 16, valor: f => f.codigoCabys },
    { titulo: "Código comercial", tipo: "texto", ancho: 16, valor: f => f.codigoComercial },
    { titulo: "Detalle", tipo: "texto", ancho: 44, valor: f => f.detalle },
    { titulo: "Cantidad", tipo: "numero", ancho: 10, valor: f => f.cantidad },
    { titulo: "Unidad de medida", tipo: "texto", ancho: 12, valor: f => f.unidadMedida },
    { titulo: "Precio unitario (₡)", tipo: "moneda", ancho: 16, valor: f => f.precioUnitario },
    { titulo: "Descuento (₡)", tipo: "moneda", ancho: 16, valor: f => f.descuento },
    { titulo: "Base (₡)", tipo: "moneda", ancho: 16, valor: f => f.base },
    { titulo: "Tarifa de IVA", tipo: "texto", ancho: 28, valor: f => codigoYNombre(f.codigoTarifaIva, f.codigoTarifaIva ? tarifas.get(f.codigoTarifaIva) : null) },
    { titulo: "Tarifa (%)", tipo: "porcentaje", ancho: 11, valor: f => f.porcentajeIva },
    { titulo: "IVA (₡)", tipo: "moneda", ancho: 16, valor: f => f.montoIva },
    { titulo: "IVA exonerado (₡)", tipo: "moneda", ancho: 16, valor: f => f.montoExonerado },
    { titulo: "Exoneración", tipo: "texto", ancho: 36, valor: f => f.exoneracion },
    { titulo: "Otros impuestos (₡)", tipo: "moneda", ancho: 16, valor: f => f.otrosImpuestos },
    { titulo: "Total de la línea (₡)", tipo: "moneda", ancho: 18, valor: f => f.totalLinea }
  ];

  const sinXml: DefColumna<GastoSinXml>[] = [
    { titulo: "Fecha de registro", tipo: "fecha", ancho: 16, valor: g => g.fecha },
    { titulo: "Cuenta por pagar", tipo: "numero", ancho: 16, valor: g => g.idCuentaPagar },
    { titulo: "Proveedor", tipo: "texto", ancho: 34, valor: g => g.proveedorNombre },
    { titulo: "Identificación del proveedor", tipo: "texto", ancho: 20, valor: g => g.proveedorIdentificacion },
    { titulo: "Número de factura", tipo: "texto", ancho: 24, valor: g => g.numeroFactura },
    { titulo: "Clave", tipo: "texto", ancho: 52, valor: g => g.claveComprobante },
    { titulo: "Tipo", tipo: "texto", ancho: 12, valor: g => (g.esServicio ? "Servicio" : "Mercadería") },
    { titulo: "Condición de impuesto", tipo: "texto", ancho: 30, valor: g => codigoYNombre(g.condicionImpuesto, g.condicionImpuesto ? nombreCondicionImpuesto(g.condicionImpuesto) : null) },
    { titulo: "Monto total (₡)", tipo: "moneda", ancho: 18, valor: g => g.montoTotal },
    { titulo: "IVA acreditable (₡)", tipo: "moneda", ancho: 18, valor: g => g.ivaAcreditable }
  ];

  const f = reporte.filtros;
  return [
    hojaDesdeDefs("Detalle", defs, reporte.filas),
    hojaResumen(reporte.resumenPorTarifa, reporte.totales),
    hojaDesdeDefs("Gastos sin XML", sinXml, reporte.gastosSinXml),
    hojaFiltros({ desde: f.desde, hasta: f.hasta }, [
      ["Tarifa de IVA", f.tarifa ? codigoYNombre(f.tarifa, tarifas.get(f.tarifa)) ?? f.tarifa : undefined],
      ["Tipo de documento", f.tipoDocumento ? codigoYNombre(f.tipoDocumento, nombreTipoDocumento(f.tipoDocumento)) ?? f.tipoDocumento : undefined],
      ["Proveedor", f.proveedor],
      ["Estado", f.estado],
      ["Actividad económica", f.actividad]
    ], reporte.totales, reporte.avisos, ahora)
  ];
}

export function hojasExcelVentas(reporte: ReporteIvaVentas, ahora: Date = new Date()): HojaXlsx[] {
  const tarifas = mapaDescripciones(reporte.resumenPorTarifa);
  const defs: DefColumna<FilaVentaIva>[] = [
    { titulo: "Fecha de emisión", tipo: "fecha", ancho: 16, valor: f => f.fechaEmision },
    { titulo: "Tipo de documento", tipo: "texto", ancho: 24, valor: f => codigoYNombre(f.tipoDocumento, f.nombreTipo) },
    { titulo: "Consecutivo", tipo: "texto", ancho: 24, valor: f => f.consecutivo },
    { titulo: "Clave", tipo: "texto", ancho: 52, valor: f => f.clave },
    { titulo: "Estado", tipo: "texto", ancho: 14, valor: f => f.estado },
    { titulo: "Cliente", tipo: "texto", ancho: 34, valor: f => f.clienteNombre },
    { titulo: "Tipo de identificación", tipo: "texto", ancho: 20, valor: f => codigoYNombre(f.clienteTipoIdentificacion, nombreTipoIdentificacion(f.clienteTipoIdentificacion)) },
    { titulo: "Identificación del cliente", tipo: "texto", ancho: 20, valor: f => f.clienteIdentificacion },
    { titulo: "Condición de venta", tipo: "texto", ancho: 24, valor: f => codigoYNombre(f.condicionVenta, nombreCondicionVenta(f.condicionVenta)) },
    { titulo: "Medio de pago", tipo: "texto", ancho: 24, valor: f => codigoYNombre(f.medioPago, nombreMedioPago(f.medioPago)) },
    { titulo: "Documento que corrige", tipo: "texto", ancho: 52, valor: f => f.referencia },
    { titulo: "Línea", tipo: "numero", ancho: 8, valor: f => f.numeroLinea },
    { titulo: "CABYS", tipo: "texto", ancho: 16, valor: f => f.codigoCabys },
    { titulo: "Detalle", tipo: "texto", ancho: 44, valor: f => f.detalle },
    { titulo: "Cantidad", tipo: "numero", ancho: 10, valor: f => f.cantidad },
    { titulo: "Unidad de medida", tipo: "texto", ancho: 12, valor: f => f.unidadMedida },
    { titulo: "Precio unitario (₡)", tipo: "moneda", ancho: 16, valor: f => f.precioUnitario },
    { titulo: "Descuento (₡)", tipo: "moneda", ancho: 16, valor: f => f.descuento },
    { titulo: "Base (₡)", tipo: "moneda", ancho: 16, valor: f => f.base },
    { titulo: "Tarifa de IVA", tipo: "texto", ancho: 28, valor: f => codigoYNombre(f.codigoTarifaIva, f.codigoTarifaIva ? tarifas.get(f.codigoTarifaIva) : null) },
    { titulo: "Tarifa (%)", tipo: "porcentaje", ancho: 11, valor: f => f.porcentajeIva },
    { titulo: "IVA (₡)", tipo: "moneda", ancho: 16, valor: f => f.montoIva },
    { titulo: "Total de la línea (₡)", tipo: "moneda", ancho: 18, valor: f => f.totalLinea }
  ];

  const f = reporte.filtros;
  return [
    hojaDesdeDefs("Detalle", defs, reporte.filas),
    hojaResumen(reporte.resumenPorTarifa, reporte.totales),
    hojaFiltros({ desde: f.desde, hasta: f.hasta }, [
      ["Tarifa de IVA", f.tarifa ? codigoYNombre(f.tarifa, tarifas.get(f.tarifa)) ?? f.tarifa : undefined],
      ["Tipo de documento", f.tipoDocumento ? codigoYNombre(f.tipoDocumento, nombreTipoDocumento(f.tipoDocumento)) ?? f.tipoDocumento : undefined],
      ["Cliente", f.cliente],
      ["Alcance", f.alcance === "todos" ? "Todos los comprobantes (incluye rechazados y pendientes)" : "Declarables (los que entran al D-104)"]
    ], reporte.totales, reporte.avisos, ahora)
  ];
}
