import { describe, it, expect } from "vitest";
import { parsearDetalleComprobante } from "./xmlDetalleComprobante";
import { parsearFacturaProveedorXML } from "./xmlProveedorParser";
import {
  avisoComprobantesDescartados, filasCompraDesdeDetalle, filtrarFilasCompra, filasVentaDesde, filtrarFilasVenta, resumenPorTarifa, totalesReporte,
  validarFiltrosCompras, validarFiltrosVentas, hojasExcelCompras, hojasExcelVentas, normalizarTexto, diasDelRango,
  type FacturaVentaDato
} from "./reportesIva";
import type { FilaCompraIva, ReporteIvaCompras, ReporteIvaVentas } from "../src/utils/reportesIva";

const META = { idComprobante: 7, origen: "CORREO" as const, estado: "IMPORTADA", idCuentaPagar: 3, condicionImpuesto: "01" };

function xml(raiz: string, opciones: { moneda?: string; tipoCambio?: number; lineas?: string } = {}): string {
  const moneda = opciones.moneda
    ? `<CodigoTipoMoneda><CodigoMoneda>${opciones.moneda}</CodigoMoneda><TipoCambio>${opciones.tipoCambio ?? 1}</TipoCambio></CodigoTipoMoneda>`
    : "";
  const lineas = opciones.lineas ?? `
    <LineaDetalle><NumeroLinea>1</NumeroLinea><CodigoCABYS>8511100000000</CodigoCABYS><Cantidad>2</Cantidad>
      <Detalle>Consulta</Detalle><PrecioUnitario>1000</PrecioUnitario><MontoTotal>2000</MontoTotal><SubTotal>2000</SubTotal>
      <Impuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>260</Monto></Impuesto>
      <ImpuestoNeto>260</ImpuestoNeto><MontoTotalLinea>2260</MontoTotalLinea></LineaDetalle>
    <LineaDetalle><NumeroLinea>2</NumeroLinea><Cantidad>1</Cantidad><Detalle>Licor</Detalle><PrecioUnitario>500</PrecioUnitario>
      <MontoTotal>500</MontoTotal><SubTotal>500</SubTotal>
      <Impuesto><Codigo>02</Codigo><Tarifa>10</Tarifa><Monto>50</Monto></Impuesto>
      <ImpuestoNeto>50</ImpuestoNeto><MontoTotalLinea>550</MontoTotalLinea></LineaDetalle>`;
  return `<?xml version="1.0"?><${raiz} xmlns="https://cdn.comprobanteselectronicos.go.cr/xml-schemas/v4.4/facturaElectronica">
    <Clave>50612122600310112345600100001010000000001100000001</Clave><NumeroConsecutivo>00100001010000000001</NumeroConsecutivo>
    <FechaEmision>2026-12-04T13:46:47-06:00</FechaEmision>
    <Emisor><Nombre>Droguería Ñandú</Nombre><Identificacion><Tipo>02</Tipo><Numero>3101123456</Numero></Identificacion></Emisor>
    <Receptor><Nombre>Clínica</Nombre><Identificacion><Tipo>02</Tipo><Numero>3101999999</Numero></Identificacion></Receptor>
    <DetalleServicio>${lineas}</DetalleServicio>
    <ResumenFactura>${moneda}<TotalComprobante>2810</TotalComprobante></ResumenFactura></${raiz}>`;
}

