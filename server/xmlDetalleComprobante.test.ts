import { describe, it, expect } from 'vitest';
import { parsearDetalleComprobante } from './xmlDetalleComprobante';
import { condicionImpuestoDeCuenta, nombreCondicionImpuesto, nombreTipoDocumento } from '../src/utils/comprobanteRecibido';

const NS44 = 'https://cdn.comprobanteselectronicos.go.cr/xml-schemas/v4.4/facturaElectronica';
const NS43 = 'https://tribunet.hacienda.go.cr/docs/esquemas/2017/v4.3/facturaElectronica';

// Factura v4.4 en dólares: línea 1 con descuento, línea 2 exonerada, un otro cargo.
const FACTURA_44_USD = `<?xml version="1.0" encoding="utf-8"?>
<FacturaElectronica xmlns="${NS44}">
  <Clave>50630092600310112345600100001010000000123100000001</Clave>
  <CodigoActividadEmisor>8621001</CodigoActividadEmisor>
  <NumeroConsecutivo>00100001010000000123</NumeroConsecutivo>
  <FechaEmision>2026-09-15T10:00:00-06:00</FechaEmision>
  <Emisor>
    <Nombre>Proveedor Médico S.A.</Nombre>
    <Identificacion><Tipo>02</Tipo><Numero>3101123456</Numero></Identificacion>
    <NombreComercial>ProvMed</NombreComercial>
    <Ubicacion><Provincia>1</Provincia><Canton>01</Canton><Distrito>01</Distrito><OtrasSenas>Frente al parque</OtrasSenas></Ubicacion>
    <Telefono><CodigoPais>506</CodigoPais><NumTelefono>22223333</NumTelefono></Telefono>
    <CorreoElectronico>ventas@provmed.cr</CorreoElectronico>
  </Emisor>
  <Receptor>
    <Nombre>Clínica Demo</Nombre>
    <Identificacion><Tipo>02</Tipo><Numero>3102999888</Numero></Identificacion>
  </Receptor>
  <CodigoActividadReceptor>8621001</CodigoActividadReceptor>
  <CondicionVenta>02</CondicionVenta>
  <PlazoCredito>30</PlazoCredito>
  <DetalleServicio>
    <LineaDetalle>
      <NumeroLinea>1</NumeroLinea>
      <CodigoCABYS>3254100000000</CodigoCABYS>
      <CodigoComercial><Tipo>04</Tipo><Codigo>SKU-1</Codigo></CodigoComercial>
      <Cantidad>2</Cantidad>
      <UnidadMedida>Unid</UnidadMedida>
      <Detalle>Guantes</Detalle>
      <PrecioUnitario>100</PrecioUnitario>
      <MontoTotal>200</MontoTotal>
      <Descuento><MontoDescuento>20</MontoDescuento><CodigoDescuento>07</CodigoDescuento><NaturalezaDescuento>Promoción</NaturalezaDescuento></Descuento>
      <SubTotal>180</SubTotal>
      <BaseImponible>180</BaseImponible>
      <Impuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>23.4</Monto></Impuesto>
      <ImpuestoNeto>23.4</ImpuestoNeto>
      <MontoTotalLinea>203.4</MontoTotalLinea>
    </LineaDetalle>
    <LineaDetalle>
      <NumeroLinea>2</NumeroLinea>
      <CodigoCABYS>8621100000000</CodigoCABYS>
      <Cantidad>1</Cantidad>
      <UnidadMedida>Sp</UnidadMedida>
      <Detalle>Servicio exonerado</Detalle>
      <PrecioUnitario>100</PrecioUnitario>
      <MontoTotal>100</MontoTotal>
      <SubTotal>100</SubTotal>
      <Impuesto>
        <Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>13</Monto>
        <Exoneracion>
          <TipoDocumentoEX1>03</TipoDocumentoEX1><NumeroDocumento>AL-0001</NumeroDocumento>
          <NombreInstitucion>Ministerio de Salud</NombreInstitucion><FechaEmisionEX>2026-01-01T00:00:00-06:00</FechaEmisionEX>
          <TarifaExonerada>13</TarifaExonerada><MontoExoneracion>13</MontoExoneracion>
        </Exoneracion>
      </Impuesto>
      <ImpuestoNeto>0</ImpuestoNeto>
      <MontoTotalLinea>100</MontoTotalLinea>
    </LineaDetalle>
  </DetalleServicio>
  <OtrosCargos><TipoDocumentoOC>06</TipoDocumentoOC><Detalle>Flete</Detalle><PorcentajeOC>3.3</PorcentajeOC><MontoCargo>10</MontoCargo></OtrosCargos>
  <ResumenFactura>
    <CodigoTipoMoneda><CodigoMoneda>USD</CodigoMoneda><TipoCambio>500</TipoCambio></CodigoTipoMoneda>
    <TotalGravado>180</TotalGravado>
    <TotalExonerado>100</TotalExonerado>
    <TotalVenta>300</TotalVenta>
    <TotalDescuentos>20</TotalDescuentos>
    <TotalVentaNeta>280</TotalVentaNeta>
    <TotalDesgloseImpuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><TotalMontoImpuesto>23.4</TotalMontoImpuesto></TotalDesgloseImpuesto>
    <TotalImpuesto>23.4</TotalImpuesto>
    <MedioPago><TipoMedioPago>04</TipoMedioPago><TotalMedioPago>313.4</TotalMedioPago></MedioPago>
    <TotalOtrosCargos>10</TotalOtrosCargos>
    <TotalComprobante>313.4</TotalComprobante>
  </ResumenFactura>
</FacturaElectronica>`;

