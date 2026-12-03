import { describe, it, expect } from 'vitest';
import { calcularResumenCaso, contarConsultasPorFacturar, type ComprobanteCaso } from './resumenCaso';

const doc = (id: number, tipoDocumento: string, total: number, estado = 'ACEPTADA', idFacturaReferencia: number | null = null): ComprobanteCaso => ({
  id, consecutivo: `C${id}`, tipoDocumento, fechaEmision: `2026-12-0${id}T10:00:00`, total, estado, idFacturaReferencia
});

describe('calcularResumenCaso', () => {
  it('sin comprobantes todo en cero y conserva lo pactado', () => {
    const r = calcularResumenCaso(500000, [], []);
    expect(r).toEqual({
      pactado: 500000, facturado: 0, cobrado: 0, porCobrar: 0, facturadoPrueba: 0, facturadoSinIva: 0,
      modalidad: null, nombreModalidad: null, calculo: 'MONTO', porFacturar: 500000, facturadoDeMas: 0, consultasPorFacturar: null, facturas: []
    });
  });

  describe('honorarios por modalidad', () => {
    const sub = (d: ComprobanteCaso, subtotal: number): ComprobanteCaso => ({ ...d, subtotal });

    it('MONTO con IVA incluido compara lo pactado con lo facturado con IVA', () => {
      const r = calcularResumenCaso(1000, [sub(doc(1, '01', 565), 500)], [], { modalidad: 'MONTO_FIJO', calculo: 'MONTO', incluyeIva: true });
      expect(r.porFacturar).toBe(435);
      expect(r.facturadoDeMas).toBe(0);
      expect(r.modalidad).toBe('MONTO_FIJO');
      expect(r.facturadoSinIva).toBe(500);
    });

    it('MONTO sin IVA incluido compara con lo facturado sin IVA', () => {
      const r = calcularResumenCaso(1000, [sub(doc(1, '01', 1130), 1000)], [], { calculo: 'MONTO', incluyeIva: false });
      expect(r.porFacturar).toBe(0);
      expect(r.facturadoDeMas).toBe(0);
    });

    it('MONTO separa el exceso facturado de lo pendiente', () => {
      const r = calcularResumenCaso(1000, [sub(doc(1, '01', 1300), 1150)], [], { calculo: 'MONTO', incluyeIva: true });
      expect(r.porFacturar).toBe(0);
      expect(r.facturadoDeMas).toBe(300);
    });

    it('MONTO sin monto pactado deja porFacturar y facturadoDeMas en null', () => {
      const r = calcularResumenCaso(null, [doc(1, '01', 100)], [], { calculo: 'MONTO' });
      expect(r.porFacturar).toBeNull();
      expect(r.facturadoDeMas).toBeNull();
    });

    it('CONSULTA y SIN_COBRO no calculan por facturar; CONSULTA trae las consultas pendientes', () => {
      const c = calcularResumenCaso(50000, [], [], { modalidad: 'CONSULTORIA', nombreModalidad: 'Por consultoría', calculo: 'CONSULTA', consultasPorFacturar: 3 });
      expect(c.calculo).toBe('CONSULTA');
      expect(c.nombreModalidad).toBe('Por consultoría');
      expect(c.porFacturar).toBeNull();
      expect(c.facturadoDeMas).toBeNull();
      expect(c.consultasPorFacturar).toBe(3);
      const s = calcularResumenCaso(null, [doc(1, '01', 100)], [], { modalidad: 'AD_HONOREM', calculo: 'SIN_COBRO' });
      expect(s.porFacturar).toBeNull();
      expect(s.consultasPorFacturar).toBeNull();
    });

    it('el sin IVA respeta notas de crédito, SIMULADA y ANULADA como el facturado', () => {
      const r = calcularResumenCaso(null, [
        sub(doc(1, '01', 1130), 1000),
        sub(doc(2, '03', 226, 'ACEPTADA', 1), 200),
        sub(doc(3, '01', 500, 'SIMULADA'), 400),
        sub(doc(4, '01', 900, 'ANULADA'), 800)
      ], []);
      expect(r.facturado).toBe(904);
      expect(r.facturadoSinIva).toBe(800);
    });
  });

  describe('contarConsultasPorFacturar', () => {
    const citas = [{ id: 1, estadoCita: 'COMPLETADA' }, { id: 2, estadoCita: 'COMPLETADA' }, { id: 3, estadoCita: 'PROGRAMADA' }, { id: 4, estadoCita: 'COMPLETADA' }];
    it('cuenta las completadas sin factura vigente por idCita', () => {
      expect(contarConsultasPorFacturar(citas, [{ idCita: 1, tipoDocumento: '01', estado: 'ACEPTADA' }])).toBe(2);
    });
    it('una factura anulada, rechazada o con error no cuenta como facturada; una de prueba sí', () => {
      const facturas = [
        { idCita: 1, tipoDocumento: '01', estado: 'ANULADA' },
        { idCita: 2, tipoDocumento: '04', estado: 'RECHAZADA' },
        { idCita: 4, tipoDocumento: '01', estado: 'SIMULADA' }
      ];
      expect(contarConsultasPorFacturar(citas, facturas)).toBe(2);
    });
    it('las notas no facturan una cita', () => {
      expect(contarConsultasPorFacturar(citas, [{ idCita: 1, tipoDocumento: '03', estado: 'ACEPTADA' }])).toBe(3);
    });
  });

  it('los comprobantes SIMULADA no cuentan como facturado real y se totalizan aparte', () => {
    const r = calcularResumenCaso(null, [
      doc(1, '01', 1000), doc(2, '01', 800, 'SIMULADA'), doc(3, '03', 100, 'SIMULADA', 2)
    ], [{ idFactura: 2, saldoPendiente: 800, estado: 'PENDIENTE' }]);
    expect(r.facturado).toBe(1000);
    expect(r.facturadoPrueba).toBe(700);
    expect(r.porCobrar).toBe(0);
    expect(r.cobrado).toBe(1000);
    expect(r.facturas).toHaveLength(3);
  });

  it('suma facturas, resta notas de crédito y suma notas de débito', () => {
    const r = calcularResumenCaso(null, [
      doc(1, '01', 1000), doc(2, '04', 200), doc(3, '03', 300, 'ACEPTADA', 1), doc(4, '02', 50, 'ACEPTADA', 1)
    ], []);
    expect(r.facturado).toBe(950);
    expect(r.cobrado).toBe(950);
    expect(r.porCobrar).toBe(0);
    expect(r.facturas).toHaveLength(4);
  });

  it('ignora comprobantes rechazados o con error', () => {
    const r = calcularResumenCaso(null, [doc(1, '01', 1000), doc(2, '01', 700, 'RECHAZADA'), doc(3, '01', 400, 'ERROR')], []);
    expect(r.facturado).toBe(1000);
  });

  it('una factura anulada con su nota de crédito queda en cero', () => {
    const r = calcularResumenCaso(null, [doc(1, '01', 1000, 'ANULADA'), doc(2, '03', 1000, 'ACEPTADA', 1)], []);
    expect(r.facturado).toBe(0);
  });

  it('una factura ANULADA y sus notas no cuentan: la nota de crédito no resta dos veces', () => {
    const r = calcularResumenCaso(null, [
      doc(1, '01', 1000, 'ANULADA'), doc(2, '03', 1000, 'ACEPTADA', 1), doc(3, '01', 500)
    ], [{ idFactura: 1, saldoPendiente: 1000, estado: 'ANULADA' }]);
    expect(r.facturado).toBe(500);
    expect(r.facturadoPrueba).toBe(0);
    expect(r.facturas).toHaveLength(3);
  });

  it('una factura de prueba ANULADA tampoco cuenta como de prueba', () => {
    const r = calcularResumenCaso(null, [doc(1, '01', 900, 'ANULADA'), doc(2, '01', 300, 'SIMULADA')], []);
    expect(r.facturadoPrueba).toBe(300);
    expect(r.facturado).toBe(0);
  });

  it('con la nota de crédito aún sin aceptar (factura todavía ACEPTADA) resta una sola vez', () => {
    const r = calcularResumenCaso(null, [doc(1, '01', 1000), doc(2, '03', 400, 'PENDIENTE', 1)], []);
    expect(r.facturado).toBe(600);
  });

  it('porCobrar sale de las cuentas por cobrar vigentes y cobrado es la diferencia', () => {
    const r = calcularResumenCaso(null, [doc(1, '01', 1000), doc(2, '01', 500)], [
      { idFactura: 1, saldoPendiente: 400, estado: 'PENDIENTE' },
      { idFactura: 2, saldoPendiente: 500, estado: 'ANULADA' }
    ]);
    expect(r.porCobrar).toBe(400);
    expect(r.cobrado).toBe(1100);
    expect(r.facturas.find(f => f.id === 1)?.saldoPendiente).toBe(400);
    expect(r.facturas.find(f => f.id === 2)?.saldoPendiente).toBeNull();
  });

  it('cobrado nunca es negativo', () => {
    const r = calcularResumenCaso(null, [doc(1, '01', 100)], [{ idFactura: 1, saldoPendiente: 300, estado: 'PENDIENTE' }]);
    expect(r.cobrado).toBe(0);
  });
});