describe("validar filtros", () => {
  const base = { desde: "2026-12-01", hasta: "2026-12-31" };
  it("acepta un rango válido y normaliza los textos", () => {
    const r = validarFiltrosCompras({ ...base, proveedor: "  Ñandú   S.A. ", estado: "IMPORTADA", tarifa: "08", tipoDocumento: "01" }, 366);
    expect(r).toEqual({ ok: true, filtros: { ...base, proveedor: "Ñandú S.A.", estado: "IMPORTADA", tarifa: "08", tipoDocumento: "01" } });
  });
  it("rechaza fechas faltantes, irreales o invertidas", () => {
    expect(validarFiltrosCompras({ hasta: base.hasta }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ desde: "2026-02-30", hasta: "2026-03-01" }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ desde: "2026-12-31", hasta: "2026-12-01" }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ desde: "01/12/2026", hasta: "2026-12-31" }, 366).ok).toBe(false);
  });
  it("limita el rango al máximo configurado (ambas fechas inclusive)", () => {
    expect(diasDelRango("2026-01-01", "2026-12-31")).toBe(365);
    expect(validarFiltrosCompras({ desde: "2026-01-01", hasta: "2026-12-31" }, 365).ok).toBe(true);
    const r = validarFiltrosCompras({ desde: "2026-01-01", hasta: "2026-12-31" }, 364);
    expect(r.ok).toBe(false);
  });
  it("rechaza tarifa, tipo, estado y alcance inválidos, textos largos y valores no texto", () => {
    expect(validarFiltrosCompras({ ...base, tarifa: "8" }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ ...base, tipoDocumento: "09" }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ ...base, estado: "OTRO" }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ ...base, proveedor: "x".repeat(101) }, 366).ok).toBe(false);
    expect(validarFiltrosCompras({ ...base, proveedor: ["a", "b"] }, 366).ok).toBe(false);
    expect(validarFiltrosVentas({ ...base, alcance: "nada" }, 366).ok).toBe(false);
  });
  it("las ventas son 'declarables' por omisión", () => {
    expect(validarFiltrosVentas(base, 366)).toEqual({ ok: true, filtros: { ...base, alcance: "declarables" } });
    expect(validarFiltrosVentas({ ...base, alcance: "todos", cliente: "ana" }, 366)).toEqual({ ok: true, filtros: { ...base, alcance: "todos", cliente: "ana" } });
  });
});

describe("filasCompraDesdeDetalle", () => {
  it("separa el IVA de otros impuestos y toma el código de tarifa del XML", () => {
    const filas = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), META);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({ idComprobante: 7, base: 2000, codigoTarifaIva: "08", porcentajeIva: 13, montoIva: 260, otrosImpuestos: 0, totalLinea: 2260, tipoDocumento: "01", proveedorIdentificacion: "3101123456" });
    expect(filas[1]).toMatchObject({ montoIva: 0, otrosImpuestos: 50, codigoTarifaIva: null, totalLinea: 550 });
  });
  it("deriva el código de tarifa del porcentaje si el XML no trae código", () => {
    const lineas = `<LineaDetalle><NumeroLinea>1</NumeroLinea><Cantidad>1</Cantidad><Detalle>x</Detalle><PrecioUnitario>100</PrecioUnitario><MontoTotal>100</MontoTotal><SubTotal>100</SubTotal>
      <Impuesto><Codigo>01</Codigo><Tarifa>4</Tarifa><Monto>4</Monto></Impuesto><ImpuestoNeto>4</ImpuestoNeto><MontoTotalLinea>104</MontoTotalLinea></LineaDetalle>`;
    const [fila] = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica", { lineas })), META);
    expect(fila.codigoTarifaIva).toBe("04");
  });
  it("descuenta del IVA lo exonerado y lo informa", () => {
    const lineas = `<LineaDetalle><NumeroLinea>1</NumeroLinea><CodigoCABYS>8511100000000</CodigoCABYS><Cantidad>1</Cantidad><Detalle>x</Detalle><PrecioUnitario>1000</PrecioUnitario><MontoTotal>1000</MontoTotal><SubTotal>1000</SubTotal>
      <Impuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>130</Monto>
        <Exoneracion><TipoDocumentoEX1>02</TipoDocumentoEX1><NumeroDocumento>AL-1</NumeroDocumento><NombreInstitucion>Ministerio</NombreInstitucion><MontoExoneracion>130</MontoExoneracion></Exoneracion></Impuesto>
      <ImpuestoNeto>0</ImpuestoNeto><MontoTotalLinea>1000</MontoTotalLinea></LineaDetalle>`;
    const [fila] = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica", { lineas })), META);
    expect(fila.montoIva).toBe(0);
    expect(fila.montoExonerado).toBe(130);
    expect(fila.exoneracion).toContain("AL-1");
  });
  it("el IVA coincide con el de la importación cuando ImpuestoNeto es 0 (el emisor asume el impuesto)", () => {
    const lineas = `<LineaDetalle><NumeroLinea>1</NumeroLinea><CodigoCABYS>8511100000000</CodigoCABYS><Cantidad>1</Cantidad><Detalle>x</Detalle><PrecioUnitario>1000</PrecioUnitario><MontoTotal>1000</MontoTotal><SubTotal>1000</SubTotal>
      <Impuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>130</Monto></Impuesto>
      <ImpuestoNeto>0</ImpuestoNeto><MontoTotalLinea>1000</MontoTotalLinea></LineaDetalle>`;
    const texto = xml("FacturaElectronica", { lineas });
    const [fila] = filasCompraDesdeDetalle(parsearDetalleComprobante(texto), META);
    const importado = parsearFacturaProveedorXML(texto);
    expect(fila.montoIva).toBe(0);
    expect(fila.montoIva).toBe(importado.lineas[0].montoIva);
  });
  it("una línea con IVA y otro impuesto suma el IVA por impuesto, igual que la importación", () => {
    const lineas = `<LineaDetalle><NumeroLinea>1</NumeroLinea><CodigoCABYS>8511100000000</CodigoCABYS><Cantidad>1</Cantidad><Detalle>x</Detalle><PrecioUnitario>1000</PrecioUnitario><MontoTotal>1000</MontoTotal><SubTotal>1000</SubTotal>
      <Impuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>130</Monto></Impuesto>
      <Impuesto><Codigo>02</Codigo><Tarifa>10</Tarifa><Monto>100</Monto></Impuesto>
      <ImpuestoNeto>230</ImpuestoNeto><MontoTotalLinea>1230</MontoTotalLinea></LineaDetalle>`;
    const texto = xml("FacturaElectronica", { lineas });
    const [fila] = filasCompraDesdeDetalle(parsearDetalleComprobante(texto), META);
    expect(fila.montoIva).toBe(130);
    expect(fila.otrosImpuestos).toBe(100);
    expect(fila.montoIva).toBe(parsearFacturaProveedorXML(texto).lineas[0].montoIva);
  });
  it("la nota de crédito va en negativo", () => {
    const filas = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("NotaCreditoElectronica")), META);
    expect(filas[0]).toMatchObject({ tipoDocumento: "03", base: -2000, montoIva: -260, totalLinea: -2260 });
  });
  it("convierte a colones con el tipo de cambio del comprobante", () => {
    const [fila] = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica", { moneda: "USD", tipoCambio: 500 })), META);
    expect(fila).toMatchObject({ moneda: "USD", tipoCambio: 500, precioUnitario: 500000, base: 1000000, montoIva: 130000, totalLinea: 1130000 });
  });
  it("sin tipo de cambio válido en otra moneda los colones quedan en 0", () => {
    const [fila] = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica", { moneda: "USD", tipoCambio: 0 })), META);
    expect(fila.base).toBe(0);
    expect(fila.montoIva).toBe(0);
  });
});

