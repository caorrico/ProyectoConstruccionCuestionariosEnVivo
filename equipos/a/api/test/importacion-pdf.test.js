const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ErrorImportacion, verificarArchivo } = require('../dist/importacion/archivo');
const { MAX_PAGINAS, lineasDeItems, importarPdf } = require('../dist/importacion/pdf');
const { pdf } = require('./fixtures/documentos');

const rechaza = (promesa, codigo, fragmento) => assert.rejects(promesa, e => {
  assert.ok(e instanceof ErrorImportacion, String(e));
  assert.equal(e.codigo, codigo);
  if (fragmento) assert.match(e.message, fragmento);
  return true;
});

test('importa un PDF con texto en varias páginas, con tildes y ñ', async () => {
  const b = pdf([
    ['Repaso de español', '1. ¿Cuál es la capital del Ecuador?', 'A) Guayaquil', 'B) Quito *', 'C) Cuenca', 'Tiempo: 30'],
    ['2. El sol es una estrella.', 'Respuesta: Verdadero', '3. Escribe la letra que sigue a la n', 'Respuesta: ñ'],
  ]);
  assert.equal(verificarArchivo('repaso.pdf', b), 'PDF');
  const r = await importarPdf(b);
  assert.equal(r.title, 'Repaso de español');
  assert.deepEqual(r.errors, []);
  assert.equal(r.questions.length, 3);
  const [p1, p2, p3] = r.questions.map(q => q.question);
  assert.equal(p1.type, 'SINGLE_CHOICE');
  assert.equal(p1.prompt, '¿Cuál es la capital del Ecuador?');
  assert.equal(p1.time_limit_seconds, 30);
  assert.deepEqual(p1.correct_answer, { option_id: 'o2' });
  assert.deepEqual([p2.type, p2.correct_answer], ['TRUE_FALSE', { value: true }]);
  assert.deepEqual([p3.type, p3.correct_answer], ['SHORT_ANSWER', { accepted_answers: ['ñ'] }]);
  assert.ok(r.questions.every(q => Object.keys(q.errors).length === 0));
});

test('rechaza un PDF escaneado, sin texto seleccionable', async () => {
  await rechaza(importarPdf(pdf([null, null])), 'PDF_ESCANEADO', /escaneado/);
  // Una línea suelta en un documento de dos páginas tampoco basta.
  await rechaza(importarPdf(pdf([['p. 1'], null])), 'PDF_ESCANEADO');
});

test('rechaza PDF dañados con un mensaje concreto', async () => {
  await rechaza(importarPdf(Buffer.from('%PDF-1.7\nesto no es un PDF\n')), 'ARCHIVO_CORRUPTO', /PDF/);
  const truncado = pdf([['1. Pregunta', 'Respuesta: Verdadero']]);
  await rechaza(importarPdf(truncado.subarray(0, 40)), 'ARCHIVO_CORRUPTO', /dañado/);
});

test('limita la cantidad de páginas', async () => {
  const paginas = Array.from({ length: MAX_PAGINAS + 1 }, (_, i) => [`Página ${i + 1} con texto suficiente`]);
  await rechaza(importarPdf(pdf(paginas)), 'ARCHIVO_GRANDE', new RegExp(`${MAX_PAGINAS + 1} páginas`));
});

test('ignora las acciones JavaScript del documento', async () => {
  // Una página con acción de apertura en JavaScript: solo se lee el texto.
  const b = pdf([['1. Dos más dos es cuatro', 'Respuesta: V']], { extra: "/AA << /O << /S /JavaScript /JS (app.alert\\('hola'\\)) >> >>" });
  const r = await importarPdf(b);
  assert.deepEqual(r.questions.map(q => q.question.correct_answer), [{ value: true }]);
});

test('une fragmentos por línea y separa los que están a distinta altura', () => {
  const item = (str, x, y, width, hasEOL = false) => ({ str, transform: [12, 0, 0, 12, x, y], width, height: 12, hasEOL });
  assert.deepEqual(lineasDeItems([
    item('1.', 50, 700, 10), item('Pregunta', 70, 700, 50),
    item('A)', 50, 686, 12), item(' Uno', 62, 686, 20, true),
    item('B) Dos', 50, 672, 30),
  ]), ['1. Pregunta', 'A) Uno', 'B) Dos']);
});
