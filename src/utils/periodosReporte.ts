// Períodos rápidos y armado de la consulta de los reportes por rango de fechas. Todo en fechas de
// calendario "YYYY-MM-DD" (hora de Costa Rica): sin husos, solo aritmética de año/mes.

export type PeriodoRapido = 'MES_ANTERIOR' | 'MES_ACTUAL' | 'TRIMESTRE_ANTERIOR' | 'ANIO_EN_CURSO';

export interface RangoFechas {
  desde: string;
  hasta: string;
}

const dos = (n: number) => String(n).padStart(2, '0');

/** Último día del mes (mes 1-12). */
function ultimoDiaDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** Del primer día del mes `mesInicio` al último día del mes `mesFin` (ambos 1-12, mismo año). */
function rangoDeMeses(anio: number, mesInicio: number, mesFin: number): RangoFechas {
  return {
    desde: `${anio}-${dos(mesInicio)}-01`,
    hasta: `${anio}-${dos(mesFin)}-${dos(ultimoDiaDelMes(anio, mesFin))}`
  };
}

/** Rango de un período rápido, tomando `hoy` ("YYYY-MM-DD", hora de Costa Rica) como referencia. */
export function rangoDePeriodo(periodo: PeriodoRapido, hoy: string): RangoFechas {
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7));
  switch (periodo) {
    case 'MES_ACTUAL':
      return rangoDeMeses(anio, mes, mes);
    case 'MES_ANTERIOR':
      return mes === 1 ? rangoDeMeses(anio - 1, 12, 12) : rangoDeMeses(anio, mes - 1, mes - 1);
    case 'TRIMESTRE_ANTERIOR': {
      const inicioActual = Math.floor((mes - 1) / 3) * 3 + 1; // 1, 4, 7 o 10
      return inicioActual === 1 ? rangoDeMeses(anio - 1, 10, 12) : rangoDeMeses(anio, inicioActual - 3, inicioActual - 1);
    }
    case 'ANIO_EN_CURSO':
      return rangoDeMeses(anio, 1, 12);
  }
}

/** Arma "a=1&b=2" con los valores que traen algo; los vacíos o indefinidos no se envían. */
export function armarConsulta(parametros: Record<string, string | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    const limpio = typeof valor === 'string' ? valor.trim() : '';
    if (limpio) q.set(clave, limpio);
  }
  return q.toString();
}

/** Nombre de archivo de una cabecera Content-Disposition; `porDefecto` si no trae uno utilizable. */
export function nombreArchivoDeCabecera(cabecera: string | null | undefined, porDefecto: string): string {
  if (!cabecera) return porDefecto;
  const extendido = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cabecera);
  if (extendido) {
    try {
      const nombre = decodeURIComponent(extendido[1].trim());
      if (nombre) return nombre;
    } catch { /* se prueba la forma simple */ }
  }
  const simple = /filename\s*=\s*"?([^";]+)"?/.exec(cabecera);
  const nombre = simple?.[1].trim();
  return nombre || porDefecto;
}