// Tiquete v4.3 en colones: sin receptor, medio de pago en la raíz, CodigoActividad.
const TIQUETE_43 = `<?xml version="1.0" encoding="utf-8"?>
<TiqueteElectronico xmlns="${NS43.replace('facturaElectronica', 'tiqueteElectronico')}">
  <Clave>50630092600310112345600100001040000000045100000001</Clave>
  <CodigoActividad>8621001</CodigoActividad>
  <NumeroConsecutivo>00100001040000000045</NumeroConsecutivo>
  <FechaEmision>2026-09-16T08:30:00-06:00</FechaEmision>
  <Emisor>
    <Nombre>Librería Central</Nombre>
    <Identificacion><Tipo>01</Tipo><Numero>1-0234-0567</Numero></Identificacion>
  </Emisor>
  <CondicionVenta>01</CondicionVenta>
  <MedioPago>01</MedioPago>
  <DetalleServicio>
    <LineaDetalle>
      <NumeroLinea>1</NumeroLinea>
      <Codigo>4512000000000</Codigo>
      <Cantidad>1</Cantidad>
      <UnidadMedida>Unid</UnidadMedida>
      <Detalle>Cuaderno</Detalle>
      <PrecioUnitario>1000</PrecioUnitario>
      <MontoTotal>1000</MontoTotal>
      <SubTotal>1000</SubTotal>
      <Impuesto><Codigo>01</Codigo><Tarifa>13</Tarifa><Monto>130</Monto></Impuesto>
      <MontoTotalLinea>1130</MontoTotalLinea>
    </LineaDetalle>
  </DetalleServicio>
  <ResumenFactura>
    <CodigoTipoMoneda><CodigoMoneda>CRC</CodigoMoneda><TipoCambio>1</TipoCambio></CodigoTipoMoneda>
    <TotalImpuesto>130</TotalImpuesto>
    <TotalComprobante>1130</TotalComprobante>
  </ResumenFactura>
</TiqueteElectronico>`;

