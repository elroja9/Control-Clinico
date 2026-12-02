import { describe, it, expect } from 'vitest';
import { construirReporteD104, construirReporteD101 } from './reportesFiscales';
import { CATALOGOS_SIN_BD } from './haciendaReglas';
import type { ParametrosRenta } from './impuestoRenta';

const empresa: any = { regimenSimplificado: false, tipoIdentificacion: '02' };
const tarifasCatalogo = CATALOGOS_SIN_BD.filter(e => e.tipo === 'CODIGO_TARIFA_IVA');

const linea = (porcentajeIva: number, subTotal: number, codigoTarifaIva?: string) => ({
  porcentajeIva, subTotal, montoIva: Math.round(subTotal * porcentajeIva) / 100, codigoTarifaIva
});
const doc = (...lineas: any[]) => ({ lineas });

describe('construirReporteD104', () => {
  const d104 = (facturas: any[], nc: any[] = [], nd: any[] = [], credito = 0) =>
    construirReporteD104('2026-11', empresa, facturas, nc, nd, credito, false, null, tarifasCatalogo);

  it('agrupa por código de tarifa: 0,5 % en su propia fila, 13 %, 4 % y exento', () => {
    const r = d104([doc(linea(13, 10000, '08'), linea(4, 5000, '04'), linea(0.5, 20000, '09'), linea(0, 3000, '10'))]);
    const t = r.tarifas as any[];
    expect(t.map(f => f.codigo)).toEqual(['08', '04', '09', '10']); // orden del catálogo
    expect(t.find(f => f.codigo === '09')).toMatchObject({ descripcion: 'Tarifa reducida 0.5%', tarifa: 0.5, base: 20000, iva: 100 });
    expect(t.find(f => f.codigo === '08')).toMatchObject({ tarifa: 13, base: 10000, iva: 1300 });
    expect(t.find(f => f.codigo === '04')).toMatchObject({ base: 5000, iva: 200 });
    expect(t.find(f => f.codigo === '10')).toMatchObject({ base: 3000, iva: 0 });
    expect(r.debitoFiscal).toBe(1600);
  });

  it('deriva el código del porcentaje en líneas viejas sin codigoTarifaIva', () => {
    const t = d104([doc(linea(0.5, 1000), linea(1, 1000), linea(13, 1000))]).tarifas as any[];
    expect(t.map(f => f.codigo)).toEqual(['08', '02', '09']);
  });

  it('las notas de crédito restan y las de débito suman en su fila', () => {
    const r = d104(
      [doc(linea(13, 10000, '08'))],
      [doc(linea(13, 2000, '08'))],
      [doc(linea(13, 500, '08'))]
    );
    expect(r.tarifas).toEqual([{ codigo: '08', descripcion: 'Tarifa general 13%', tarifa: 13, base: 8500, iva: 1105 }]);
    expect(r.debitoFiscal).toBe(1105);
    expect(r.cantidadNotasCredito).toBe(1);
    expect(r.cantidadNotasDebito).toBe(1);
  });

  it('el saldo es débito menos crédito fiscal (negativo = a favor)', () => {
    expect(d104([doc(linea(13, 10000, '08'))], [], [], 300).saldoAPagar).toBe(1000);
    expect(d104([doc(linea(13, 1000, '08'))], [], [], 300).saldoAPagar).toBe(-170);
    expect(d104([doc(linea(13, 1000, '08'))], [], [], 300).creditoFiscal).toBe(300);
  });

  it('un código fuera del catálogo se muestra al final con el porcentaje de sus líneas', () => {
    const t = d104([doc(linea(8, 1000, '99'), linea(13, 1000, '08'))]).tarifas as any[];
    expect(t.map(f => f.codigo)).toEqual(['08', '99']);
    expect(t[1]).toMatchObject({ tarifa: 8, descripcion: 'Código de tarifa 99' });
  });
});

describe('construirReporteD101', () => {
  const sinGastos = { alquileres: 0, servicios: 0, planilla: 0, otros: 0 };
  const params: ParametrosRenta = {
    anio: 2026,
    escalaFisica: [[null, 0.1]],
    escalaJuridica: [[null, 0.1]],
    topeIngresosEscalaReducida: 119_174_000,
    tarifaGeneralJuridica: 0.3,
    referenciaLegal: 'Prueba',
    actualizadoEn: null
  };
  const ventas = (subtotal: number) => [{ subtotal, totalIva: 0 }];
  const bien = (depreciacionAnio: number) => ({
    idCuentaPagar: 1, proveedor: 'Equipos SA', numeroFactura: 'F-1', fecha: '2026-01-10', fechaInicioUso: '2026-01-10',
    categoria: 'Equipo médico', costo: 1_000_000, tasaAnual: 10, depreciacionAnio, depreciacionAcumulada: depreciacionAnio
  });

  it('suma la depreciación a los gastos deducibles (los bienes de capital ya no vienen en comprasCxP)', () => {
    // compras deducibles 200k (sin el bien de capital) + depreciación 100k
    const r = construirReporteD101(2026, empresa, ventas(1_000_000), [], [], 200_000, sinGastos, false, null, params, [bien(100_000)]);
    expect(r.comprasCxP).toBe(200_000);
    expect(r.depreciacion).toBe(100_000);
    expect(r.totalGastosDeducibles).toBe(300_000);
    expect(r.utilidadNeta).toBe(700_000);
    expect(r.perdidaPeriodo).toBe(0);
    expect(r.bienesCapital).toHaveLength(1);
  });

  it('sin bienes de capital se comporta como antes', () => {
    const r = construirReporteD101(2026, empresa, ventas(1_000_000), [], [], 200_000, { ...sinGastos, alquileres: 50_000 }, false, null, params);
    expect(r.depreciacion).toBe(0);
    expect(r.totalGastosDeducibles).toBe(250_000);
    expect(r.utilidadNeta).toBe(750_000);
  });

  it('con pérdida muestra la pérdida del período y el impuesto queda en 0', () => {
    const r = construirReporteD101(2026, empresa, ventas(100_000), [], [], 150_000, sinGastos, false, null, params, [bien(50_000)]);
    expect(r.totalGastosDeducibles).toBe(200_000);
    expect(r.utilidadNeta).toBe(0);
    expect(r.perdidaPeriodo).toBe(100_000);
    expect(r.impuestoRenta).toBe(0);
  });

  it('con utilidad el impuesto es mayor a 0 y no hay pérdida', () => {
    const r = construirReporteD101(2026, empresa, ventas(1_000_000), [], [], 0, sinGastos, false, null, params);
    expect(r.perdidaPeriodo).toBe(0);
    expect(r.impuestoRenta).toBeGreaterThan(0);
  });
});
