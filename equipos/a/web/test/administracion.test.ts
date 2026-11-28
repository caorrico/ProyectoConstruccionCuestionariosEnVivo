import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCIONES, accionesPara, ESTADOS, fechaCorta } from '../src/cuentas/acciones.ts';

test('RN-03: el panel ofrece solo las transiciones que M1 acepta', () => {
  assert.deepEqual(accionesPara('PENDIENTE'), ['approve', 'reject']);
  assert.deepEqual(accionesPara('ACTIVA'), ['suspend']);
  assert.deepEqual(accionesPara('SUSPENDIDA'), ['reactivate']);
  assert.deepEqual(accionesPara('RECHAZADA'), []);
  assert.ok(!ESTADOS.some(e => (e.estado as string) === 'SIN_VERIFICAR'), 'las cuentas sin verificar no se listan');
});

test('RF-02: rechazar y suspender piden motivo, como exige M1', () => {
  const conMotivo = Object.entries(ACCIONES).filter(([, a]) => a.pideMotivo).map(([k]) => k);
  assert.deepEqual(conMotivo, ['reject', 'suspend']);
});

test('muestra la fecha de solicitud en la zona horaria de Ecuador', () => {
  assert.match(fechaCorta('2026-11-02T03:00:00Z'), /^1 nov\.? 2026$/);
});
