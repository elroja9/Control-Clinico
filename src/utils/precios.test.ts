import { describe, it, expect } from 'vitest';
import { baseDesdePrecioConIva, ivaEfectivo, precioConIva } from './precios';
import { calcularLineas, calcularResumen, precioUnitarioDesdeTotalConIva } from '../../server/haciendaFactura';

describe('precioUnitarioDesdeTotalConIva (servicio de precio variable)', () => {
  const lineaDe = (total: number, iva: number) => calcularLineas([{
    codigoCabys: '8399100000000', detalle: 'Servicios profesionales', unidadMedida: 'Sp',
    cantidad: 1, precioUnitario: precioUnitarioDesdeTotalConIva(total, iva), porcentajeIva: iva
  }])[0];

  // A 5 decimales no siempre existe una base que reproduzca el total exacto (un paso de 0.00001 en la
  // base mueve el total 0.0000113): el IVA se deja como base × tarifa (lo que Hacienda valida por
  // línea) y el total queda a lo sumo a ₡0,00001 de lo digitado (₡7.000,00 en pantalla y PDF).
  it('7000 con 13% -> base 6194.69027, IVA 805.30974 (base × 13%), total 7000 ± 0.00001', () => {
    expect(precioUnitarioDesdeTotalConIva(7000, 13)).toBe(6194.69027);
    const l = lineaDe(7000, 13);
    expect(l.montoIva).toBe(805.30974);
    expect(Math.abs(l.montoTotalLinea - 7000)).toBeLessThanOrEqual(0.00001);
    expect(l.montoTotalLinea.toFixed(2)).toBe('7000.00');
  });

  it('con tarifa 0 (o inválida) el precio es el monto', () => {
    expect(precioUnitarioDesdeTotalConIva(7000, 0)).toBe(7000);
    expect(precioUnitarioDesdeTotalConIva(7000, -5)).toBe(7000);
    expect(precioUnitarioDesdeTotalConIva(7000, NaN)).toBe(7000);
  });

  it('es equivalente a la función de la vista previa de la UI', () => {
    for (const iva of [13, 4, 2, 1, 0]) {
      expect(precioUnitarioDesdeTotalConIva(12345.67, iva)).toBe(baseDesdePrecioConIva(12345.67, iva));
    }
  });

  it('base + IVA = monto digitado (tolerancia 0.00001) en varios montos y tarifas', () => {
    const montos = [1, 0.01, 99.99, 1234.56, 7000, 15750.5, 250000, 1234567.89];
    for (const iva of [13, 4, 2, 1, 0]) {
      for (const t of montos) {
        expect(Math.abs(lineaDe(t, iva).montoTotalLinea - t)).toBeLessThanOrEqual(0.00001);
      }
    }
  });

  it('el total del comprobante es la suma de los montos digitados', () => {
    const montos = [7000, 1234.56, 99.99];
    const lineas = calcularLineas(montos.map(t => ({
      codigoCabys: '8399100000000', detalle: 'x', unidadMedida: 'Sp',
      cantidad: 1, precioUnitario: precioUnitarioDesdeTotalConIva(t, 13), porcentajeIva: 13
    })));
    const resumen = calcularResumen(lineas);
    expect(Math.abs(resumen.totalComprobante - montos.reduce((s, t) => s + t, 0))).toBeLessThanOrEqual(0.0001);
  });
});

describe('ivaEfectivo', () => {
  it('usa el IVA del servicio o el de la empresa si es null', () => {
    expect(ivaEfectivo({ porcentajeIva: 4 }, 13)).toBe(4);
    expect(ivaEfectivo({ porcentajeIva: 0 }, 13)).toBe(0);
    expect(ivaEfectivo({ porcentajeIva: null }, 13)).toBe(13);
    expect(ivaEfectivo({}, '13')).toBe(13);
  });
});

describe('ida y vuelta precio con IVA -> base -> facturación', () => {
  const ivas = [13, 4, 2, 1, 0];
  const totales = [25000, 15000, 9999.99];

  for (const iva of ivas) {
    for (const total of totales) {
      it(`total ${total} con IVA ${iva}%`, () => {
        const base = baseDesdePrecioConIva(total, iva);
        // Máximo 5 decimales
        expect(Math.abs(base * 1e5 - Math.round(base * 1e5))).toBeLessThan(1e-6);

        const [linea] = calcularLineas([{
          codigoCabys: '9311100000000', detalle: 'x', unidadMedida: 'Sp',
          cantidad: 1, precioUnitario: base, porcentajeIva: iva
        }]);
        // La factura, a 2 decimales, coincide con el precio con IVA mostrado
        expect(linea.montoTotalLinea.toFixed(2)).toBe(total.toFixed(2));
        // y el desglose cuadra con precioConIva
        expect(precioConIva(base, iva)).toBe(total);
      });
    }
  }

  it('25000 con 13% da exactamente 25000.00', () => {
    const base = baseDesdePrecioConIva(25000, 13);
    const [l] = calcularLineas([{
      codigoCabys: '9311100000000', detalle: 'x', unidadMedida: 'Sp',
      cantidad: 1, precioUnitario: base, porcentajeIva: 13
    }]);
    expect(l.montoTotalLinea.toFixed(2)).toBe('25000.00');
  });
});
