import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolverRuta, RUTA_INICIAL } from '../src/rutas.ts';

test('reconoce las secciones de cuentas y cuestionarios', () => {
  assert.deepEqual(resolverRuta('/cuentas/ingresar'), { seccion: 'cuentas', pagina: 'ingresar' });
  assert.deepEqual(resolverRuta('/cuentas/verificar'), { seccion: 'cuentas', pagina: 'verificar' });
  assert.deepEqual(resolverRuta('/cuestionarios/'), { seccion: 'cuestionarios', pagina: 'inicio' });
});

test('rechaza rutas ajenas al equipo A o mal formadas', () => {
  assert.equal(resolverRuta('/'), null);
  assert.equal(resolverRuta('/partidas/nueva'), null);
  assert.equal(resolverRuta('/cuentas/a/b'), null);
  assert.equal(resolverRuta('/cuentas/Ingresar%20'), null);
});

test('la ruta inicial es válida', () => {
  assert.notEqual(resolverRuta(RUTA_INICIAL), null);
});
