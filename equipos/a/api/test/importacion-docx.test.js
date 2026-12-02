const { test } = require('node:test');
const assert = require('node:assert/strict');
const { crc32, deflateRawSync } = require('node:zlib');
const { ErrorImportacion, verificarArchivo } = require('../dist/importacion/archivo');
const { LIMITE_XML, leerEntradaZip, lineasDeDocumento, importarDocx } = require('../dist/importacion/docx');

// ZIP mínimo (método deflate) con las entradas dadas, como los que guarda Word.
function zip(entradas) {
  const locales = [], central = [];
  let desplazamiento = 0;
  for (const [nombre, contenido] of Object.entries(entradas)) {
    const datos = Buffer.from(contenido), comprimido = deflateRawSync(datos), n = Buffer.from(nombre);
    const cabecera = Buffer.alloc(30);
    cabecera.writeUInt32LE(0x04034b50, 0); cabecera.writeUInt16LE(8, 8);
    cabecera.writeUInt32LE(crc32(datos), 14); cabecera.writeUInt32LE(comprimido.length, 18);
    cabecera.writeUInt32LE(datos.length, 22); cabecera.writeUInt16LE(n.length, 26);
    const indice = Buffer.alloc(46);
    indice.writeUInt32LE(0x02014b50, 0); indice.writeUInt16LE(8, 10);
    indice.writeUInt32LE(crc32(datos), 16); indice.writeUInt32LE(comprimido.length, 20);
    indice.writeUInt32LE(datos.length, 24); indice.writeUInt16LE(n.length, 28);
    indice.writeUInt32LE(desplazamiento, 42);
    locales.push(cabecera, n, comprimido); central.push(indice, n);
    desplazamiento += 30 + n.length + comprimido.length;
  }
  const dir = Buffer.concat(central), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10);
  fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, dir, fin]);
}
const r = (texto, negrita) => `<w:r>${negrita ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${texto}</w:t></w:r>`;
const p = (...runs) => `<w:p w:rsidR="00A1">${runs.join('')}</w:p>`;
const documento = (...parrafos) => `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="x"><w:body>${parrafos.join('')}<w:sectPr/></w:body></w:document>`;
const rechaza = (fn, codigo, fragmento) => assert.throws(fn, e => {
  assert.ok(e instanceof ErrorImportacion);
  assert.equal(e.codigo, codigo);
  if (fragmento) assert.match(e.message, fragmento);
  return true;
});

test('importa un DOCX y toma la opción en negrita como correcta', () => {
  const xml = documento(
    p(r('Historia &amp; geografía', true)), '<w:p/>',
    p(r('1. ¿Capital del Ecuador?')), p(r('A) '), r('Quito', true)), p(r('B) Lima')),
    p(r('2. Elige los números pares')), p(r('A) 2', true)), p(r('B) 3')), p(r('C) '), r('4', true)),
    p(r('3. El Cotopaxi es un volcán')), p(r('Respuesta: Verdadero')),
  );
  const archivo = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': xml });
  assert.equal(verificarArchivo('examen.docx', archivo), 'DOCX');
  const res = importarDocx(archivo);
  assert.equal(res.title, 'Historia & geografía');
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.questions.map(q => q.question.correct_answer), [{ option_id: 'o1' }, { option_ids: ['o1', 'o3'] }, { value: true }]);
  assert.ok(res.questions.every(q => Object.keys(q.errors).length === 0));
});

test('la negrita parcial o anulada no marca la opción', () => {
  const [a, b, c] = lineasDeDocumento(documento(
    p(r('A) Qui', true), r('to')),
    p('<w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t>B) Lima</w:t></w:r>'),
    p(r('C) Bogotá', true), '<w:r><w:tab/></w:r>'),
  ));
  assert.deepEqual([a.negrita, b.negrita, c.negrita], [false, false, true]);
  assert.equal(c.texto, 'C) Bogotá ');
});

test('decodifica entidades y une las piezas de un párrafo', () => {
  const [l] = lineasDeDocumento(documento(p(r('1. ¿5 &lt; 7?'), r(' &#241;and&#xFA;'))));
  assert.equal(l.texto, '1. ¿5 < 7? ñandú');
});

test('rechaza ZIP sin documento de Word, truncado o con DTD', () => {
  rechaza(() => importarDocx(zip({ 'hoja.xml': '<x/>' })), 'ARCHIVO_CORRUPTO', /word\/document\.xml/);
  const completo = zip({ 'word/document.xml': documento(p(r('1. Hola'))) });
  rechaza(() => importarDocx(completo.subarray(0, 40)), 'ARCHIVO_CORRUPTO', /índice ZIP/);
  const alterado = Buffer.from(completo); alterado[30 + 17 + 2] ^= 0xff; // byte del contenido comprimido
  rechaza(() => importarDocx(alterado), 'ARCHIVO_CORRUPTO');
  rechaza(() => importarDocx(zip({ 'word/document.xml': '<!DOCTYPE x [<!ENTITY a "b">]><w:document/>' })), 'ARCHIVO_CORRUPTO', /DTD/);
});

test('limita la descompresión ante una bomba ZIP', () => {
  const bomba = zip({ 'word/document.xml': Buffer.alloc(LIMITE_XML + 1024, ' ') });
  assert.ok(bomba.length < 100 * 1024);
  rechaza(() => importarDocx(bomba), 'DESCOMPRESION_EXCEDIDA');
  // Aunque el índice declare un tamaño pequeño, la descompresión se corta en el límite.
  const engañosa = zip({ 'word/document.xml': Buffer.alloc(4096, ' ') });
  engañosa.writeUInt32LE(10, engañosa.readUInt32LE(engañosa.length - 6) + 24);
  rechaza(() => leerEntradaZip(engañosa, 'word/document.xml', 1024), 'DESCOMPRESION_EXCEDIDA');
});