describe("filtrarFilasCompra", () => {
  const filas = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), META);
  const filtros = { desde: "2026-12-01", hasta: "2026-12-31" };
  it("filtra por tarifa", () => {
    expect(filtrarFilasCompra(filas, { ...filtros, tarifa: "08" })).toHaveLength(1);
    expect(filtrarFilasCompra(filas, { ...filtros, tarifa: "04" })).toHaveLength(0);
  });
  it("busca proveedor por cédula (con guiones) o por nombre sin tildes ni mayúsculas", () => {
    expect(filtrarFilasCompra(filas, { ...filtros, proveedor: "3-101-123456" })).toHaveLength(2);
    expect(filtrarFilasCompra(filas, { ...filtros, proveedor: "drogueria NANDU" })).toHaveLength(2);
    expect(filtrarFilasCompra(filas, { ...filtros, proveedor: "otro" })).toHaveLength(0);
    expect(filtrarFilasCompra(filas, { ...filtros, proveedor: "999" })).toHaveLength(0);
  });
  it("filtra por estado, tipo de documento y actividad", () => {
    expect(filtrarFilasCompra(filas, { ...filtros, estado: "PENDIENTE" })).toHaveLength(0);
    expect(filtrarFilasCompra(filas, { ...filtros, tipoDocumento: "03" })).toHaveLength(0);
    const conActividad: FilaCompraIva[] = filas.map(f => ({ ...f, actividadEmisor: "8621001" }));
    expect(filtrarFilasCompra(conActividad, { ...filtros, actividad: "8621" })).toHaveLength(2);
    expect(filtrarFilasCompra(conActividad, { ...filtros, actividad: "4711" })).toHaveLength(0);
  });
  it("normalizarTexto quita tildes y mayúsculas", () => {
    expect(normalizarTexto("  ÁÉÍ Ñu ")).toBe("aei nu");
  });
});

