const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, randomUUID } = require('node:crypto');
const path = require('node:path');
const { buildApp } = require('../dist/app');
const { FirmadorJwt } = require('../dist/cuentas/jwt');
const { IdentidadM1 } = require('../dist/cuestionarios/identidad');

// Pruebas de contrato v1 del catálogo y del snapshot: el cuestionario de referencia de
// equipos/a/test/fixtures se crea, guarda y publica por la API de M2, y luego se consume como B.
const fx = require(path.join(__dirname, '../../test/fixtures/cuestionarios-v1.json'));
const DOCENTE = fx.docente_id, OTRO = fx.otro_docente_id;

// Réplica de validateSnapshot (equipos/b/src/snapshot.ts): si A deja de cumplir algo que B exige,
// esta función falla aquí antes de fallar en la integración real.
const UUID_B = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function validarComoB(s, quizId, ownerId) {
  const no = motivo => assert.fail(`B rechazaría el snapshot: ${motivo}`);
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : no('se esperaba un objeto'));
  const texto = v => (typeof v === 'string' && v.trim() && v.length <= 10000 ? v : no('texto vacío o largo'));
  const unico = l => new Set(l).size === l.length;
  const lista = (v, min, max) => {
    if (!Array.isArray(v) || v.length < min || v.length > max) no('cantidad de opciones');
    const ids = v.map(x => { texto(obj(x).text); return texto(x.id); });
    return unico(ids) ? ids : no('ids de opción repetidos');
  };
  obj(s); texto(s.version_id); texto(s.title);
  if (s.quiz_id !== quizId || s.owner_id !== ownerId || !UUID_B.test(s.version_id)) no('identificadores');
  if (!Array.isArray(s.questions) || s.questions.length === 0) no('sin preguntas');
  for (const q of s.questions) {
    if (!UUID_B.test(q.id) || !Number.isInteger(q.order) || q.order < 1) no(`id u order de ${q.id}`);
    if (!Number.isInteger(q.time_limit_seconds) || q.time_limit_seconds < 1 || q.time_limit_seconds > 3600) no('tiempo');
    texto(q.prompt);
    const data = obj(q.data), r = obj(q.correct_answer);
    switch (q.type) {
      case 'SINGLE_CHOICE': if (!lista(data.options, 2, 4).includes(r.option_id)) no('option_id'); break;
      case 'TRUE_FALSE': if (typeof r.value !== 'boolean') no('value'); break;
      case 'MULTIPLE_CHOICE': {
        const ops = lista(data.options, 3, 6);
        if (!Array.isArray(r.option_ids) || r.option_ids.length < 2 || !unico(r.option_ids) || !r.option_ids.every(x => ops.includes(x))) no('option_ids');
        break;
      }
      case 'MATCHING': {
        const izq = lista(data.left, 2, 6), der = lista(data.right, 2, 6);
        if (izq.length !== der.length || !Array.isArray(r.pairs) || r.pairs.length !== izq.length) no('pares');
        const ls = r.pairs.map(p => obj(p).left_id), rs = r.pairs.map(p => p.right_id);
        if (!unico(ls) || !unico(rs) || !ls.every(x => izq.includes(x)) || !rs.every(x => der.includes(x))) no('pares 1:1');
        break;
      }
      case 'SHORT_ANSWER':
        if (!Array.isArray(r.accepted_answers) || !r.accepted_answers.length || !r.accepted_answers.every(x => typeof x === 'string' && x.trim())) no('accepted_answers');
        break;
      default: no(`tipo ${q.type}`);
    }
  }
  const orden = [...s.questions].sort((a, b) => a.order - b.order);
  if (!unico(orden.map(q => q.id)) || orden.some((q, i) => q.order !== i + 1)) no('order debe ir de 1 a n sin huecos');
}

// M1 simulado (JWKS y acceso interno) y una base en memoria que responde a las sentencias de M2.
const firmador = new FirmadorJwt(generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, 'http://m1', ['cuestionarios-a'], 900);
async function http(url) {
  if (url.endsWith('/api/v1/auth/jwks')) return Response.json(firmador.jwks());
  return Response.json({ status: 'ACTIVA', roles: ['DOCENTE'] });
}
const quizzes = [], preguntas = new Map(), versiones = [];
async function query(sql, p = []) {
  const propio = quizzes.find(q => q.id === p[0] && q.propietario_id === p[1]);
  if (sql.startsWith('INSERT INTO cuestionarios')) {
    const q = { id: randomUUID(), propietario_id: p[0], titulo: p[1], estado: 'BORRADOR', actualizado_en: new Date() };
    quizzes.push(q);
    return { rows: [q] };
  }
  if (sql.includes('FROM versiones_publicadas v JOIN')) {
    const v = propio?.estado === 'PUBLICADO' ? versiones.filter(x => x.cuestionario_id === p[0] && x.propietario_id === p[1]) : [];
    return { rows: v.sort((a, b) => b.numero - a.numero).slice(0, 1) };
  }
  if (sql.includes('FROM preguntas WHERE')) return { rows: preguntas.get(p[0]) ?? [] };
  if (sql.includes('($2::text IS NULL')) return { rows: quizzes.filter(q => q.propietario_id === p[0] && (!p[1] || q.estado === p[1])) };
  if (sql.includes('FOR UPDATE') || sql.startsWith('SELECT id, titulo')) return { rows: propio ? [propio] : [] };
  if (sql.startsWith('INSERT INTO preguntas')) {
    preguntas.set(p[0], JSON.parse(p[1]).map((q, i) => ({ id: randomUUID(), orden: i + 1, tipo: q.type, enunciado: q.prompt,
      tiempo_segundos: q.time_limit_seconds, datos: q.data, respuesta_correcta: q.correct_answer })));
  }
  if (sql.startsWith('INSERT INTO versiones')) {
    const v = { id: randomUUID(), numero: versiones.filter(x => x.cuestionario_id === p[0]).length + 1, cuestionario_id: p[0],
      propietario_id: p[1], titulo: p[2], preguntas: JSON.parse(p[3]) };
    versiones.push(v);
    return { rows: [v] };
  }
  if (sql.startsWith("UPDATE cuestionarios SET estado = 'PUBLICADO'")) quizzes.find(q => q.id === p[0]).estado = 'PUBLICADO';
  if (sql.startsWith('WITH c AS') && sql.includes("'ARCHIVADO'")) {
    const hecho = propio?.estado === 'PUBLICADO';
    if (hecho) propio.estado = 'ARCHIVADO';
    return { rows: propio ? [{ hecho }] : [] };
  }
  return { rows: [] };
}

