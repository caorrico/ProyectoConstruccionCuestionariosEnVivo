const {test}=require('node:test'); const assert=require('node:assert/strict'); const {validCsrf}=require('../dist/csrf');
const csrf='a'.repeat(43),origin='https://juego.example';
test('valida doble envío y origen configurado sin aceptar cookies ambiguas',()=>{
 assert.equal(validCsrf(`cv_acceso=token; cv_csrf=${csrf}`,csrf,origin,origin),true);
 for(const args of [
  [undefined,csrf,origin,origin],[`cv_csrf=${csrf}`,undefined,origin,origin],[`cv_csrf=${csrf}`,csrf,undefined,origin],
  [`cv_csrf=${csrf}`,csrf,'https://atacante.example',origin],[`cv_csrf=${csrf}`,csrf,origin,undefined],
  [`cv_csrf=${csrf}; cv_csrf=${csrf}`,csrf,origin,origin],[`cv_csrf=${csrf}`,'b'.repeat(43),origin,origin],
  ['cv_csrf=corta','corta',origin,origin],[`cv_csrf=${csrf}`,csrf,origin,'https://juego.example/ruta'],
  [`cv_csrf=${csrf}`,csrf,'null',origin]
 ]) assert.equal(validCsrf(...args),false);
});