describe("avisoComprobantesDescartados", () => {
  const filas = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), { ...META, estado: "DESCARTADA" });
  it("avisa cuántos comprobantes descartados hay y su IVA si no se filtró por estado", () => {
    const aviso = avisoComprobantesDescartados(filas, {});
    expect(aviso).toContain("1 comprobante descartado");
    expect(aviso).toContain("260");
    expect(aviso).toContain("Filtre por estado");
  });
  it("no avisa con filtro de estado ni sin descartados", () => {
    expect(avisoComprobantesDescartados(filas, { estado: "DESCARTADA" })).toBeNull();
    expect(avisoComprobantesDescartados(filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), META), {})).toBeNull();
  });
  it("cuenta comprobantes, no líneas", () => {
    const dos = [...filas, ...filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), { ...META, idComprobante: 9, estado: "DESCARTADA" })];
    expect(avisoComprobantesDescartados(dos, {})).toContain("2 comprobantes descartados");
  });
});

describe("resumen y totales", () => {
  const filas = [
    ...filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), META),
    ...filasCompraDesdeDetalle(parsearDetalleComprobante(xml("NotaCreditoElectronica")), { ...META, idComprobante: 8 })
  ];
  it("agrupa por tarifa en el orden del catálogo y suma la nota de crédito en negativo", () => {
    const resumen = resumenPorTarifa(filas, new Map([["04", "Reducida 4%"], ["08", "General 13%"]]));
    expect(resumen.map(r => r.codigoTarifaIva)).toEqual(["08", null]);
    expect(resumen[0]).toMatchObject({ descripcion: "General 13%", lineas: 2, base: 0, iva: 0, total: 0 });
    expect(resumen[1].descripcion).toBe("Sin tarifa de IVA");
  });
  it("un código fuera del catálogo se muestra igual", () => {
    const resumen = resumenPorTarifa(filas, new Map());
    expect(resumen[0].descripcion).toBe("Código de tarifa 08");
  });
  it("cuenta los comprobantes distintos, no las líneas", () => {
    expect(totalesReporte(filas, f => f.idComprobante)).toEqual({ documentos: 2, lineas: 4, base: 0, iva: 0, total: 0 });
    expect(totalesReporte(filas.slice(0, 2), f => f.idComprobante)).toMatchObject({ documentos: 1, lineas: 2, base: 2500, iva: 260, total: 2810 });
  });
});

describe("ventas", () => {
  const linea = { numeroLinea: 1, codigoCabys: "8511100000000", detalle: "Consulta", unidadMedida: "Sp", cantidad: "1.000", precioUnitario: "10000.00000", porcentajeIva: "13.00", codigoTarifaIva: "08", montoDescuento: "0", subTotal: "10000", montoIva: "1300", montoTotalLinea: "11300" };
  const factura = (id: number, tipo: string, extra: Partial<FacturaVentaDato> = {}): FacturaVentaDato => ({
    idFactura: id, tipoDocumento: tipo, clave: null, consecutivo: `C${id}`, fechaEmision: "2026-12-05T10:00:00-06:00", estado: "ACEPTADA",
    clienteNombre: "María Pérez", clienteTipoIdentificacion: "01", clienteIdentificacion: "101230456", condicionVenta: "01", medioPago: "01", referencia: null,
    lineas: [linea], ...extra
  });
  it("una fila por línea, con la nota de crédito en negativo", () => {
    const filas = filasVentaDesde([factura(1, "01"), factura(2, "03", { referencia: "506..." })]);
    expect(filas[0]).toMatchObject({ idFactura: 1, base: 10000, montoIva: 1300, totalLinea: 11300, codigoTarifaIva: "08", cantidad: 1, nombreTipo: "Factura electrónica" });
    expect(filas[1]).toMatchObject({ base: -10000, montoIva: -1300, totalLinea: -11300, referencia: "506..." });
  });
  it("deriva el código de tarifa del porcentaje en líneas viejas", () => {
    const [fila] = filasVentaDesde([factura(1, "01", { lineas: [{ ...linea, codigoTarifaIva: null, porcentajeIva: 4 }] })]);
    expect(fila.codigoTarifaIva).toBe("04");
  });
  it("filtra por cliente (cédula o nombre), tarifa y tipo", () => {
    const filas = filasVentaDesde([factura(1, "01"), factura(2, "04", { clienteNombre: "Otro", clienteIdentificacion: "999" })]);
    const f = { desde: "2026-12-01", hasta: "2026-12-31" };
    expect(filtrarFilasVenta(filas, { ...f, cliente: "maria perez" })).toHaveLength(1);
    expect(filtrarFilasVenta(filas, { ...f, cliente: "1-0123-0456" })).toHaveLength(1);
    expect(filtrarFilasVenta(filas, { ...f, tipoDocumento: "04" })).toHaveLength(1);
    expect(filtrarFilasVenta(filas, { ...f, tarifa: "02" })).toHaveLength(0);
  });
});

