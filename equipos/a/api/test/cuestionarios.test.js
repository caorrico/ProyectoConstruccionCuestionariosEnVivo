const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, randomUUID } = require('node:crypto');
const { buildApp } = require('../dist/app');
const { FirmadorJwt } = require('../dist/cuentas/jwt');
const { IdentidadM1 } = require('../dist/cuestionarios/identidad');

// M1 simulado con fetch (JWKS + consulta interna) y un pool en memoria que imita las sentencias de M2.
const id = n => `00000000-0000-4000-8000-00000000000${n}`;
const firmador = new FirmadorJwt(generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, 'http://m1', ['cuestionarios-a'], 900);
const cuentas = { [id(1)]: ['ACTIVA', 'DOCENTE'], [id(2)]: ['ACTIVA', 'DOCENTE'], [id(3)]: ['SUSPENDIDA', 'DOCENTE'], [id(4)]: ['ACTIVA', 'ADMINISTRADOR'] };
let m1Caido = false;
async function http(url, init) {
  if (m1Caido) throw new Error('ECONNREFUSED');
  if (url.endsWith('/api/v1/auth/jwks')) return Response.json(firmador.jwks());
  assert.equal(init.headers.authorization, 'Bearer token-de-servicio');
  const [status, rol] = cuentas[url.split('/').at(-2)] ?? [];
  return status ? Response.json({ status, roles: [rol] }) : new Response(null, { status: 404 });
}
const quizzes = [];
const preguntas = new Map(); // cuestionario_id → filas de preguntas
const versiones = [];
const nuevo = (dueno, titulo, copiado_de = null) =>
  quizzes[quizzes.push({ id: randomUUID(), propietario_id: dueno, titulo, estado: 'BORRADOR', copiado_de, actualizado_en: new Date() }) - 1];
// Cliente de las transacciones de PUT y de publicar: imita FOR UPDATE, UPDATE, DELETE e INSERT.
async function enTransaccion(sql, p = []) {
  if (sql.includes('FOR UPDATE')) return { rows: quizzes.filter(q => q.id === p[0] && q.propietario_id === p[1]) };
  if (sql.includes('FROM preguntas WHERE')) return { rows: preguntas.get(p[0]) ?? [] };
  if (sql.startsWith('UPDATE cuestionarios SET titulo')) quizzes.find(q => q.id === p[0]).titulo = p[1];
  if (sql.startsWith('UPDATE cuestionarios SET estado')) quizzes.find(q => q.id === p[0]).estado = 'PUBLICADO';
  if (sql.startsWith('INSERT INTO preguntas')) preguntas.set(p[0], JSON.parse(p[1]).map((q, i) => ({ id: randomUUID(), orden: i + 1,
    tipo: q.type, enunciado: q.prompt, tiempo_segundos: q.time_limit_seconds, datos: q.data, respuesta_correcta: q.correct_answer })));
  if (sql.startsWith('INSERT INTO versiones')) {
    const v = { id: randomUUID(), numero: versiones.filter(x => x.cuestionario_id === p[0]).length + 1, cuestionario_id: p[0],
      propietario_id: p[1], titulo: p[2], preguntas: JSON.parse(p[3]) };
    versiones.push(v);
    return { rows: [v] };
  }
  return { rows: [] };
}
async function query(sql, p = []) {
  if (sql.includes('FROM preguntas WHERE')) return { rows: preguntas.get(p[0]) ?? [] };
  const propio = quizzes.find(q => q.id === p[0] && q.propietario_id === p[1]);
  if (sql.startsWith('INSERT')) return { rows: [nuevo(p[0], p[1])] };
  if (sql.includes('($2::text IS NULL')) return { rows: quizzes.filter(q => q.propietario_id === p[0] && (!p[1] || q.estado === p[1])) };
  if (sql.startsWith('SELECT id, titulo')) return { rows: propio ? [propio] : [] };
  if (sql.startsWith('WITH o AS')) { // copiar a un borrador nuevo
    if (!propio) return { rows: [] };
    const copia = nuevo(p[1], `Copia de ${propio.titulo}`.slice(0, 120), propio.id);
    preguntas.set(copia.id, (preguntas.get(propio.id) ?? []).map(f => ({ ...f, id: randomUUID() })));
    return { rows: [copia] };
  }
  const [desde, hacia] = sql.includes('ARCHIVADO') ? ['PUBLICADO', 'ARCHIVADO'] : ['BORRADOR', null]; // WITH ... UPDATE | DELETE
  const hecho = propio?.estado === desde;
  if (hecho && hacia) propio.estado = hacia;
  else if (hecho) quizzes.splice(quizzes.indexOf(propio), 1);
  return { rows: propio ? [{ hecho }] : [] };
}
let app, base;
before(async () => {
  const identidad = new IdentidadM1('http://m1', 'token-de-servicio', 'http://m1', ['cuestionarios-a'], http);
  app = await buildApp('m2', { query, connect: async () => ({ query: enTransaccion, release() {} }) }, { enviar: async () => {} }, undefined, identidad);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
});
after(() => app.close());

