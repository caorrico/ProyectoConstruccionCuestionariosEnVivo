const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analizarTexto, analizarLineas } = require('../dist/importacion/analizador');

const una = texto => {
  const r = analizarTexto(texto);
  assert.equal(r.questions.length, 1, JSON.stringify(r));
  return r.questions[0];
};

test('opción única marcada con «*» y título tomado del preámbulo', () => {
  const r = analizarTexto('﻿Historia del Ecuador\r\n\r\n1. ¿En qué año se fundó Quito?\r\nA) 1534 *\r\nB) 1600\r\nC) 1822\r\n');
  assert.equal(r.title, 'Historia del Ecuador');
  assert.deepEqual(r.errors, []);
  const q = r.questions[0];
  assert.deepEqual(q.errors, {});
  assert.equal(q.line, 3);
  assert.deepEqual(q.question, {
    type: 'SINGLE_CHOICE', prompt: '¿En qué año se fundó Quito?', time_limit_seconds: 20,
    data: { options: [{ id: 'o1', text: '1534' }, { id: 'o2', text: '1600' }, { id: 'o3', text: '1822' }] },
    correct_answer: { option_id: 'o1' },
  });
});

test('«Respuesta: B», «*» antes de la letra, enunciado en varias líneas y tiempo', () => {
  const q = una('Pregunta 1: La capital\n  del Azuay es\na. Loja\nb. Cuenca\nRespuesta: b\nTiempo: 45 s');
  assert.equal(q.question.prompt, 'La capital del Azuay es');
  assert.equal(q.question.time_limit_seconds, 45);
  assert.deepEqual(q.question.correct_answer, { option_id: 'o2' });
  assert.equal(una('1) Elige\n*A) Sí\nB) No').question.correct_answer.option_id, 'o1');
});

test('varias correctas → MULTIPLE_CHOICE; «Respuesta: A y C» equivale a marcarlas', () => {
  const marcadas = una('1. Números primos\nA) 2*\nB) 4\nC) 5*\nD) 9');
  assert.equal(marcadas.question.type, 'MULTIPLE_CHOICE');
  assert.deepEqual(marcadas.question.correct_answer, { option_ids: ['o1', 'o3'] });
  const linea = una('1. Números primos\nA) 2\nB) 4\nC) 5\nD) 9\nRespuesta: A y C');
  assert.deepEqual(linea.question, marcadas.question);
  assert.deepEqual(linea.errors, {});
});

test('verdadero/falso con opciones o con «Respuesta:», y respuesta corta', () => {
  assert.deepEqual(una('1. El agua hierve a 100 °C\nA) Verdadero *\nB) Falso').question.correct_answer, { value: true });
  const vf = una('1. Quito está en la costa\nRespuesta: falso');
  assert.equal(vf.question.type, 'TRUE_FALSE');
  assert.deepEqual(vf.question.correct_answer, { value: false });
  const corta = una('1. Capital de Ecuador\nRespuesta: Quito | San Francisco de Quito');
  assert.equal(corta.question.type, 'SHORT_ANSWER');
  assert.deepEqual(corta.question.correct_answer, { accepted_answers: ['Quito', 'San Francisco de Quito'] });
  assert.deepEqual(corta.errors, {});
});

test('negrita (DOCX) marca la correcta; todas en negrita es un error', () => {
  const lineas = [{ texto: '1. Color del cielo' }, { texto: 'A) Verde' }, { texto: 'B) Azul', negrita: true }];
  assert.deepEqual(analizarLineas(lineas).questions[0].question.correct_answer, { option_id: 'o2' });
  const todas = analizarLineas([{ texto: '1. X', negrita: true }, { texto: 'A) Uno', negrita: true }, { texto: 'B) Dos', negrita: true }]);
  assert.match(todas.questions[0].errors.correct_answer, /Todas las opciones/);
});

test('errores por pregunta: sin respuesta, respuesta en conflicto, letra inexistente, línea suelta', () => {
  const r = analizarTexto([
    '1. Sin marca', 'A) Uno', 'B) Dos',
    '2. Conflicto', 'A) Uno *', 'B) Dos', 'Respuesta: B',
    '3. Fuera de rango', 'A) Uno', 'B) Dos', 'Respuesta: E',
    '4. Suelta', 'A) Uno *', 'B) Dos', 'texto perdido',
    '5. Tiempo largo', 'Respuesta: sí', 'Tiempo: 300',
  ].join('\n'));
  const [sin, conflicto, rango, suelta, tiempo] = r.questions.map(q => q.errors);
  assert.match(sin.correct_answer, /Marca la respuesta/);
  assert.match(conflicto.correct_answer, /no coincide/);
  assert.match(rango.correct_answer, /no corresponde/);
  assert.match(suelta['line.15'], /no reconocida/);
  assert.ok(tiempo.time_limit_seconds);
  assert.deepEqual(r.questions.map(q => q.order), [1, 2, 3, 4, 5]);
});

test('límites de 1 a 50 preguntas (RN-06)', () => {
  assert.match(analizarTexto('Solo un título\nsin preguntas').errors[0], /No se encontraron/);
  const muchas = Array.from({ length: 51 }, (_, i) => `${i + 1}. P${i + 1}\nRespuesta: V`).join('\n');
  const r = analizarTexto(muchas);
  assert.match(r.errors[0], /51 preguntas/);
  assert.equal(r.questions.length, 50);
});

test('es determinista: la misma entrada da el mismo resultado', () => {
  const texto = '1. A\nA) x*\nB) y\n2. B\nRespuesta: falso';
  assert.deepEqual(analizarTexto(texto), analizarTexto(texto));
});
