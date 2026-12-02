import type { ReporteD104, TarifaD104Fila, TarifasD104Legacy } from '../data/mockData';

// Los cierres del D-104 guardados antes de agrupar por código de tarifa traen `tarifas` como un
// objeto {t13, t4, t2, t1, exento}; los nuevos, un arreglo por código. Esto unifica ambos para
// mostrarlos sin romper el historial.
const FILAS_LEGADO: Array<[keyof TarifasD104Legacy, TarifaD104Fila['codigo'], string, number]> = [
  ['t13', '08', 'Tarifa general 13%', 13],
  ['t4', '04', 'Tarifa reducida 4%', 4],
  ['t2', '03', 'Tarifa reducida 2%', 2],
  ['t1', '02', 'Tarifa reducida 1%', 1],
  ['exento', '10', 'Exento', 0]
];

export function filasTarifasD104(reporte: Pick<ReporteD104, 'tarifas'>): TarifaD104Fila[] {
  const t = reporte.tarifas;
  if (Array.isArray(t)) return t;
  return FILAS_LEGADO.map(([clave, codigo, descripcion, tarifa]) => ({
    codigo,
    descripcion,
    tarifa,
    base: t?.[clave]?.base ?? 0,
    iva: t?.[clave]?.iva ?? 0
  }));
}