const sesion = n => ({ cookie: `cv_acceso=${firmador.firmar({ sub: id(n), roles: [cuentas[id(n)][1]], sv: 1 })}; cv_csrf=abc`, 'x-csrf-token': 'abc' });
const pedir = (metodo, ruta, headers, body) => fetch(`${base}/api/v1/quizzes${ruta}`,
  { method: metodo, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });

test('RF-04: solo un docente con cuenta ACTIVA y CSRF gestiona cuestionarios; si M1 no responde, 503', async () => {
  assert.equal((await pedir('GET', '', {})).status, 401);
  assert.equal((await pedir('GET', '', { cookie: 'cv_acceso=a.b.c' })).status, 401, 'firma inválida');
  assert.equal((await pedir('POST', '', { ...sesion(1), 'x-csrf-token': 'otro' }, { title: 'X' })).status, 403);
  assert.equal((await pedir('GET', '', sesion(3))).status, 401, 'cuenta suspendida');
  assert.equal((await pedir('GET', '', sesion(4))).status, 403, 'administrador');
  m1Caido = true;
  assert.equal((await pedir('GET', '', sesion(1))).status, 503);
  m1Caido = false;
  assert.equal(quizzes.length, 0);
});

test('RF-04: crear, ver, listar y eliminar borradores propios; los ajenos responden 404', async () => {
  const creado = await (await pedir('POST', '', sesion(1), { title: '  Ciencias  ' })).json();
  assert.deepEqual([creado.title, creado.status], ['Ciencias', 'BORRADOR']);
  const ruta = `/${creado.quiz_id}`;
  const detalle = await (await pedir('GET', ruta, sesion(1))).json();
  assert.deepEqual([detalle.quiz_id, detalle.questions, detalle.validation.valid], [creado.quiz_id, [], false]);
  assert.deepEqual((await (await pedir('GET', '?status=BORRADOR', sesion(1))).json()).items, [creado]);
  assert.deepEqual((await (await pedir('GET', '?status=PUBLICADO', sesion(1))).json()).items, []);
  assert.deepEqual((await (await pedir('GET', '', sesion(2))).json()).items, []);
  assert.equal((await pedir('GET', ruta, sesion(2))).status, 404, 'GET ajeno');
  assert.equal((await pedir('DELETE', ruta, sesion(2))).status, 404, 'DELETE ajeno');
  quizzes[0].estado = 'PUBLICADO';
  assert.equal((await pedir('DELETE', ruta, sesion(1))).status, 409);
  quizzes[0].estado = 'BORRADOR';
  assert.equal((await pedir('DELETE', ruta, sesion(1))).status, 204);
  assert.equal(quizzes.length, 0);
});

test('RF-04: título obligatorio, estado válido e identificadores UUID', async () => {
  const res = await pedir('POST', '', sesion(1), { title: '   ' });
  assert.deepEqual([res.status, (await res.json()).errors], [400, { title: 'Escribe un título' }]);
  assert.equal((await pedir('POST', '', sesion(1), { title: 'x'.repeat(121) })).status, 400);
  assert.equal((await pedir('GET', '?status=OTRO', sesion(1))).status, 400);
  assert.equal((await pedir('GET', '/no-es-uuid', sesion(1))).status, 404);
});

test('RF-04/RF-06: PUT guarda borradores incompletos, devuelve errores por pregunta y rechaza lo que no cabe', async () => {
  const { quiz_id } = await (await pedir('POST', '', sesion(1), { title: 'Historia' })).json();
  const vf = { type: 'TRUE_FALSE', prompt: '¿Quito es la capital?', time_limit_seconds: 20, data: {}, correct_answer: { value: true } };
  const incompleta = { type: 'SINGLE_CHOICE', prompt: '', time_limit_seconds: 30, data: { options: [] }, correct_answer: {} };
  const res = await pedir('PUT', `/${quiz_id}`, sesion(1), { title: 'Historia 1', questions: [vf, incompleta] });
  const cuerpo = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual([cuerpo.title, cuerpo.questions[0]], ['Historia 1', vf]);
  assert.deepEqual(cuerpo.validation.questions.map(q => q.order), [2], 'solo la segunda tiene errores');
  assert.ok(cuerpo.validation.questions[0].errors.prompt);
  const mala = await pedir('PUT', `/${quiz_id}`, sesion(1), { title: 'H', questions: [{ ...vf, time_limit_seconds: 200 }] });
  assert.deepEqual([mala.status, Object.keys((await mala.json()).errors)], [400, ['questions.1']]);
  assert.equal((await pedir('PUT', `/${quiz_id}`, sesion(1), { title: 'H', questions: Array(51).fill(vf) })).status, 400);
  assert.equal((await pedir('PUT', `/${quiz_id}`, sesion(2), { title: 'H', questions: [] })).status, 404, 'ajeno');
  quizzes.find(q => q.id === quiz_id).estado = 'PUBLICADO';
  assert.equal((await pedir('PUT', `/${quiz_id}`, sesion(1), { title: 'H', questions: [] })).status, 409);
});

