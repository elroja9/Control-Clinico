import { describe, it, expect } from "vitest";
import yauzl from "yauzl";
import { DOMParser } from "@xmldom/xmldom";
import { columnaExcel, serieFechaExcel, escaparXml, generarXlsx, nombreHojaValido, type HojaXlsx } from "./xlsx";

interface EntradaLeida { contenido: string; metodo: number; bandera: number }

function leerZip(buffer: Buffer): Promise<Map<string, EntradaLeida>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      const salida = new Map<string, EntradaLeida>();
      zip.on("entry", entry => {
        zip.openReadStream(entry, (errStream, stream) => {
          if (errStream || !stream) return reject(errStream);
          const trozos: Buffer[] = [];
          stream.on("data", (c: Buffer) => trozos.push(c));
          stream.on("end", () => {
            salida.set(entry.fileName, {
              contenido: Buffer.concat(trozos).toString("utf8"),
              metodo: entry.compressionMethod,
              bandera: entry.generalPurposeBitFlag
            });
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(salida));
      zip.on("error", reject);
      zip.readEntry();
    });
  });
}

function esXmlBienFormado(xml: string): boolean {
  let error = false;
  new DOMParser({ errorHandler: { warning: () => { error = true; }, error: () => { error = true; }, fatalError: () => { error = true; } } })
    .parseFromString(xml, "application/xml");
  return !error;
}

const hojaEjemplo: HojaXlsx = {
  nombre: "Detalle",
  columnas: [
    { titulo: "Detalle", tipo: "texto", ancho: 30 },
    { titulo: "Base", tipo: "moneda", ancho: 14 },
    { titulo: "Tarifa", tipo: "porcentaje" },
    { titulo: "Cantidad", tipo: "numero" }
  ],
  filas: [
    ["Consulta", 1000.5, 13, 2],
    ["=SUM(A1)", 0, 0, null]
  ]
};

describe("columnaExcel", () => {
  it("convierte índices base 0 en letras de columna", () => {
    expect(columnaExcel(0)).toBe("A");
    expect(columnaExcel(25)).toBe("Z");
    expect(columnaExcel(26)).toBe("AA");
    expect(columnaExcel(27)).toBe("AB");
    expect(columnaExcel(51)).toBe("AZ");
    expect(columnaExcel(52)).toBe("BA");
    expect(columnaExcel(701)).toBe("ZZ");
    expect(columnaExcel(702)).toBe("AAA");
  });
});

describe("fechas", () => {
  it("serieFechaExcel usa los primeros 10 caracteres sin huso horario", () => {
    expect(serieFechaExcel("2026-01-01")).toBe(46023);
    expect(serieFechaExcel("2026-01-01T23:59:59-06:00")).toBe(46023);
    expect(serieFechaExcel("1900-03-01")).toBe(61);
    expect(serieFechaExcel("2026-02-30")).toBeNull();
    expect(serieFechaExcel("hola")).toBeNull();
    expect(serieFechaExcel("")).toBeNull();
  });
  it("una columna 'fecha' escribe el serial con formato dd/mm/yyyy y deja como texto lo que no es fecha", async () => {
    const zip = await leerZip(generarXlsx([{
      nombre: "F", columnas: [{ titulo: "Fecha", tipo: "fecha" }],
      filas: [["2026-01-01T00:00:00-06:00"], ["no es fecha"], [null]]
    }]));
    const hoja = zip.get("xl/worksheets/sheet1.xml")!.contenido;
    expect(hoja).toContain('<c r="A2" s="4"><v>46023</v></c>');
    expect(hoja).toContain('<c r="A3" t="inlineStr"><is><t xml:space="preserve">no es fecha</t></is></c>');
    expect(hoja).not.toContain('r="A4"');
    const estilos = zip.get("xl/styles.xml")!.contenido;
    expect(estilos).toContain('<numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>');
    expect(estilos).toContain('<cellXfs count="5">');
    expect(esXmlBienFormado(estilos)).toBe(true);
  });
});

describe("escaparXml", () => {
  it("escapa los reservados y quita los caracteres inválidos en XML 1.0", () => {
    expect(escaparXml(`a & b < c > "d" 'e'`)).toBe("a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos;");
    expect(escaparXml("a\u0000b\u0008c￾d\uD800e")).toBe("abcde");
    expect(escaparXml("ñ\t\n😀")).toBe("ñ\t\n😀");
  });
});

describe("nombreHojaValido", () => {
  it("quita los caracteres prohibidos, limita a 31 y no repite nombres", () => {
    const usados = new Set<string>();
    expect(nombreHojaValido("Resumen: [por] tasa/IVA?*", usados)).toBe("Resumen por tasa IVA");
    expect(nombreHojaValido("x".repeat(40), usados)).toHaveLength(31);
    expect(nombreHojaValido("", usados)).toBe("Hoja");
    expect(nombreHojaValido("'Detalle'", usados)).toBe("Detalle");
    expect(nombreHojaValido("DETALLE", usados)).toBe("DETALLE (2)");
    const larga = nombreHojaValido("x".repeat(40), usados);
    expect(larga.length).toBeLessThanOrEqual(31);
    expect(larga.endsWith("(2)")).toBe(true);
  });
});

