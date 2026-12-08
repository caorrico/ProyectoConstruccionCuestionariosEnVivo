const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { mkdtempSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

// Carpeta temporal propia para comprobar que cada solicitud la deja vacía.
const raiz = mkdtempSync(join(tmpdir(), 'cv-prueba-carga-'));
process.env.IMPORT_TMP_DIR = raiz;
const { buildApp } = require('../dist/app');
const { FirmadorJwt } = require('../dist/cuentas/jwt');
const { IdentidadM1 } = require('../dist/cuestionarios/identidad');

const docente = '00000000-0000-4000-8000-000000000001';
const firmador = new FirmadorJwt(generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, 'http://m1', ['cuestionarios-a'], 900);
async function http(url) {
  if (url.endsWith('/api/v1/auth/jwks')) return Response.json(firmador.jwks());
  return Response.json({ status: 'ACTIVA', roles: ['DOCENTE'] });
}
let app, base;
before(async () => {
  const identidad = new IdentidadM1('http://m1', 'token', 'http://m1', ['cuestionarios-a'], http);
  const pool = { query: async () => ({ rows: [] }), connect: async () => { throw new Error('sin base'); } };
  app = await buildApp('m2', pool, { enviar: async () => {} }, undefined, identidad);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
});
after(async () => { await app.close(); rmSync(raiz, { recursive: true, force: true }); });

const sesion = { cookie: `cv_acceso=${firmador.firmar({ sub: docente, roles: ['DOCENTE'], sv: 1 })}; cv_csrf=abc`, 'x-csrf-token': 'abc' };
function subir(partes, headers = sesion) {
  const form = new FormData();
  for (const [campo, valor, nombre] of partes) {
    if (nombre) form.append(campo, new Blob([valor]), nombre);
    else form.append(campo, valor);
  }
  return fetch(`${base}/api/v1/quizzes/import`, { method: 'POST', headers, body: form });
}
const temporalesVacios = () => assert.deepEqual(readdirSync(raiz), [], 'quedaron archivos temporales');
const TXT = 'Repaso\n1. ¿Capital de Ecuador?\nA) Quito *\nB) Lima\n2. El agua hierve a 100 °C\nRespuesta: Verdadero\n';

test('RF-05: un TXT válido devuelve la vista previa y no deja temporales', async () => {
  const res = await subir([['file', TXT, 'repaso.txt']]);
  assert.equal(res.status, 200);
  const cuerpo = await res.json();
  assert.equal(cuerpo.file_type, 'TXT');
  assert.equal(cuerpo.title, 'Repaso');
  assert.deepEqual(cuerpo.questions.map(q => q.question.type), ['SINGLE_CHOICE', 'TRUE_FALSE']);
  assert.deepEqual(cuerpo.questions[0].question.correct_answer, { option_id: 'o1' });
  temporalesVacios();
});

test('RN-06: archivos rechazados responden con código y mensaje concretos y también se limpian', async () => {
  const casos = [
    [[['file', TXT, 'falso.pdf']], 422, 'TIPO_FALSO'],
    [[['file', Buffer.from('PK\u0003\u0004basura'), 'roto.docx']], 422, 'ARCHIVO_CORRUPTO'],
    [[['file', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]), 'foto.txt']], 422, 'TIPO_NO_ADMITIDO'],
    [[['file', 'hola', 'notas.odt']], 422, 'TIPO_NO_ADMITIDO'],
    [[['file', Buffer.alloc(5 * 1024 * 1024 + 10, 0x61), 'grande.txt']], 413, 'ARCHIVO_GRANDE'],
  ];
  for (const [partes, status, code] of casos) {
    const res = await subir(partes);
    const cuerpo = await res.json();
    assert.equal(res.status, status, partes[0][2]);
    assert.equal(cuerpo.code, code, partes[0][2]);
    assert.match(cuerpo.message, /[áéíóúñ«]|archivo|PDF/i);
    temporalesVacios();
  }
});

test('RF-05: formularios mal armados responden 400 en español sin dejar temporales', async () => {
  let res = await subir([['titulo', 'sin archivo']]);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, 'FORMULARIO_INVALIDO');
  res = await subir([['file', TXT, 'a.txt'], ['file', TXT, 'b.txt']]);
  assert.equal(res.status, 400, 'dos archivos');
  res = await subir([['otro', TXT, 'a.txt']]);
  assert.equal(res.status, 400, 'campo equivocado');
  res = await fetch(`${base}/api/v1/quizzes/import`, { method: 'POST', headers: sesion });
  assert.deepEqual([res.status, (await res.json()).code], [400, 'SIN_ARCHIVO']);
  temporalesVacios();
});

test('RF-04: sin sesión o sin CSRF no se acepta ni se escribe el archivo', async () => {
  assert.equal((await subir([['file', TXT, 'a.txt']], {})).status, 401);
  assert.equal((await subir([['file', TXT, 'a.txt']], { ...sesion, 'x-csrf-token': 'otro' })).status, 403);
  temporalesVacios();
});
