import { describe, it, expect, vi } from 'vitest';
import {
  CATALOGOS_SIN_BD, UNIDADES_SERVICIO_SIN_BD, leerUnidadesServicio, errorUnidadMedida, resolverUnidadProveedor, codigosDe
} from './haciendaReglas';
import { crearCacheCabys, verificarCabysConCache } from './cabysVerificacion';

describe('leerUnidadesServicio', () => {
  it('separa por comas, recorta espacios y descarta vacíos y repetidos', () => {
    expect(leerUnidadesServicio('Sp, Spe ,St,,Os,h,Sp')).toEqual(['Sp', 'Spe', 'St', 'Os', 'h']);
  });
  it('un valor ausente da lista vacía', () => {
    expect(leerUnidadesServicio(undefined)).toEqual([]);
    expect(leerUnidadesServicio('  ')).toEqual([]);
  });
  it('el catálogo sin BD y la lista de servicio son coherentes', () => {
    const codigos = codigosDe(CATALOGOS_SIN_BD, 'UNIDAD_MEDIDA');
    for (const u of UNIDADES_SERVICIO_SIN_BD) expect(codigos).toContain(u);
    expect(codigos).toContain('Unid');
  });
});

describe('errorUnidadMedida', () => {
  const base = { catalogo: CATALOGOS_SIN_BD, unidadesServicio: UNIDADES_SERVICIO_SIN_BD, unidadGenerica: 'Unid' };

  it('servicio (CABYS 5-9) acepta unidad de servicio y la genérica', () => {
    expect(errorUnidadMedida({ ...base, unidad: 'Sp', esMercancia: false })).toBeNull();
    expect(errorUnidadMedida({ ...base, unidad: 'Unid', esMercancia: false })).toBeNull();
  });
  it('mercancía (CABYS 0-4) acepta la genérica pero no una unidad de servicio', () => {
    expect(errorUnidadMedida({ ...base, unidad: 'Unid', esMercancia: true })).toBeNull();
    expect(errorUnidadMedida({ ...base, unidad: 'Sp', esMercancia: true, nombre: 'Crema' })).toContain('es de servicios');
  });
  it('una unidad que no está en el catálogo se rechaza', () => {
    const msg = errorUnidadMedida({ ...base, unidad: 'kg', esMercancia: true });
    expect(msg).toContain('no está en el catálogo');
  });
  it('una unidad de mercancía en el catálogo no sirve para un servicio', () => {
    const catalogo = [...CATALOGOS_SIN_BD, { tipo: 'UNIDAD_MEDIDA' as const, codigo: 'kg', descripcion: 'Kilogramo', orden: 200 }];
    expect(errorUnidadMedida({ ...base, catalogo, unidad: 'kg', esMercancia: false })).toContain('es para mercancías');
    expect(errorUnidadMedida({ ...base, catalogo, unidad: 'kg', esMercancia: true })).toBeNull();
  });
  it('unidad vacía', () => {
    expect(errorUnidadMedida({ ...base, unidad: '  ', esMercancia: false })).toContain('Falta la unidad');
  });
});

describe('resolverUnidadProveedor', () => {
  it('usa la del catálogo tal cual', () => {
    expect(resolverUnidadProveedor('Sp', CATALOGOS_SIN_BD, 'Unid')).toEqual({ unidad: 'Sp', enCatalogo: true, reemplazada: false });
  });
  it('conserva una unidad corta que no está en el catálogo y lo marca', () => {
    expect(resolverUnidadProveedor(' kg ', CATALOGOS_SIN_BD, 'Unid')).toEqual({ unidad: 'kg', enCatalogo: false, reemplazada: false });
  });
  it('reemplaza una unidad vacía o inválida y lo marca', () => {
    expect(resolverUnidadProveedor('', CATALOGOS_SIN_BD, 'Unid')).toEqual({ unidad: 'Unid', enCatalogo: true, reemplazada: true });
    expect(resolverUnidadProveedor('<script>', CATALOGOS_SIN_BD, 'Unid').reemplazada).toBe(true);
    expect(resolverUnidadProveedor('unidad-demasiado-larga', CATALOGOS_SIN_BD, 'Unid').reemplazada).toBe(true);
  });
});

describe('verificarCabysConCache', () => {
  const COD = '8399100000000';
  const item = { codigo: COD, descripcion: 'Servicios de fisioterapia', impuesto: 13 };
  const HORA = 3_600_000;

  it('EXISTE y se guarda en caché: la segunda vez no consulta', async () => {
    const cache = crearCacheCabys();
    const consultar = vi.fn().mockResolvedValue([item]);
    const r1 = await verificarCabysConCache(cache, COD, consultar, HORA, () => 1000);
    const r2 = await verificarCabysConCache(cache, COD, consultar, HORA, () => 2000);
    expect(r1).toEqual({ estado: 'EXISTE', descripcion: 'Servicios de fisioterapia', impuesto: 13 });
    expect(r2.estado).toBe('EXISTE');
    expect(consultar).toHaveBeenCalledTimes(1);
  });

  it('vuelve a consultar cuando vence el TTL', async () => {
    const cache = crearCacheCabys();
    const consultar = vi.fn().mockResolvedValue([item]);
    await verificarCabysConCache(cache, COD, consultar, HORA, () => 0);
    await verificarCabysConCache(cache, COD, consultar, HORA, () => HORA + 1);
    expect(consultar).toHaveBeenCalledTimes(2);
  });

  it('NO_EXISTE solo si Hacienda respondió sin ese código (y se cachea)', async () => {
    const cache = crearCacheCabys();
    const consultar = vi.fn().mockResolvedValue([]);
    expect((await verificarCabysConCache(cache, COD, consultar, HORA)).estado).toBe('NO_EXISTE');
    expect((await verificarCabysConCache(cache, COD, consultar, HORA)).estado).toBe('NO_EXISTE');
    expect(consultar).toHaveBeenCalledTimes(1);
  });

  it('un error de red es SIN_RESPUESTA y NO se cachea', async () => {
    const cache = crearCacheCabys();
    const consultar = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce([item]);
    expect((await verificarCabysConCache(cache, COD, consultar, HORA)).estado).toBe('SIN_RESPUESTA');
    expect((await verificarCabysConCache(cache, COD, consultar, HORA)).estado).toBe('EXISTE');
    expect(consultar).toHaveBeenCalledTimes(2);
  });

  it('un código mal formado no existe y no consulta a Hacienda', async () => {
    const consultar = vi.fn();
    expect((await verificarCabysConCache(crearCacheCabys(), '123', consultar, HORA)).estado).toBe('NO_EXISTE');
    expect(consultar).not.toHaveBeenCalled();
  });
});