// Factura v4.3 con exoneración por PorcentajeExoneracion (sin ImpuestoNeto).
const FACTURA_43_EXONERADA = `<?xml version="1.0" encoding="utf-8"?>
<FacturaElectronica xmlns="${NS43}">
  <Clave>50630092600310112345600100001010000000200100000001</Clave>
  <NumeroConsecutivo>00100001010000000200</NumeroConsecutivo>
  <FechaEmision>2026-09-17T08:30:00-06:00</FechaEmision>
  <Emisor><Nombre>Proveedor</Nombre><Identificacion><Tipo>02</Tipo><Numero>3101123456</Numero></Identificacion></Emisor>
  <Receptor><Nombre>Clínica</Nombre><Identificacion><Tipo>02</Tipo><Numero>3102999888</Numero></Identificacion></Receptor>
  <CondicionVenta>01</CondicionVenta>
  <MedioPago>02</MedioPago>
  <DetalleServicio>
    <LineaDetalle>
      <NumeroLinea>1</NumeroLinea>
      <Codigo>1111000000000</Codigo>
      <Cantidad>1</Cantidad>
      <Detalle>Equipo</Detalle>
      <PrecioUnitario>1000</PrecioUnitario>
      <MontoTotal>1000</MontoTotal>
      <SubTotal>1000</SubTotal>
      <Impuesto>
        <Codigo>01</Codigo><Tarifa>13</Tarifa><Monto>130</Monto>
        <Exoneracion><TipoDocumento>01</TipoDocumento><NumeroDocumento>EX-9</NumeroDocumento><NombreInstitucion>Institución</NombreInstitucion><FechaEmision>2026-01-01T00:00:00-06:00</FechaEmision><PorcentajeExoneracion>50</PorcentajeExoneracion><MontoImpuesto>65</MontoImpuesto></Exoneracion>
      </Impuesto>
      <MontoTotalLinea>1065</MontoTotalLinea>
    </LineaDetalle>
  </DetalleServicio>
  <ResumenFactura><TotalImpuesto>65</TotalImpuesto><TotalComprobante>1065</TotalComprobante></ResumenFactura>
</FacturaElectronica>`;

const NOTA_CREDITO_44 = `<?xml version="1.0" encoding="utf-8"?>
<NotaCreditoElectronica xmlns="${NS44.replace('facturaElectronica', 'notaCreditoElectronica')}">
  <Clave>50630092600310112345600100001030000000007100000001</Clave>
  <CodigoActividadEmisor>8621001</CodigoActividadEmisor>
  <NumeroConsecutivo>00100001030000000007</NumeroConsecutivo>
  <FechaEmision>2026-09-20T09:00:00-06:00</FechaEmision>
  <Emisor><Nombre>Proveedor Médico S.A.</Nombre><Identificacion><Tipo>02</Tipo><Numero>3101123456</Numero></Identificacion></Emisor>
  <Receptor><Nombre>Clínica Demo</Nombre><Identificacion><Tipo>02</Tipo><Numero>3102999888</Numero></Identificacion></Receptor>
  <CondicionVenta>01</CondicionVenta>
  <DetalleServicio>
    <LineaDetalle>
      <NumeroLinea>1</NumeroLinea>
      <CodigoCABYS>3254100000000</CodigoCABYS>
      <Cantidad>1</Cantidad>
      <Detalle>Devolución guantes</Detalle>
      <PrecioUnitario>100</PrecioUnitario>
      <MontoTotal>100</MontoTotal>
      <SubTotal>100</SubTotal>
      <Impuesto><Codigo>01</Codigo><CodigoTarifaIVA>08</CodigoTarifaIVA><Tarifa>13</Tarifa><Monto>13</Monto></Impuesto>
      <ImpuestoNeto>13</ImpuestoNeto>
      <MontoTotalLinea>113</MontoTotalLinea>
    </LineaDetalle>
  </DetalleServicio>
  <ResumenFactura>
    <CodigoTipoMoneda><CodigoMoneda>CRC</CodigoMoneda><TipoCambio>1</TipoCambio></CodigoTipoMoneda>
    <TotalImpuesto>13</TotalImpuesto>
    <TotalComprobante>113</TotalComprobante>
  </ResumenFactura>
  <InformacionReferencia>
    <TipoDocIR>01</TipoDocIR>
    <Numero>50630092600310112345600100001010000000123100000001</Numero>
    <FechaEmisionIR>2026-09-15T10:00:00-06:00</FechaEmisionIR>
    <Codigo>01</Codigo>
    <Razon>Devolución de mercadería</Razon>
  </InformacionReferencia>
</NotaCreditoElectronica>`;

