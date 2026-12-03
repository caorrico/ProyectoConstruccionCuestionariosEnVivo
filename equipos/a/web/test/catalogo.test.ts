import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import './jsx.ts';
import { enlacePartida } from '../src/rutas.ts';

const { Catalogo } = await import('../src/cuestionarios/Lista.tsx');
const QUIZ = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('contrato v1: el enlace va a /partidas/nueva?quiz_id=<UUID> con base configurable', () => {
  assert.equal(enlacePartida(QUIZ, ''), `/partidas/nueva?quiz_id=${QUIZ}`);
  assert.equal(enlacePartida(QUIZ, 'https://partidas.espe.edu.ec/'), `https://partidas.espe.edu.ec/partidas/nueva?quiz_id=${QUIZ}`);
  assert.equal(enlacePartida(QUIZ, 'http://localhost:3200/base'), `http://localhost:3200/base/partidas/nueva?quiz_id=${QUIZ}`);
});

test('una base que no es http(s) se ignora y el identificador se codifica', () => {
  assert.equal(enlacePartida(QUIZ, 'javascript:alert(1)'), `/partidas/nueva?quiz_id=${QUIZ}`);
  assert.equal(enlacePartida(QUIZ, '//otro.sitio'), `/partidas/nueva?quiz_id=${QUIZ}`);
  assert.equal(enlacePartida('a&b=c', ''), '/partidas/nueva?quiz_id=a%26b%3Dc');
});

test('el catálogo enlaza cada publicado con un nombre accesible propio', () => {
  const h = renderToStaticMarkup(createElement(Catalogo, { items: [{ quiz_id: QUIZ, title: 'Historia' }] }));
  assert.match(h, new RegExp(`href="/partidas/nueva\\?quiz_id=${QUIZ}"`));
  assert.match(h, /aria-label="Crear partida con «Historia»"/);
  assert.match(h, /Estado: Publicado/, 'el estado se indica también con texto');
  const vacio = renderToStaticMarkup(createElement(Catalogo, { items: [] }));
  assert.match(vacio, /Publica un cuestionario/);
  assert.doesNotMatch(vacio, /href=/);
});
