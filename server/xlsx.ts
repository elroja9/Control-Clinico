import { crc32, deflateRawSync } from "node:zlib";

// Escritor mínimo de libros .xlsx (OOXML) sin dependencias: solo Buffer y node:zlib.
// Los textos van como cadenas en línea (t="inlineStr"), así que nada se evalúa jamás como fórmula
// (un detalle que empiece con "=" o "+" queda como texto). Cada hoja lleva el encabezado en negrita,
// fijo al desplazarse y con filtro automático.

/** 'fecha': texto 'YYYY-MM-DD...' que se escribe como fecha real de Excel (dd/mm/aaaa). */
export type TipoColumnaXlsx = "texto" | "numero" | "moneda" | "porcentaje" | "fecha";

export interface ColumnaXlsx {
  titulo: string;
  tipo: TipoColumnaXlsx;
  /** Ancho en caracteres. */
  ancho?: number;
}

export type CeldaXlsx = string | number | null | undefined;

export interface HojaXlsx {
  nombre: string;
  columnas: ColumnaXlsx[];
  filas: CeldaXlsx[][];
}

// Límites del formato: una hoja admite 1.048.576 filas, 16.384 columnas y 32.767 caracteres por celda.
const MAX_FILAS = 1_048_576;
const MAX_COLUMNAS = 16_384;
const MAX_CARACTERES_CELDA = 32_767;
const MAX_CARACTERES_NOMBRE_HOJA = 31;

// Índices de estilo (cellXfs) definidos en styles.xml.
const ESTILO_GENERAL = 0;
const ESTILO_ENCABEZADO = 1;
const ESTILO_MONEDA = 2;
const ESTILO_PORCENTAJE = 3;
const ESTILO_FECHA = 4;

const ESTILO_POR_TIPO: Record<TipoColumnaXlsx, number> = {
  texto: ESTILO_GENERAL,
  numero: ESTILO_GENERAL,
  moneda: ESTILO_MONEDA,
  porcentaje: ESTILO_PORCENTAJE,
  fecha: ESTILO_FECHA
};

const EPOCA_EXCEL_MS = Date.UTC(1899, 11, 30);

/**
 * Número de serie de Excel de una fecha 'YYYY-MM-DD' (se leen solo los primeros 10 caracteres, sin
 * conversión de huso horario). null si el texto no empieza con una fecha real.
 */
