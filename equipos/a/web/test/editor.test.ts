import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agregarOpcion, motivoSinPublicar, nuevaPregunta, paraGuardar, quitarFila } from '../src/cuestionarios/modelo.ts';
import { idCuestionario, resolverRuta } from '../src/rutas.ts';

test('cada tipo nace con la forma del contrato v1', () => {
  assert.equal(nuevaPregunta('SINGLE_CHOICE').data.options?.length, 4);
  assert.deepEqual(nuevaPregunta('TRUE_FALSE').data, {});
  assert.deepEqual(nuevaPregunta('SHORT_ANSWER').correct_answer, { accepted_answers: [''] });
  const m = nuevaPregunta('MATCHING');
  assert.equal(m.data.left?.length, m.data.right?.length);
});

test('al cambiar de tipo se conservan enunciado y tiempo', () => {
  const q = nuevaPregunta('TRUE_FALSE', { prompt: '¿El agua hierve a 100 °C?', time_limit_seconds: 45 });
  assert.equal(q.prompt, '¿El agua hierve a 100 °C?');
  assert.equal(q.time_limit_seconds, 45);
});

test('los ids de opciones son únicos y no dependen de la posición', () => {
  const ids = nuevaPregunta('MULTIPLE_CHOICE').data.options!.map(o => o.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('agregar respeta el máximo de cada tipo', () => {
  let p = nuevaPregunta('SINGLE_CHOICE');
  p = agregarOpcion(p);
  assert.equal(p.data.options?.length, 4);
  let m = nuevaPregunta('MATCHING');
  for (let i = 0; i < 5; i++) m = agregarOpcion(m);
  assert.equal(m.data.left?.length, 6);
  assert.equal(m.data.right?.length, 6);
});

test('quitar respeta el mínimo y retira la opción de la respuesta', () => {
  const base = nuevaPregunta('MULTIPLE_CHOICE');
  const [a, b] = base.data.options!;
  const p = quitarFila({ ...base, correct_answer: { option_ids: [a.id, b.id] } }, 0);
  assert.deepEqual(p.correct_answer.option_ids, [b.id]);
  assert.equal(quitarFila(p, 0).data.options?.length, 3, 'no baja de 3 opciones');
  const s = nuevaPregunta('SINGLE_CHOICE');
  const sinCorrecta = quitarFila({ ...s, correct_answer: { option_id: s.data.options![1].id } }, 1);
  assert.equal(sinCorrecta.correct_answer.option_id, undefined);
});

test('MATCHING guarda una pareja por fila y SHORT_ANSWER descarta respuestas vacías', () => {
  const m = nuevaPregunta('MATCHING');
  const pares = paraGuardar(m).correct_answer.pairs!;
  assert.deepEqual(pares, m.data.left!.map((l, i) => ({ left_id: l.id, right_id: m.data.right![i].id })));
  const s = { ...nuevaPregunta('SHORT_ANSWER'), correct_answer: { accepted_answers: [' Quito ', '', '  '] } };
  assert.deepEqual(paraGuardar(s).correct_answer, { accepted_answers: ['Quito'] });
});

test('RF-06: Publicar se deshabilita con errores, cambios sin guardar o fuera de borrador', () => {
  assert.equal(motivoSinPublicar('BORRADOR', true, false), null);
  assert.match(motivoSinPublicar('BORRADOR', false, false)!, /errores/);
  assert.match(motivoSinPublicar('BORRADOR', true, true)!, /Guarda/);
  assert.match(motivoSinPublicar('PUBLICADO', true, false)!, /borradores/);
});

test('la ruta del editor exige un UUID', () => {
  const id = '3f2b8c1e-0a4d-4e7b-9c1f-2d3e4f5a6b7c';
  assert.equal(idCuestionario(resolverRuta(`/cuestionarios/${id}`)!), id);
  assert.equal(idCuestionario(resolverRuta('/cuestionarios')!), null);
  assert.equal(idCuestionario(resolverRuta(`/cuentas/${id}`)!), null);
});
