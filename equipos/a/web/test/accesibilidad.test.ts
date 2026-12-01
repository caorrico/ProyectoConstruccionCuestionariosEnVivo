import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import './jsx.ts';
import { nuevaPregunta, type Pregunta, type Tipo } from '../src/cuestionarios/modelo.ts';

// Se renderizan los componentes reales (sin navegador) y se revisa el HTML que reciben los lectores de pantalla.
const { EditorPregunta, EditorCuestionario } = await import('../src/cuestionarios/Editor.tsx');
const { ListaCuestionarios } = await import('../src/cuestionarios/Lista.tsx');
const { Mensaje } = await import('../src/cuentas/Pantallas.tsx');
const TIPOS: Tipo[] = ['SINGLE_CHOICE', 'TRUE_FALSE', 'MULTIPLE_CHOICE', 'MATCHING', 'SHORT_ANSWER'];
const nada = () => {};
const html = <P extends object>(c: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(c, props));
const pregunta = (p: Pregunta, errores?: Record<string, string>) =>
  html(EditorPregunta, { p, n: 3, errores, cambiar: nada, mover: nada, quitar: nada });

/** Controles sin nombre accesible: ni aria-label, ni <label for>, ni <label> que los envuelva. */
function sinNombre(h: string): string[] {
  return [...h.matchAll(/<(input|select|textarea)\b([^>]*)>/g)].filter(m => {
    if (/aria-label="[^"]+"/.test(m[2])) return false;
    const id = /\bid="([^"]+)"/.exec(m[2])?.[1];
    if (id && h.includes(`for="${id}"`)) return false;
    const antes = h.slice(0, m.index);
    return antes.lastIndexOf('<label') <= antes.lastIndexOf('</label>');
  }).map(m => m[0]);
}

test('WCAG 1.3.1 y 4.1.2: cada control del editor tiene nombre accesible en los cinco tipos', () => {
  for (const t of TIPOS) assert.deepEqual(sinNombre(pregunta(nuevaPregunta(t))), [], t);
  assert.deepEqual(sinNombre(html(ListaCuestionarios, {})), []);
});

test('cada grupo de opciones es un fieldset con legend y los radios comparten name', () => {
  for (const t of TIPOS) {
    const h = pregunta(nuevaPregunta(t));
    assert.equal((h.match(/<fieldset/g) ?? []).length, (h.match(/<legend/g) ?? []).length, t);
    const nombres = [...h.matchAll(/<input type="radio"[^>]*>/g)].map(m => /name="([^"]+)"/.exec(m[0])?.[1]);
    assert.ok(nombres.every(n => n && n === nombres[0]), `${t}: radios sin un mismo name`);
  }
});

test('los botones repetidos dicen a qué pregunta y fila se refieren', () => {
  const h = pregunta(nuevaPregunta('MATCHING'));
  for (const texto of ['Subir la pregunta 3', 'Bajar la pregunta 3', 'Eliminar la pregunta 3', 'Quitar fila 1', 'Quitar fila 3']) {
    assert.ok(h.includes(`aria-label="${texto}"`), texto);
  }
  assert.ok([...h.matchAll(/<button[^>]*>([^<]*)</g)].every(m => m[1].trim() !== ''), 'botón sin texto');
});

test('RF-06: los errores se anuncian con texto y quedan enlazados a la pregunta', () => {
  const h = pregunta(nuevaPregunta('SINGLE_CHOICE'), { correct_answer: 'Marca la opción correcta' });
  assert.match(h, /<legend>Pregunta 3: Opción única — con errores<\/legend>/);
  assert.match(h, /<fieldset class="pregunta" aria-describedby="p3-errores">/);
  assert.match(h, /<ul id="p3-errores" class="errores"><li class="error-campo">Marca la opción correcta<\/li>/);
  assert.doesNotMatch(pregunta(nuevaPregunta('SINGLE_CHOICE')), /aria-describedby|con errores/);
});

test('los avisos y la carga usan roles vivos y un prefijo de texto, no solo color', () => {
  assert.match(html(Mensaje, { aviso: { tipo: 'error', texto: 'x' } }), /role="alert"[^>]*><strong>Error: <\/strong>/);
  assert.match(html(Mensaje, { aviso: { tipo: 'exito', texto: 'x' } }), /role="status"[^>]*><strong>Listo: <\/strong>/);
  assert.match(html(EditorCuestionario, { id: 'x' }), /<p role="status">Cargando cuestionario…<\/p>/);
});

// WCAG 1.4.3 y 1.4.11: contraste de la paleta de la especificación, leída del CSS real.
const css = readFileSync(new URL('../src/estilos.css', import.meta.url), 'utf8');
const variables = new Map([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\b/gi)].map(m => [m[1], m[2]]));
const color = (v: string) => (v.startsWith('#') ? v : variables.get(v) ?? assert.fail(`falta --${v} en estilos.css`));
function luminancia(hex: string): number {
  const h = hex.length === 4 ? hex.replace(/\w/g, c => c + c) : hex;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(color(a)), luminancia(color(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test('el texto cumple contraste AA (4.5:1) sobre todos los fondos pastel', () => {
  const pares: [string, string][] = [
    ...['fondo', 'lavanda', 'menta', 'celeste', 'durazno', '#fff'].map(f => ['texto', f] as [string, string]),
    ['primario', '#fff'], ['primario', 'fondo'], ['primario', 'menta'], ['primario-texto', 'primario'],
    ['#a1281e', '#fff'], ['#a1281e', 'durazno'], ['#a1281e', 'menta'],
  ];
  for (const [t, f] of pares) assert.ok(contraste(t, f) >= 4.5, `${t} sobre ${f}: ${contraste(t, f).toFixed(2)}`);
});

test('bordes de campos y foco visible llegan a 3:1 (componentes de interfaz)', () => {
  for (const f of ['#fff', 'fondo']) assert.ok(contraste('#7a6f99', f) >= 3, `borde de campo sobre ${f}`);
  for (const f of ['fondo', 'menta', 'celeste', 'lavanda']) assert.ok(contraste('primario', f) >= 3, `foco sobre ${f}`);
});