describe("hojas de Excel", () => {
  const filasCompra = filasCompraDesdeDetalle(parsearDetalleComprobante(xml("FacturaElectronica")), META);
  const descripciones = new Map([["08", "Tarifa general 13%"]]);
  const reporteCompras: ReporteIvaCompras = {
    filtros: { desde: "2026-12-01", hasta: "2026-12-31", proveedor: "Ñandú" },
    filas: filasCompra,
    resumenPorTarifa: resumenPorTarifa(filasCompra, descripciones),
    totales: totalesReporte(filasCompra, f => f.idComprobante),
    gastosSinXml: [{ idCuentaPagar: 9, fecha: "2026-12-02", proveedorNombre: "X", proveedorIdentificacion: "1", numeroFactura: "A1", claveComprobante: null, esServicio: true, condicionImpuesto: "04", montoTotal: 100, ivaAcreditable: 0 }],
    avisos: ["Aviso de prueba"]
  };
  const ahora = new Date("2026-12-12T20:30:00Z");

  it("compras: cuatro hojas con filas consistentes con sus columnas", () => {
    const hojas = hojasExcelCompras(reporteCompras, ahora);
    expect(hojas.map(h => h.nombre)).toEqual(["Detalle", "Resumen por tasa", "Gastos sin XML", "Filtros"]);
    for (const h of hojas) for (const fila of h.filas) expect(fila.length).toBe(h.columnas.length);
    expect(hojas[0].filas).toHaveLength(2);
    expect(hojas[0].filas[0]).toContain("08 - Tarifa general 13%");
    const textoFiltros = hojas[3].filas.map(f => f.join(" | ")).join("\n");
    expect(textoFiltros).toContain("Ñandú");
    expect(textoFiltros).toContain("2026-12-12 14:30:00 (hora de Costa Rica)");
    expect(textoFiltros).toContain("Aviso de prueba");
  });
  it("ventas: tres hojas, sin la de gastos sin XML", () => {
    const filas = filasVentaDesde([{
      idFactura: 1, tipoDocumento: "01", clave: null, consecutivo: "C1", fechaEmision: "2026-12-05T10:00:00-06:00", estado: "ACEPTADA", clienteNombre: "A", clienteTipoIdentificacion: "01",
      clienteIdentificacion: "1", condicionVenta: "01", medioPago: "01", referencia: null,
      lineas: [{ numeroLinea: 1, codigoCabys: null, detalle: "d", unidadMedida: "Sp", cantidad: 1, precioUnitario: 100, porcentajeIva: 13, codigoTarifaIva: "08", montoDescuento: 0, subTotal: 100, montoIva: 13, montoTotalLinea: 113 }]
    }]);
    const reporte: ReporteIvaVentas = { filtros: { desde: "2026-12-01", hasta: "2026-12-31", alcance: "todos" }, filas, resumenPorTarifa: resumenPorTarifa(filas, descripciones), totales: totalesReporte(filas, f => f.idFactura), avisos: [] };
    const hojas = hojasExcelVentas(reporte, ahora);
    expect(hojas.map(h => h.nombre)).toEqual(["Detalle", "Resumen por tasa", "Filtros"]);
    for (const h of hojas) for (const fila of h.filas) expect(fila.length).toBe(h.columnas.length);
    const detalle = hojas[0];
    expect(detalle.columnas.find(c => c.titulo === "Fecha de emisión")?.tipo).toBe("fecha");
    expect(detalle.filas[0][detalle.columnas.findIndex(c => c.titulo === "Medio de pago")]).toBe("01 - Efectivo");
  });
});
