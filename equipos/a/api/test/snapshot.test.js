const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildApp } = require('../dist/app');
const { IdentidadM1 } = require('../dist/cuestionarios/identidad');

// Pool en memoria que imita la consulta del snapshot: une versiones con su cuestionario y
// devuelve la de mayor número si el cuestionario es del docente y está PUBLICADO.
const TOKEN = 'token-de-servicio-de-al-menos-32-caracteres';
const id = n => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const DOCENTE = id(1), OTRO = id(2);
const quizzes = [
  { id: id(10), propietario_id: DOCENTE, estado: 'PUBLICADO' },
  { id: id(11), propietario_id: DOCENTE, estado: 'BORRADOR' },
  { id: id(12), propietario_id: DOCENTE, estado: 'ARCHIVADO' },
];
const pregunta = (n, order, extra = {}) => ({ id: id(30 + n), order, prompt: `Pregunta ${n}`, time_limit_seconds: 20,
  type: 'TRUE_FALSE', data: {}, correct_answer: { value: n % 2 === 0 }, ...extra });
const versiones = [
  { id: id(20), numero: 1, cuestionario_id: id(10), propietario_id: DOCENTE, titulo: 'Versión vieja', preguntas: [pregunta(1, 1)] },
  { id: id(21), numero: 2, cuestionario_id: id(10), propietario_id: DOCENTE, titulo: 'Historia del Ecuador',
    preguntas: [pregunta(2, 2, { interno: 'no debe salir' }), pregunta(1, 1)] },
  { id: id(22), numero: 1, cuestionario_id: id(12), propietario_id: DOCENTE, titulo: 'Archivado', preguntas: [pregunta(1, 1)] },
];
const consultas = [];
async function query(sql, p = []) {
  consultas.push(sql);
  assert.match(sql, /FROM versiones_publicadas v JOIN cuestionarios c/);
  const q = quizzes.find(x => x.id === p[0] && x.propietario_id === p[1] && x.estado === 'PUBLICADO');
  const v = versiones.filter(x => q && x.cuestionario_id === q.id && x.propietario_id === p[1]).sort((a, b) => b.numero - a.numero);
  return { rows: v.slice(0, 1) };
}

let app, base, tokenAnterior;
before(async () => {
  tokenAnterior = process.env.SERVICE_TOKEN;
  process.env.SERVICE_TOKEN = TOKEN;
  const identidad = new IdentidadM1('http://m1', TOKEN, 'http://m1', ['cuestionarios-a'], async () => { throw new Error('sin M1'); });
  app = await buildApp('m2', { query, connect: async () => assert.fail('sin transacciones') }, { enviar: async () => {} }, undefined, identidad);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
});
after(async () => {
  await app.close();
  if (tokenAnterior === undefined) delete process.env.SERVICE_TOKEN; else process.env.SERVICE_TOKEN = tokenAnterior;
});

const pedir = (quiz, dueno, token = TOKEN) => fetch(
  `${base}/internal/v1/quizzes/${quiz}/published-snapshot${dueno === undefined ? '' : `?owner_id=${dueno}`}`,
  { headers: token ? { authorization: `Bearer ${token}` } : {} });

test('contrato v1: el snapshot exige la credencial de servicio y no consulta la base sin ella', async () => {
  assert.equal((await pedir(id(10), DOCENTE, null)).status, 401);
  assert.equal((await pedir(id(10), DOCENTE, 'token-equivocado-de-al-menos-32-caracteres')).status, 401);
  assert.equal(consultas.length, 0);
});

test('contrato v1: snapshot de la última versión publicada, solo con los campos del contrato', async () => {
  const r = await pedir(id(10), DOCENTE);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const s = await r.json();
  assert.deepEqual(Object.keys(s).sort(), ['owner_id', 'questions', 'quiz_id', 'title', 'version_id']);
  assert.deepEqual([s.quiz_id, s.version_id, s.owner_id, s.title], [id(10), id(21), DOCENTE, 'Historia del Ecuador']);
  assert.deepEqual(s.questions.map(q => [q.id, q.order]), [[id(31), 1], [id(32), 2]], 'ordenadas desde 1');
  for (const q of s.questions) {
    assert.deepEqual(Object.keys(q).sort(), ['correct_answer', 'data', 'id', 'order', 'prompt', 'time_limit_seconds', 'type']);
  }
  assert.deepEqual(s.questions[1], { id: id(32), order: 2, prompt: 'Pregunta 2', time_limit_seconds: 20, type: 'TRUE_FALSE', data: {}, correct_answer: { value: true } });
});

test('contrato v1: 404 si no está publicado, es de otro docente o los identificadores no son válidos', async () => {
  const casos = [
    [id(11), DOCENTE, 'borrador'], [id(12), DOCENTE, 'archivado'], [id(10), OTRO, 'otro docente'],
    [id(99), DOCENTE, 'inexistente'], ['no-es-uuid', DOCENTE, 'quiz_id inválido'],
    [id(10), 'x', 'owner_id inválido'], [id(10), undefined, 'sin owner_id'],
  ];
  for (const [quiz, dueno, caso] of casos) {
    const r = await pedir(quiz, dueno);
    assert.equal(r.status, 404, caso);
    assert.equal((await r.json()).message, 'No hay un cuestionario publicado de ese docente con ese identificador', caso);
  }
});