describe("generarXlsx", () => {
  it("arma un contenedor ZIP con las partes OOXML, comprimidas con deflate y nombres UTF-8", async () => {
    const zip = await leerZip(generarXlsx([hojaEjemplo, { ...hojaEjemplo, nombre: "Resumen" }]));
    expect([...zip.keys()].sort()).toEqual([
      "[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml",
      "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"
    ]);
    for (const e of zip.values()) {
      expect(e.metodo).toBe(8);
      expect(e.bandera & 0x0800).toBe(0x0800);
    }
  });

  it("todas las partes son XML bien formado", async () => {
    const zip = await leerZip(generarXlsx([hojaEjemplo]));
    for (const [nombre, e] of zip) {
      expect(esXmlBienFormado(e.contenido), nombre).toBe(true);
    }
  });

  it("el libro y sus relaciones apuntan a cada hoja", async () => {
    const zip = await leerZip(generarXlsx([hojaEjemplo, { ...hojaEjemplo, nombre: "Resumen por tasa" }]));
    const libro = zip.get("xl/workbook.xml")!.contenido;
    expect(libro).toContain('<sheet name="Detalle" sheetId="1" r:id="rId1"/>');
    expect(libro).toContain('<sheet name="Resumen por tasa" sheetId="2" r:id="rId2"/>');
    const rels = zip.get("xl/_rels/workbook.xml.rels")!.contenido;
    expect(rels).toContain('Target="worksheets/sheet2.xml"');
    expect(rels).toContain('Target="styles.xml"');
    expect(zip.get("[Content_Types].xml")!.contenido).toContain("/xl/worksheets/sheet2.xml");
  });

  it("un texto que parece fórmula queda como cadena en línea, nunca como fórmula", async () => {
    const hoja = (await leerZip(generarXlsx([hojaEjemplo]))).get("xl/worksheets/sheet1.xml")!.contenido;
    expect(hoja).toContain('<c r="A3" t="inlineStr"><is><t xml:space="preserve">=SUM(A1)</t></is></c>');
    expect(hoja).not.toContain("<f>");
  });

  it("los números van como números con su formato y los nulos se omiten", async () => {
    const hoja = (await leerZip(generarXlsx([hojaEjemplo]))).get("xl/worksheets/sheet1.xml")!.contenido;
    expect(hoja).toContain('<c r="B2" s="2"><v>1000.5</v></c>');
    expect(hoja).toContain('<c r="C2" s="3"><v>13</v></c>');
    expect(hoja).toContain('<c r="D2"><v>2</v></c>');
    expect(hoja).not.toContain('r="D3"');
  });

  it("encabezado en negrita, fijo y con filtro; anchos de columna", async () => {
    const zip = await leerZip(generarXlsx([hojaEjemplo]));
    const hoja = zip.get("xl/worksheets/sheet1.xml")!.contenido;
    expect(hoja).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(hoja).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(hoja).toContain('<autoFilter ref="A1:D3"/>');
    expect(hoja).toContain('<dimension ref="A1:D3"/>');
    expect(hoja).toContain('<col min="1" max="1" width="30" customWidth="1"/>');
    const estilos = zip.get("xl/styles.xml")!.contenido;
    expect(estilos).toContain("<b/>");
    expect(estilos).toContain('numFmtId="4"');
    expect(estilos).toContain('numFmtId="2"');
  });

  it("usa letras dobles a partir de la columna 27", async () => {
    const columnas = Array.from({ length: 28 }, (_, i) => ({ titulo: `C${i}`, tipo: "texto" as const }));
    const fila = columnas.map((_, i) => `v${i}`);
    const hoja = (await leerZip(generarXlsx([{ nombre: "Ancha", columnas, filas: [fila] }]))).get("xl/worksheets/sheet1.xml")!.contenido;
    expect(hoja).toContain('r="Z1"');
    expect(hoja).toContain('r="AA1"');
    expect(hoja).toContain('r="AB2"');
    expect(hoja).toContain('<autoFilter ref="A1:AB2"/>');
  });

  it("escapa el texto y descarta los caracteres inválidos", async () => {
    const zip = await leerZip(generarXlsx([{
      nombre: "Hoja <1>",
      columnas: [{ titulo: "A & B", tipo: "texto" }],
      filas: [["<script>\u0001&</script>"]]
    }]));
    const hoja = zip.get("xl/worksheets/sheet1.xml")!.contenido;
    expect(hoja).toContain("&lt;script&gt;&amp;&lt;/script&gt;");
    expect(hoja).toContain("A &amp; B");
    for (const [nombre, e] of zip) expect(esXmlBienFormado(e.contenido), nombre).toBe(true);
  });

  it("omite los números no finitos y acepta una hoja sin filas", async () => {
    const zip = await leerZip(generarXlsx([{ nombre: "Vacía", columnas: [{ titulo: "N", tipo: "numero" }], filas: [[Number.NaN], [Infinity]] }]));
    expect(zip.get("xl/worksheets/sheet1.xml")!.contenido).not.toContain("NaN");
    const vacia = await leerZip(generarXlsx([{ nombre: "Vacía", columnas: [{ titulo: "N", tipo: "numero" }], filas: [] }]));
    expect(vacia.get("xl/worksheets/sheet1.xml")!.contenido).toContain('<autoFilter ref="A1:A1"/>');
  });

  it("rechaza un libro sin hojas o una hoja sin columnas", () => {
    expect(() => generarXlsx([])).toThrow();
    expect(() => generarXlsx([{ nombre: "X", columnas: [], filas: [] }])).toThrow();
  });
});
