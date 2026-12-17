const { test } = require('node:test');
const assert = require('node:assert/strict');
const { LIMITE_BYTES, ErrorImportacion, detectarTipo, verificarArchivo, decodificarTexto, importarTxt } = require('../dist/importacion/archivo');

const TXT = 'Geografía\n1. ¿Capital del Ecuador?\nA) Quito *\nB) Lima\n';
const rechaza = (fn, codigo, fragmento) => assert.throws(fn, e => {
  assert.ok(e instanceof ErrorImportacion);
  assert.equal(e.codigo, codigo);
  if (fragmento) assert.match(e.message, fragmento);
  return true;
});

test('detecta el tipo real por la firma del contenido', () => {
  assert.equal(detectarTipo(Buffer.from('%PDF-1.7\n')), 'PDF');
  assert.equal(detectarTipo(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14])), 'DOCX');
  assert.equal(detectarTipo(Buffer.from(TXT)), 'TXT');
  rechaza(() => detectarTipo(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), 'TIPO_NO_ADMITIDO', /PNG/);
  rechaza(() => detectarTipo(Buffer.from([0x4d, 0x5a, 0x90, 0x00])), 'TIPO_NO_ADMITIDO', /ejecutable/);
  rechaza(() => detectarTipo(Buffer.alloc(0)), 'ARCHIVO_VACIO');
});

test('rechaza un tipo falso: extensión .txt con contenido PDF y al revés', () => {
  rechaza(() => verificarArchivo('preguntas.txt', Buffer.from('%PDF-1.4 ...')), 'TIPO_FALSO', /\.txt.*PDF/);
  rechaza(() => verificarArchivo('preguntas.pdf', Buffer.from(TXT)), 'TIPO_FALSO', /\.pdf.*TXT/);
  rechaza(() => verificarArchivo('preguntas.docx', Buffer.from(TXT)), 'TIPO_FALSO');
  assert.equal(verificarArchivo('Preguntas.TXT', Buffer.from(TXT)), 'TXT');
});

test('rechaza extensiones no admitidas y archivos de más de 5 MB', () => {
  rechaza(() => verificarArchivo('preguntas.exe', Buffer.from(TXT)), 'TIPO_NO_ADMITIDO', /\.exe/);
  rechaza(() => verificarArchivo('sin-extension', Buffer.from(TXT)), 'TIPO_NO_ADMITIDO', /ninguna/);
  assert.equal(verificarArchivo('justo.txt', Buffer.alloc(LIMITE_BYTES, 'a')), 'TXT');
  rechaza(() => verificarArchivo('grande.txt', Buffer.alloc(LIMITE_BYTES + 1, 'a')), 'ARCHIVO_GRANDE', /5 MB/);
});

test('rechaza binarios disfrazados de texto', () => {
  rechaza(() => verificarArchivo('raro.txt', Buffer.from([0x31, 0x2e, 0x20, 0x00, 0x01, 0x02])), 'ARCHIVO_CORRUPTO', /binarios/);
});

test('decodifica UTF-8 con BOM, UTF-16 y Windows-1252 conservando tildes y ñ', () => {
  assert.equal(decodificarTexto(Buffer.from('\uFEFFAñoñuevo', 'utf8')).replace(/^\uFEFF/, ''), 'Añoñuevo');
  assert.equal(decodificarTexto(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Canción', 'utf16le')])), 'Canción');
  assert.equal(decodificarTexto(Buffer.from([0x41, 0xf1, 0x6f, 0x20, 0xe1])), 'Año á');
});

test('importa un TXT completo con el analizador determinista', () => {
  const r = importarTxt(Buffer.from('\uFEFF' + TXT + '\r\n2. El Chimborazo está en Ecuador.\r\nRespuesta: Verdadero\r\n', 'utf8'));
  assert.equal(r.title, 'Geografía');
  assert.deepEqual(r.errors, []);
  assert.equal(r.questions.length, 2);
  assert.deepEqual(r.questions[0].question.correct_answer, { option_id: 'o1' });
  assert.deepEqual(r.questions[1].question, { type: 'TRUE_FALSE', prompt: 'El Chimborazo está en Ecuador.', time_limit_seconds: 20, data: {}, correct_answer: { value: true } });
  assert.ok(r.questions.every(q => Object.keys(q.errors).length === 0));
});