let app, base, tokenAnterior;
before(async () => {
  tokenAnterior = process.env.SERVICE_TOKEN;
  process.env.SERVICE_TOKEN = fx.token_servicio;
  const identidad = new IdentidadM1('http://m1', fx.token_servicio, 'http://m1', ['cuestionarios-a'], http);
  app = await buildApp('m2', { query, connect: async () => ({ query, release() {} }) }, { enviar: async () => {} }, undefined, identidad);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
});
after(async () => {
  await app.close();
  if (tokenAnterior === undefined) delete process.env.SERVICE_TOKEN; else process.env.SERVICE_TOKEN = tokenAnterior;
});

// B llama al catálogo con el JWT del docente en Bearer y al snapshot con el token de servicio.
const bearer = sub => ({ authorization: `Bearer ${firmador.firmar({ sub, roles: ['DOCENTE'], sv: 1 })}` });
const api = (metodo, ruta, sub, body) => fetch(`${base}/api/v1/quizzes${ruta}`,
  { method: metodo, headers: { 'content-type': 'application/json', ...bearer(sub) }, body: body && JSON.stringify(body) });
const catalogo = async sub => (await api('GET', '?status=PUBLICADO', sub)).json();
const snapshot = (quiz, dueno, token = fx.token_servicio) =>
  fetch(`${base}/internal/v1/quizzes/${quiz}/published-snapshot?owner_id=${dueno}`, { headers: { authorization: `Bearer ${token}` } });

let quizId;
test('contrato v1: el cuestionario de referencia se publica y aparece en el catálogo con la forma exacta', async () => {
  ({ quiz_id: quizId } = await (await api('POST', '', DOCENTE, { title: fx.titulo })).json());
  assert.deepEqual(await catalogo(DOCENTE), { items: [] }, 'un borrador no está en el catálogo');
  assert.equal((await snapshot(quizId, DOCENTE)).status, 404, 'un borrador no tiene snapshot');
  assert.equal((await api('PUT', `/${quizId}`, DOCENTE, { title: fx.titulo, questions: fx.preguntas })).status, 200);
  assert.equal((await api('POST', `/${quizId}/publish`, DOCENTE)).status, 200);

  // Misma forma que el simulador de B (equipos/b/simulator/server.js): {items:[{quiz_id, title}]}.
  assert.deepEqual(await catalogo(DOCENTE), { items: [{ quiz_id: quizId, title: fx.titulo }] });
  assert.deepEqual(await catalogo(OTRO), { items: [] }, 'cada docente ve solo los suyos');
});

test('contrato v1: el snapshot del publicado pasa la validación de B y conserva las cinco preguntas', async () => {
  const res = await snapshot(quizId, DOCENTE);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  const s = await res.json();
  validarComoB(s, quizId, DOCENTE);
  assert.deepEqual(Object.keys(s).sort(), ['owner_id', 'questions', 'quiz_id', 'title', 'version_id']);
  assert.equal(s.title, fx.titulo);
  assert.deepEqual(s.questions.map(q => q.order), [1, 2, 3, 4, 5]);
  // Los ids de opción son opacos y estables: llegan a B tal como los guardó el editor.
  s.questions.forEach((q, i) => {
    const { type, prompt, time_limit_seconds, data, correct_answer } = fx.preguntas[i];
    assert.deepEqual({ type: q.type, prompt: q.prompt, time_limit_seconds: q.time_limit_seconds, data: q.data, correct_answer: q.correct_answer },
      { type, prompt, time_limit_seconds, data, correct_answer }, `pregunta ${i + 1}`);
  });
});

test('contrato v1: 401 con credencial inválida y 404 para otro docente o tras archivar', async () => {
  assert.equal((await snapshot(quizId, DOCENTE, 'token-equivocado-del-contrato-v1-equipo-a')).status, 401);
  assert.equal((await snapshot(quizId, OTRO)).status, 404);
  assert.equal((await snapshot(randomUUID(), DOCENTE)).status, 404);
  assert.equal((await api('POST', `/${quizId}/archive`, DOCENTE)).status, 200);
  assert.deepEqual(await catalogo(DOCENTE), { items: [] }, 'un archivado sale del catálogo');
  assert.equal((await snapshot(quizId, DOCENTE)).status, 404, 'un archivado ya no inicia partidas');
  assert.equal(versiones.length, 1, 'la versión publicada se conserva para partidas históricas');
});