test('contrato v1: el catálogo de publicados es {items:[{quiz_id, title}]} solo del docente, también con Bearer', async () => {
  quizzes.splice(0, quizzes.length);
  const propio = nuevo(id(1), 'Catálogo propio');
  const ajeno = nuevo(id(2), 'Catálogo ajeno');
  nuevo(id(1), 'Borrador propio');
  propio.estado = ajeno.estado = 'PUBLICADO';
  const portador = n => ({ authorization: `Bearer ${firmador.firmar({ sub: id(n), roles: [cuentas[id(n)][1]], sv: 1 })}` });
  for (const headers of [sesion(1), portador(1)]) {
    const res = await pedir('GET', '?status=PUBLICADO', headers);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { items: [{ quiz_id: propio.id, title: 'Catálogo propio' }] });
  }
  assert.equal((await pedir('GET', '?status=PUBLICADO', { authorization: 'Bearer a.b.c' })).status, 401);
  assert.equal((await pedir('GET', '?status=PUBLICADO', portador(3))).status, 401, 'cuenta suspendida');
  // Con Bearer no hay cookie que un sitio ajeno pueda aprovechar, así que no se pide CSRF.
  const creado = await pedir('POST', '', portador(2), { title: 'Desde B' });
  assert.equal(creado.status, 201);
});

test('RF-04/RF-06: publicar crea una versión con el formato del snapshot solo si no hay errores; luego archivar y copiar', async () => {
  const { quiz_id } = await (await pedir('POST', '', sesion(1), { title: 'Geografía' })).json();
  const ruta = `/${quiz_id}`;
  const vf = { type: 'TRUE_FALSE', prompt: '¿Quito está en Ecuador?', time_limit_seconds: 20, data: {}, correct_answer: { value: true } };
  await pedir('PUT', ruta, sesion(1), { title: 'Geografía', questions: [vf, { ...vf, prompt: '' }] });
  const invalido = await pedir('POST', `${ruta}/publish`, sesion(1));
  const cuerpo = await invalido.json();
  assert.deepEqual([invalido.status, cuerpo.validation.questions.map(q => q.order)], [422, [2]]);
  assert.equal(versiones.length, 0, 'no se crea versión con errores');

  await pedir('PUT', ruta, sesion(1), { title: 'Geografía', questions: [vf] });
  assert.equal((await pedir('POST', `${ruta}/publish`, sesion(2))).status, 404, 'ajeno');
  const pub = await (await pedir('POST', `${ruta}/publish`, sesion(1))).json();
  assert.deepEqual([pub.status, pub.version, pub.version_id], ['PUBLICADO', 1, versiones[0].id]);
  const [q] = versiones[0].preguntas;
  assert.deepEqual(Object.keys(q).sort(), ['correct_answer', 'data', 'id', 'order', 'prompt', 'time_limit_seconds', 'type']);
  assert.deepEqual([q.order, q.prompt, versiones[0].propietario_id], [1, vf.prompt, id(1)]);
  assert.equal((await pedir('POST', `${ruta}/publish`, sesion(1))).status, 409, 'ya publicado');

  assert.equal((await pedir('POST', `${ruta}/archive`, sesion(2))).status, 404, 'ajeno');
  assert.equal((await (await pedir('POST', `${ruta}/archive`, sesion(1))).json()).status, 'ARCHIVADO');
  assert.equal((await pedir('POST', `${ruta}/archive`, sesion(1))).status, 409, 'ya archivado');

  assert.equal((await pedir('POST', `${ruta}/copy`, sesion(2))).status, 404, 'ajeno');
  const copia = await pedir('POST', `${ruta}/copy`, sesion(1));
  const nueva = await copia.json();
  assert.deepEqual([copia.status, nueva.title, nueva.status], [201, 'Copia de Geografía', 'BORRADOR']);
  const detalle = await (await pedir('GET', `/${nueva.quiz_id}`, sesion(1))).json();
  assert.deepEqual([detalle.questions, detalle.validation.valid], [[vf], true]);
});