export function serieFechaExcel(texto: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  if (!m) return null;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(a, mes - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return Math.round((ms - EPOCA_EXCEL_MS) / 86_400_000);
}

const CABECERA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_PRINCIPAL = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_RELACIONES_DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_RELACIONES_PAQUETE = "http://schemas.openxmlformats.org/package/2006/relationships";

/** Letras de columna de Excel a partir de un índice base 0: 0 = A, 25 = Z, 26 = AA, 27 = AB. */
export function columnaExcel(indice: number): string {
  let n = indice + 1;
  let letras = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
}

// Caracteres que XML 1.0 no admite (controles, sustitutos sueltos, U+FFFE y U+FFFF).
const CARACTERES_XML_INVALIDOS = /[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu;

/** Texto seguro para un nodo o atributo XML: sin caracteres inválidos y con los reservados escapados. */
export function escaparXml(texto: string): string {
  return texto
    .replace(CARACTERES_XML_INVALIDOS, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Nombre de hoja válido: sin []:*?/\, sin apóstrofes en los extremos, máximo 31 caracteres y único. */
export function nombreHojaValido(nombre: string, usados: Set<string>): string {
  let base = String(nombre ?? "")
    .replace(CARACTERES_XML_INVALIDOS, "")
    .replace(/[[\]:*?/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^'+|'+$/g, "")
    .trim()
    .slice(0, MAX_CARACTERES_NOMBRE_HOJA)
    .trim();
  if (!base) base = "Hoja";
  let candidato = base;
  for (let n = 2; usados.has(candidato.toLowerCase()); n++) {
    const sufijo = ` (${n})`;
    candidato = base.slice(0, MAX_CARACTERES_NOMBRE_HOJA - sufijo.length).trim() + sufijo;
  }
  usados.add(candidato.toLowerCase());
  return candidato;
}

function celdaTexto(ref: string, estilo: number, texto: string): string {
  const s = texto.length > MAX_CARACTERES_CELDA ? texto.slice(0, MAX_CARACTERES_CELDA) : texto;
  return `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ""}><is><t xml:space="preserve">${escaparXml(s)}</t></is></c>`;
}

function celdaNumero(ref: string, estilo: number, numero: number): string {
  return `<c r="${ref}"${estilo ? ` s="${estilo}"` : ""}><v>${numero}</v></c>`;
}

function xmlHoja(hoja: HojaXlsx): string {
  const { columnas, filas } = hoja;
  if (columnas.length === 0 || columnas.length > MAX_COLUMNAS) throw new Error("La hoja de Excel debe tener entre 1 y 16.384 columnas.");
  if (filas.length + 1 > MAX_FILAS) throw new Error("Hay demasiadas filas para una hoja de Excel: acorte el rango de fechas o aplique filtros.");

  const ultimaColumna = columnaExcel(columnas.length - 1);
  const ultimaFila = filas.length + 1;

  const xmlColumnas = columnas
    .map((c, i) => (c.ancho != null && Number.isFinite(c.ancho) && c.ancho > 0
      ? `<col min="${i + 1}" max="${i + 1}" width="${Math.min(c.ancho, 255)}" customWidth="1"/>`
      : ""))
    .join("");

  const xmlFilas: string[] = [];
  xmlFilas.push(`<row r="1">${columnas.map((c, i) => celdaTexto(`${columnaExcel(i)}1`, ESTILO_ENCABEZADO, c.titulo)).join("")}</row>`);
  filas.forEach((fila, f) => {
    const numeroFila = f + 2;
    let celdas = "";
    for (let i = 0; i < columnas.length; i++) {
      const valor = fila[i];
      if (valor == null) continue;
      const ref = `${columnaExcel(i)}${numeroFila}`;
      const estilo = ESTILO_POR_TIPO[columnas[i].tipo];
      const serie = columnas[i].tipo === "fecha" && typeof valor === "string" ? serieFechaExcel(valor) : null;
      if (serie !== null) {
        celdas += celdaNumero(ref, estilo, serie);
      } else if (typeof valor === "number") {
        if (Number.isFinite(valor)) celdas += celdaNumero(ref, estilo, valor);
      } else {
        celdas += celdaTexto(ref, ESTILO_GENERAL, String(valor));
      }
    }
    xmlFilas.push(`<row r="${numeroFila}">${celdas}</row>`);
  });

  return CABECERA_XML
    + `<worksheet xmlns="${NS_PRINCIPAL}">`
    + `<dimension ref="A1:${ultimaColumna}${ultimaFila}"/>`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="15"/>`
    + (xmlColumnas ? `<cols>${xmlColumnas}</cols>` : "")
    + `<sheetData>${xmlFilas.join("")}</sheetData>`
    + `<autoFilter ref="A1:${ultimaColumna}${ultimaFila}"/>`
    + `</worksheet>`;
}

function xmlEstilos(): string {
  return CABECERA_XML
    + `<styleSheet xmlns="${NS_PRINCIPAL}">`
    + `<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>`
    + `<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>`
    + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>`
    + `<fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/><bgColor indexed="64"/></patternFill></fill></fills>`
    + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
    // numFmtId 4 = #,##0.00 y 2 = 0.00 (formatos incorporados de Excel).
    + `<cellXfs count="5">`
    + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
    + `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>`
    + `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
    + `<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
    + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
    + `</cellXfs>`
    + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>`
    + `</styleSheet>`;
}

// --- Contenedor ZIP ---

interface EntradaZip {
  nombre: string;
  datos: Buffer;
}

// Fecha y hora DOS fijas (1980-01-01 00:00): el archivo resultante no depende del reloj.
const HORA_DOS = 0;
const FECHA_DOS = 0x0021;
const BANDERA_UTF8 = 0x0800;
const METODO_DEFLATE = 8;

function empaquetarZip(entradas: EntradaZip[]): Buffer {
  const partes: Buffer[] = [];
  const directorio: Buffer[] = [];
  let desplazamiento = 0;

  for (const entrada of entradas) {
    const nombre = Buffer.from(entrada.nombre, "utf8");
    const comprimido = deflateRawSync(entrada.datos);
    const crc = crc32(entrada.datos) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versión necesaria
    local.writeUInt16LE(BANDERA_UTF8, 6);
    local.writeUInt16LE(METODO_DEFLATE, 8);
    local.writeUInt16LE(HORA_DOS, 10);
    local.writeUInt16LE(FECHA_DOS, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(entrada.datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28); // campo extra
    partes.push(local, nombre, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // versión con que se creó
    central.writeUInt16LE(20, 6); // versión necesaria
    central.writeUInt16LE(BANDERA_UTF8, 8);
    central.writeUInt16LE(METODO_DEFLATE, 10);
    central.writeUInt16LE(HORA_DOS, 12);
    central.writeUInt16LE(FECHA_DOS, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(entrada.datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    // extra, comentario, disco, atributos internos y externos: 0
    central.writeUInt32LE(desplazamiento, 42);
    directorio.push(central, nombre);

    desplazamiento += local.length + nombre.length + comprimido.length;
  }

  const tamanoDirectorio = directorio.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(tamanoDirectorio, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...partes, ...directorio, fin]);
}

/** Libro .xlsx con las hojas indicadas (encabezado en la fila 1, fija y con filtro). */
export function generarXlsx(hojas: HojaXlsx[]): Buffer {
  if (hojas.length === 0) throw new Error("El libro de Excel necesita al menos una hoja.");

  const usados = new Set<string>();
  const nombres = hojas.map(h => nombreHojaValido(h.nombre, usados));
  const utf8 = (s: string) => Buffer.from(s, "utf8");

  const contentTypes = CABECERA_XML
    + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
    + hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")
    + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
    + `</Types>`;

  const relsPaquete = CABECERA_XML
    + `<Relationships xmlns="${NS_RELACIONES_PAQUETE}">`
    + `<Relationship Id="rId1" Type="${NS_RELACIONES_DOC}/officeDocument" Target="xl/workbook.xml"/>`
    + `</Relationships>`;

  // El filtro automático necesita su nombre definido oculto para que Excel lo conserve al guardar.
  const nombresDefinidos = hojas.map((h, i) => {
    const hasta = `$${columnaExcel(h.columnas.length - 1)}$${h.filas.length + 1}`;
    const hoja = `'${nombres[i].replace(/'/g, "''")}'`;
    return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escaparXml(hoja)}!$A$1:${hasta}</definedName>`;
  }).join("");

  const libro = CABECERA_XML
    + `<workbook xmlns="${NS_PRINCIPAL}" xmlns:r="${NS_RELACIONES_DOC}">`
    + `<bookViews><workbookView/></bookViews>`
    + `<sheets>${nombres.map((n, i) => `<sheet name="${escaparXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>`
    + `<definedNames>${nombresDefinidos}</definedNames>`
    + `</workbook>`;

  const relsLibro = CABECERA_XML
    + `<Relationships xmlns="${NS_RELACIONES_PAQUETE}">`
    + hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS_RELACIONES_DOC}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")
    + `<Relationship Id="rId${hojas.length + 1}" Type="${NS_RELACIONES_DOC}/styles" Target="styles.xml"/>`
    + `</Relationships>`;

  return empaquetarZip([
    { nombre: "[Content_Types].xml", datos: utf8(contentTypes) },
    { nombre: "_rels/.rels", datos: utf8(relsPaquete) },
    { nombre: "xl/workbook.xml", datos: utf8(libro) },
    { nombre: "xl/_rels/workbook.xml.rels", datos: utf8(relsLibro) },
    { nombre: "xl/styles.xml", datos: utf8(xmlEstilos()) },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, datos: utf8(xmlHoja(h)) }))
  ]);
}