describe('parsearDetalleComprobante - factura 4.4 en dólares', () => {
  const d = parsearDetalleComprobante(FACTURA_44_USD);

  it('lee encabezado, versión y actividades', () => {
    expect(d.tipoDocumento).toBe('01');
    expect(d.nombreTipo).toBe('Factura electrónica');
    expect(d.version).toBe('4.4');
    expect(d.clave).toBe('50630092600310112345600100001010000000123100000001');
    expect(d.numeroConsecutivo).toBe('00100001010000000123');
    expect(d.codigoActividadEmisor).toBe('8621001');
    expect(d.codigoActividadReceptor).toBe('8621001');
  });

  it('lee emisor y receptor', () => {
    expect(d.emisor.nombre).toBe('Proveedor Médico S.A.');
    expect(d.emisor.identificacion).toBe('3101123456');
    expect(d.emisor.tipoIdentificacion).toBe('02');
    expect(d.emisor.telefono).toBe('22223333');
    expect(d.emisor.correo).toBe('ventas@provmed.cr');
    expect(d.emisor.otrasSenas).toBe('Frente al parque');
    expect(d.receptor?.identificacion).toBe('3102999888');
    expect(d.receptorEsLaEmpresa).toBeNull();
    expect(d.proveedorExistente).toBeNull();
  });

  it('lee condición de venta, plazo y medio de pago del resumen', () => {
    expect(d.condicionVenta).toBe('02');
    expect(d.condicionVentaNombre).toBe('Crédito');
    expect(d.plazoCredito).toBe(30);
    expect(d.mediosPago).toEqual([{ codigo: '04', nombre: 'Transferencia – depósito bancario', monto: 313.4 }]);
  });

  it('lee las dos líneas con descuento y exoneración', () => {
    expect(d.lineas).toHaveLength(2);
    const [l1, l2] = d.lineas;
    expect(l1.codigoCabys).toBe('3254100000000');
    expect(l1.codigosComerciales).toEqual([{ tipo: '04', codigo: 'SKU-1' }]);
    expect(l1.descuento).toBe(20);
    expect(l1.naturalezaDescuento).toBe('Promoción');
    expect(l1.subTotal).toBe(180);
    expect(l1.impuestos[0]).toMatchObject({ codigo: '01', codigoTarifa: '08', tarifa: 13, monto: 23.4, esIva: true, exoneracion: null });
    expect(l2.impuestos[0].exoneracion).toEqual({
      tipoDocumento: '03', numeroDocumento: 'AL-0001', institucion: 'Ministerio de Salud',
      fechaEmision: '2026-01-01T00:00:00-06:00', porcentaje: 13, monto: 13
    });
    expect(l2.impuestoNeto).toBe(0);
  });

  it('lee otros cargos y resumen', () => {
    expect(d.otrosCargos).toEqual([{ tipoDocumento: '06', detalle: 'Flete', porcentaje: 3.3, monto: 10 }]);
    expect(d.resumen.totalVentaNeta).toBe(280);
    expect(d.resumen.totalOtrosCargos).toBe(10);
    expect(d.resumen.totalComprobante).toBe(313.4);
    expect(d.resumen.desgloseImpuesto).toEqual([{ codigo: '01', codigoTarifa: '08', total: 23.4 }]);
  });

  it('convierte a colones con el tipo de cambio y sugiere solo el IVA no exonerado', () => {
    expect(d.moneda).toBe('USD');
    expect(d.tipoCambio).toBe(500);
    expect(d.totalComprobanteColones).toBe(156700);
    expect(d.totalImpuestoColones).toBe(11700);
    expect(d.permiteCreditoFiscal).toBe(true);
    expect(d.ivaAcreditableSugerido).toBe(11700);
  });
});

describe('parsearDetalleComprobante - tiquete 4.3', () => {
  const d = parsearDetalleComprobante(TIQUETE_43);

  it('no permite crédito fiscal y sugiere 0 aunque tenga IVA', () => {
    expect(d.tipoDocumento).toBe('04');
    expect(d.nombreTipo).toBe('Tiquete electrónico');
    expect(d.version).toBe('4.3');
    expect(d.receptor).toBeNull();
    expect(d.permiteCreditoFiscal).toBe(false);
    expect(d.ivaAcreditableSugerido).toBe(0);
    expect(d.totalImpuestoColones).toBe(130);
    expect(d.advertencias.some(a => a.includes('Tiquete'))).toBe(true);
  });

  it('lee el medio de pago de la raíz, la actividad 4.3 y el CABYS en <Codigo>', () => {
    expect(d.mediosPago).toEqual([{ codigo: '01', nombre: 'Efectivo', monto: null }]);
    expect(d.codigoActividadEmisor).toBe('8621001');
    expect(d.emisor.identificacion).toBe('102340567');
    expect(d.lineas[0].codigoCabys).toBe('4512000000000');
    expect(d.moneda).toBe('CRC');
    expect(d.tipoCambio).toBe(1);
  });
});

