import { deflateRawSync } from 'node:zlib';

import { ErrorDeXlsx, LIMITES_XLSX, escribirXlsx, leerXlsx, sinFormula } from './xlsx';

describe('xlsx propio (asistente de estructura)', () => {
  it('lo que escribe se vuelve a leer igual, con acentos, ñ y caracteres de XML', () => {
    const filas = [
      ['Nombre', 'Correo', 'Puesto'],
      ['María José Ñúñez', 'mj@colegio.mx', 'Docente'],
      ['Ana <Ruiz> & "Cía"', 'ana@colegio.mx', 'Control escolar'],
    ];
    expect(leerXlsx(escribirXlsx({ nombre: 'Personal', filas }))).toEqual(filas);
  });

  it('antepone un apóstrofo a lo que parece fórmula', () => {
    expect(sinFormula('=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")');
    expect(sinFormula('+52 222')).toBe("'+52 222");
    expect(sinFormula('-1')).toBe("'-1");
    expect(sinFormula('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sinFormula('Ana')).toBe('Ana');
    const leido = leerXlsx(escribirXlsx({ nombre: 'x', filas: [['a'], ['=1+1']] }));
    expect(leido[1]![0]).toBe("'=1+1");
  });

  it('lee cadenas compartidas, números, celdas salteadas y renglones vacíos en medio', () => {
    const libro = armarLibro(
      '<sst><si><t>Nombre</t></si><si><r><t>Ana </t></r><r><t>Ruiz</t></r></si></sst>',
      '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Tope</t></is></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="C3"><v>30</v></c></row></sheetData>',
    );
    expect(leerXlsx(libro)).toEqual([['Nombre', '', 'Tope'], [], ['Ana Ruiz', '', '30']]);
  });

  it('rechaza lo que no es un .xlsx y los archivos demasiado grandes', () => {
    expect(() => leerXlsx(Buffer.from('nombre,correo\nana,ana@x.mx'))).toThrow(ErrorDeXlsx);
    expect(() => leerXlsx(Buffer.alloc(LIMITES_XLSX.bytes + 1))).toThrow(/MB/);
  });

  it('corta en el tope de renglones', () => {
    const filas = Array.from({ length: LIMITES_XLSX.renglones + 2 }, (_v, i) => [`fila ${i}`]);
    expect(() => leerXlsx(escribirXlsx({ nombre: 'x', filas }))).toThrow(/renglones/);
  });
});

/** Un .xlsx a mano, con sharedStrings, como los que guarda Excel. */
function armarLibro(sst: string, hoja: string): Buffer {
  const partes = [
    ['xl/workbook.xml', '<workbook><sheets><sheet name="H" sheetId="1" r:id="rId9"/></sheets></workbook>'],
    [
      'xl/_rels/workbook.xml.rels',
      '<Relationships><Relationship Id="rId9" Target="worksheets/hoja.xml"/></Relationships>',
    ],
    ['xl/sharedStrings.xml', sst],
    ['xl/worksheets/hoja.xml', `<worksheet>${hoja}</worksheet>`],
  ] as const;
  const locales: Buffer[] = [];
  const central: Buffer[] = [];
  let off = 0;
  for (const [n, t] of partes) {
    const datos = deflateRawSync(Buffer.from(t));
    const nombre = Buffer.from(n);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(8, 8);
    l.writeUInt32LE(datos.length, 18);
    l.writeUInt32LE(Buffer.byteLength(t), 22);
    l.writeUInt16LE(nombre.length, 26);
    locales.push(l, nombre, datos);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(datos.length, 20);
    c.writeUInt32LE(Buffer.byteLength(t), 24);
    c.writeUInt16LE(nombre.length, 28);
    c.writeUInt32LE(off, 42);
    central.push(c, nombre);
    off += 30 + nombre.length + datos.length;
  }
  const dir = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(partes.length, 10);
  fin.writeUInt32LE(dir.length, 12);
  fin.writeUInt32LE(off, 16);
  return Buffer.concat([...locales, dir, fin]);
}
