import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, leerCookie, tokenDeEnlace } from '../src/api.ts';

test('muestra los errores por campo que devuelve M1 (RN-01, RN-02)', () => {
  const r = interpretar(400, { message: 'Revisa los datos enviados', errors: { correo: 'El correo debe ser institucional (@espe.edu.ec)', x: 3 } });
  assert.equal(r.ok, false);
  assert.equal(r.mensaje, 'Revisa los datos enviados');
  assert.deepEqual(r.errores, { correo: 'El correo debe ser institucional (@espe.edu.ec)' });
});

test('conserva el motivo de rechazo del inicio de sesión y del bloqueo (RN-04)', () => {
  assert.match(interpretar(429, { message: 'Cuenta bloqueada por 5 intentos fallidos' }).mensaje, /bloqueada/);
  assert.match(interpretar(403, { message: 'Tu cuenta espera aprobación' }).mensaje, /aprobación/);
  assert.match(interpretar(502, null).mensaje, /Inténtalo de nuevo/);
  assert.deepEqual(interpretar(200, { roles: ['DOCENTE'] }).datos, { roles: ['DOCENTE'] });
});

test('solo acepta tokens de enlace bien formados', () => {
  assert.equal(tokenDeEnlace(`?token=${'a'.repeat(43)}`), 'a'.repeat(43));
  assert.equal(tokenDeEnlace('?token=corto'), null);
  assert.equal(tokenDeEnlace(''), null);
});

test('lee la cookie CSRF exacta para el doble envío', () => {
  assert.equal(leerCookie('cv_csrf', 'a=1; cv_csrf=ab=c'), 'ab=c');
  assert.equal(leerCookie('cv_csrf', 'x_cv_csrf=1'), undefined);
});
