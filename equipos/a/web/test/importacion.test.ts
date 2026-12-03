import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import './jsx.ts';
import type { ResultadoImportacion } from '../src/cuestionarios/importacion.ts';
import { nuevaPregunta } from '../src/cuestionarios/modelo.ts';

// importacion.ts importa './modelo' sin extensión: se carga después de registrar el gancho de jsx.ts.
const { erroresGenerales, filasDe, motivoVistaPrevia, moverFila, revisarArchivo, tituloDe } = await import('../src/cuestionarios/importacion.ts');
const { VistaPrevia } = await import('../src/cuestionarios/Importar.tsx');

const vf = { ...nuevaPregunta('TRUE_FALSE'), prompt: '¿Quito es la capital?' };
const resultado = (errores: Record<string, string> = {}): ResultadoImportacion => ({
  file_name: 'banco.docx', file_type: 'DOCX', title: null, errors: [],
  questions: [
    { order: 1, line: 2, question: vf, errors: {} },
    { order: 2, line: 7, question: { ...vf, prompt: '¿Sin respuesta?' }, errors: errores },
  ],
});
const html = (r: ResultadoImportacion) => renderToStaticMarkup(createElement(VistaPrevia, { resultado: r, descartar: () => {} }));

test('revisión local: extensión, archivo vacío y límite de 5 MB', () => {
  assert.equal(revisarArchivo('banco.PDF', 1000), null);
  assert.match(revisarArchivo('banco.doc', 1000)!, /TXT, DOCX o PDF/);
  assert.match(revisarArchivo('sin-extension', 1000)!, /TXT, DOCX o PDF/);
  assert.match(revisarArchivo('banco.txt', 0)!, /vacío/);
  assert.match(revisarArchivo('banco.txt', 5 * 1048576 + 1)!, /5 MB/);
});

test('el título propuesto viene del archivo o de su nombre', () => {
  assert.equal(tituloDe(resultado()), 'banco');
  assert.equal(tituloDe({ ...resultado(), title: ' Historia del Ecuador ' }), 'Historia del Ecuador');
});

test('RF-06: Publicar se deshabilita con errores por pregunta o generales', () => {
  const filas = filasDe(resultado());
  assert.equal(motivoVistaPrevia('Banco', filas), null);
  const conError = filasDe(resultado({ correct_answer: 'Marca la respuesta con «*» o «Respuesta:»' }));
  assert.match(motivoVistaPrevia('Banco', conError)!, /errores/);
  assert.match(motivoVistaPrevia('', filas)!, /errores/);
  assert.match(erroresGenerales('Banco', [])[0], /al menos una/);
  assert.match(erroresGenerales('Banco', Array.from({ length: 52 }, () => filas[0]))[0], /Quita 2/);
});

test('editar una pregunta exige que el servidor la revise antes de publicar', () => {
  const [a, b] = filasDe(resultado());
  assert.match(motivoVistaPrevia('Banco', [a, { ...b, editada: true }])!, /Guarda/);
});

test('mover conserva los errores con su pregunta', () => {
  const filas = filasDe(resultado({ prompt: 'Falta el enunciado' }));
  const movidas = moverFila(filas, 1, -1);
  assert.deepEqual(movidas[0].errores, ['Falta el enunciado']);
  assert.equal(movidas[0].linea, 7);
  assert.equal(moverFila(filas, 0, -1), filas);
});

test('la vista previa muestra la línea de origen, los errores y el motivo en texto', () => {
  const h = html(resultado({ correct_answer: 'La pregunta no tiene respuesta marcada' }));
  assert.match(h, /viene de la línea 7 del archivo/);
  assert.match(h, /Pregunta 2: Verdadero o falso — con errores/);
  assert.match(h, /La pregunta no tiene respuesta marcada/);
  assert.match(h, /1 con errores/);
  assert.match(h, /<button[^>]*disabled=""[^>]*aria-describedby="motivo-publicar"[^>]*>Publicar<\/button>/);
  assert.match(h, /Publicar no está disponible: Corrige los errores/);
  assert.doesNotMatch(html(resultado()), /motivo-publicar/);
});