describe('parsearDetalleComprobante - factura 4.3 con exoneración', () => {
  it('lee el porcentaje y el monto exonerado y calcula el neto', () => {
    const d = parsearDetalleComprobante(FACTURA_43_EXONERADA);
    const imp = d.lineas[0].impuestos[0];
    expect(imp.exoneracion).toMatchObject({ tipoDocumento: '01', numeroDocumento: 'EX-9', porcentaje: 50, monto: 65 });
    expect(d.lineas[0].impuestoNeto).toBe(65);
    expect(d.mediosPago[0].codigo).toBe('02');
    expect(d.permiteCreditoFiscal).toBe(true);
    // Misma regla que importar-xml: Monto - MontoExoneracion (en 4.3 el monto exonerado es MontoImpuesto, que importar-xml no lee).
    expect(d.ivaAcreditableSugerido).toBe(130);
  });
});

describe('parsearDetalleComprobante - nota de crédito 4.4', () => {
  it('lee la referencia al comprobante corregido', () => {
    const d = parsearDetalleComprobante(NOTA_CREDITO_44);
    expect(d.tipoDocumento).toBe('03');
    expect(d.nombreTipo).toBe('Nota de crédito');
    expect(d.referencias).toEqual([{
      tipoDocumento: '01',
      numero: '50630092600310112345600100001010000000123100000001',
      fechaEmision: '2026-09-15T10:00:00-06:00',
      codigo: '01',
      razon: 'Devolución de mercadería'
    }]);
    expect(d.ivaAcreditableSugerido).toBe(13);
  });
});

describe('parsearDetalleComprobante - errores y campos ausentes', () => {
  it('rechaza un XML mal formado', () => {
    expect(() => parsearDetalleComprobante('<FacturaElectronica><Clave>123</FacturaElectronica>')).toThrow('no es un XML válido');
    expect(() => parsearDetalleComprobante('esto no es xml')).toThrow('no es una Factura');
  });

  it('rechaza una raíz no soportada', () => {
    expect(() => parsearDetalleComprobante('<MensajeHacienda><Clave>1</Clave></MensajeHacienda>')).toThrow('no es una Factura');
  });

  it('no falla con un comprobante casi vacío', () => {
    const d = parsearDetalleComprobante('<NotaDebitoElectronica><Clave>x</Clave></NotaDebitoElectronica>');
    expect(d.tipoDocumento).toBe('02');
    expect(d.lineas).toEqual([]);
    expect(d.totalComprobanteColones).toBe(0);
    expect(d.ivaAcreditableSugerido).toBe(0);
    expect(d.permiteCreditoFiscal).toBe(false);
    expect(d.version).toBeNull();
  });

  it('avisa si está en otra moneda sin tipo de cambio', () => {
    const xml = FACTURA_44_USD.replace('<TipoCambio>500</TipoCambio>', '');
    const d = parsearDetalleComprobante(xml);
    expect(d.advertencias.some(a => a.includes('tipo de cambio'))).toBe(true);
    expect(d.totalComprobanteColones).toBe(0);
  });
});

describe('utilidades de comprobanteRecibido', () => {
  it('deduce la condición de impuesto de una cuenta', () => {
    expect(condicionImpuestoDeCuenta({ esBienCapital: true, condicionImpuesto: '01', ivaAcreditable: 5 })).toBe('03');
    expect(condicionImpuestoDeCuenta({ condicionImpuesto: '02', ivaAcreditable: 5 })).toBe('02');
    expect(condicionImpuestoDeCuenta({ ivaAcreditable: 5 })).toBe('01');
    expect(condicionImpuestoDeCuenta({ ivaAcreditable: 0 })).toBe('04');
  });

  it('da nombres para mostrar', () => {
    expect(nombreCondicionImpuesto('03')).toBe('Bien de capital');
    expect(nombreTipoDocumento('09')).toBe('Factura electrónica de exportación');
  });
});
