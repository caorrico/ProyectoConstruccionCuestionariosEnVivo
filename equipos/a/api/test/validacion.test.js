const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validarPregunta, validarCuestionario, normalizarRespuesta } = require('../dist/cuestionarios/validacion');

const op = (...textos) => textos.map((text, i) => ({ id: `o${i + 1}`, text }));
const base = (type, data, correct_answer) => ({ type, prompt: '¿Pregunta?', time_limit_seconds: 20, data, correct_answer });
const campos = p => Object.keys(validarPregunta(p)).sort();

test('SINGLE_CHOICE: 2 a 4 opciones y una correcta de la lista', () => {
  assert.deepEqual(campos(base('SINGLE_CHOICE', { options: op('A', 'B') }, { option_id: 'o2' })), []);
  assert.deepEqual(campos(base('SINGLE_CHOICE', { options: op('A') }, { option_id: 'o1' })), ['data.options']);
  assert.deepEqual(campos(base('SINGLE_CHOICE', { options: op('A', 'B', 'C', 'D', 'E') }, { option_id: 'o1' })), ['data.options']);
  assert.deepEqual(campos(base('SINGLE_CHOICE', { options: op('A', 'B') }, { option_id: 'o9' })), ['correct_answer']);
  assert.deepEqual(campos(base('SINGLE_CHOICE', { options: op('A', ' ') }, { option_id: 'o1' })), ['data.options.1.text']);
  assert.deepEqual(campos(base('SINGLE_CHOICE', { options: op('Sí', 'si') }, { option_id: 'o1' })), ['data.options']);
  const repetidos = [{ id: 'x', text: 'A' }, { id: 'x', text: 'B' }];
  assert.equal(validarPregunta(base('SINGLE_CHOICE', { options: repetidos }, { option_id: 'x' }))['data.options'], 'Los identificadores se repiten');
});

test('TRUE_FALSE: data vacío y valor booleano', () => {
  assert.deepEqual(campos(base('TRUE_FALSE', {}, { value: false })), []);
  assert.deepEqual(campos(base('TRUE_FALSE', {}, { value: 'true' })), ['correct_answer']);
  assert.deepEqual(campos(base('TRUE_FALSE', { options: [] }, { value: true })), ['data']);
});

test('MULTIPLE_CHOICE: 3 a 6 opciones y al menos dos correctas sin duplicados', () => {
  const data = { options: op('A', 'B', 'C', 'D') };
  assert.deepEqual(campos(base('MULTIPLE_CHOICE', data, { option_ids: ['o1', 'o3'] })), []);
  assert.deepEqual(campos(base('MULTIPLE_CHOICE', { options: op('A', 'B') }, { option_ids: ['o1', 'o2'] })), ['data.options']);
  const msj = ids => validarPregunta(base('MULTIPLE_CHOICE', data, { option_ids: ids })).correct_answer;
  assert.equal(msj(['o1']), 'Marca al menos dos opciones correctas');
  assert.equal(msj(['o1', 'o1']), 'Una opción está marcada dos veces');
  assert.equal(msj(['o1', 'o7']), 'Marca opciones de la lista');
});

test('MATCHING: columnas de 2 a 6, pares 1:1 que cubren todo', () => {
  const data = { left: op('Quito', 'Lima'), right: [{ id: 'r1', text: 'Ecuador' }, { id: 'r2', text: 'Perú' }] };
  const pares = (...p) => ({ pairs: p.map(([left_id, right_id]) => ({ left_id, right_id })) });
  assert.deepEqual(campos(base('MATCHING', data, pares(['o1', 'r1'], ['o2', 'r2']))), []);
  assert.deepEqual(campos(base('MATCHING', data, pares(['o1', 'r1']))), ['correct_answer']);
  assert.deepEqual(campos(base('MATCHING', data, pares(['o1', 'r1'], ['o2', 'r1']))), ['correct_answer']);
  assert.deepEqual(campos(base('MATCHING', data, pares(['o1', 'r1'], ['o2', 'zz']))), ['correct_answer']);
  const desigual = { left: data.left, right: [...data.right, { id: 'r3', text: 'Chile' }] };
  assert.deepEqual(campos(base('MATCHING', desigual, pares(['o1', 'r1'], ['o2', 'r2']))), ['data']);
});

test('SHORT_ANSWER: respuestas aceptadas no vacías ni equivalentes', () => {
  assert.deepEqual(campos(base('SHORT_ANSWER', {}, { accepted_answers: ['Ñandú', 'avestruz'] })), []);
  assert.deepEqual(campos(base('SHORT_ANSWER', {}, { accepted_answers: [] })), ['correct_answer']);
  assert.deepEqual(campos(base('SHORT_ANSWER', {}, { accepted_answers: ['  '] })), ['correct_answer']);
  assert.equal(validarPregunta(base('SHORT_ANSWER', {}, { accepted_answers: ['Canción', 'cancion'] })).correct_answer,
    'Hay respuestas aceptadas equivalentes');
});

test('normalizarRespuesta quita tildes vocálicas, espacios y mayúsculas, pero conserva la ñ', () => {
  assert.equal(normalizarRespuesta('  ÁRBOL   Pequeño '), 'arbol pequeño');
  assert.equal(normalizarRespuesta('Pingüino'), 'pinguino');
  assert.notEqual(normalizarRespuesta('año'), normalizarRespuesta('ano'));
});

test('campos comunes: tipo, enunciado y tiempo de 5 a 120 s', () => {
  assert.deepEqual(campos({ ...base('ESSAY', {}, {}) }), ['type']);
  assert.deepEqual(campos({ ...base('TRUE_FALSE', {}, { value: true }), prompt: '', time_limit_seconds: 4 }), ['prompt', 'time_limit_seconds']);
  assert.deepEqual(campos({ ...base('TRUE_FALSE', {}, { value: true }), time_limit_seconds: 120.5 }), ['time_limit_seconds']);
  assert.deepEqual(campos({ ...base('TRUE_FALSE', {}, { value: true }), time_limit_seconds: 120 }), []);
  assert.deepEqual(validarPregunta(null), { question: 'La pregunta no tiene el formato esperado' });
});

test('validarCuestionario exige título y de 1 a 50 preguntas, y reporta errores por orden', () => {
  const ok = base('TRUE_FALSE', {}, { value: true });
  assert.equal(validarCuestionario('Historia', [ok]).valid, true);
  assert.deepEqual(Object.keys(validarCuestionario(' ', []).errors).sort(), ['questions', 'title']);
  assert.ok(validarCuestionario('T', Array(51).fill(ok)).errors.questions);
  const r = validarCuestionario('T', [ok, { ...ok, prompt: '' }, ok]);
  assert.equal(r.valid, false);
  assert.deepEqual(r.questions, [{ order: 2, errors: { prompt: 'Escribe el enunciado' } }]);
});
