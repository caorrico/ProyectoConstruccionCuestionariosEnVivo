// RF-05 / RN-06: evidencia de precisión del importador (≥ 95 %) sobre las 100 preguntas de
// `fixtures/importacion/corpus.json`. El corpus se escribe como lo haría un docente en TXT
// (tres estilos de numeración y de marca), en DOCX (negrita) y en PDF, en dos archivos de 50
// preguntas, y cada pregunta importada se compara completa con la esperada.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const corpus = require('./fixtures/importacion/corpus.json');
const { zip, pdf } = require('./fixtures/documentos');
const { verificarArchivo, importarTxt } = require('../dist/importacion/archivo');
const { importarDocx } = require('../dist/importacion/docx');
const { importarPdf } = require('../dist/importacion/pdf');

const LETRAS = 'ABCDEF';
const TITULO = 'Banco de preguntas de repaso';

// Líneas `{texto, negrita}` de un archivo. `marca`: «*» (TXT y PDF) o negrita (DOCX).
// Estilo 0: «1.», «A)», «*» al final; 1: «1)», «a.», línea «Respuesta: B»;
// 2: «Pregunta 1:», enunciado en dos líneas, «*» al inicio.
function escribir(preguntas, { estilos, negrita = false }) {
  const lineas = [{ texto: TITULO }];
  preguntas.forEach((q, i) => {
    const estilo = estilos ? i % 3 : 0, n = i + 1;
    let enunciado = [q.p];
    const corte = q.p.lastIndexOf(' ', 40);
    if (estilo === 2 && q.p.length > 50 && corte > 0) enunciado = [q.p.slice(0, corte), q.p.slice(corte + 1)];
    lineas.push({ texto: '' }, { texto: [`${n}. `, `${n}) `, `Pregunta ${n}: `][estilo] + enunciado[0] }, ...enunciado.slice(1).map(texto => ({ texto })));
    const opciones = q.t === 'V' ? (estilo === 1 ? [] : ['Verdadero', 'Falso']) : q.o ?? [];
    const correctas = q.t === 'V' ? [q.r ? 0 : 1] : q.r;
    opciones.forEach((texto, j) => {
      const ok = correctas.includes(j), letra = LETRAS[j];
      if (negrita) lineas.push({ texto: `${letra}) `, cuerpo: texto, negrita: ok });
      else if (estilo === 0) lineas.push({ texto: `${letra}) ${texto}${ok ? ' *' : ''}` });
      else if (estilo === 1) lineas.push({ texto: `${letra.toLowerCase()}. ${texto}` });
      else lineas.push({ texto: `${ok ? '*' : ''}${letra}) ${texto}` });
    });
    if (q.t === 'C') lineas.push({ texto: `Respuesta: ${q.r.join(' | ')}` });
    else if (q.t === 'V' && opciones.length === 0) lineas.push({ texto: `Respuesta: ${q.r ? 'Verdadero' : 'Falso'}` });
    else if (estilo === 1 && !negrita) lineas.push({ texto: `Respuesta: ${correctas.map(j => LETRAS[j]).join(' y ')}` });
    if (q.s) lineas.push({ texto: `Tiempo: ${q.s}${estilo === 1 ? ' s' : ''}` });
  });
  return lineas;
}

const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (texto, b) => texto ? `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(texto)}</w:t></w:r>` : '';
const FORMATOS = {
  TXT: { nombre: 'repaso.txt', crear: q => Buffer.from(escribir(q, { estilos: true }).map(l => l.texto).join('\r\n'), 'utf8'), importar: importarTxt },
  DOCX: {
    nombre: 'repaso.docx', importar: importarDocx,
    crear: q => zip({ 'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="x"><w:body>${escribir(q, { estilos: false, negrita: true })
      .map(l => `<w:p>${run(l.texto, false)}${run(l.cuerpo, l.negrita)}</w:p>`).join('')}</w:body></w:document>` }),
  },
  PDF: {
    nombre: 'repaso.pdf', importar: importarPdf,
    crear: q => {
      const lineas = escribir(q, { estilos: false }).map(l => l.texto).filter(Boolean), paginas = [];
      for (let i = 0; i < lineas.length; i += 45) paginas.push(lineas.slice(i, i + 45));
      return pdf(paginas);
    },
  },
};

function esperada(q) {
  const base = { prompt: q.p, time_limit_seconds: q.s ?? 20 };
  if (q.t === 'V') return { type: 'TRUE_FALSE', ...base, data: {}, correct_answer: { value: q.r } };
  if (q.t === 'C') return { type: 'SHORT_ANSWER', ...base, data: {}, correct_answer: { accepted_answers: q.r } };
  const data = { options: q.o.map((text, i) => ({ id: `o${i + 1}`, text })) };
  const ids = q.r.map(i => `o${i + 1}`);
  return q.t === 'M'
    ? { type: 'MULTIPLE_CHOICE', ...base, data, correct_answer: { option_ids: ids } }
    : { type: 'SINGLE_CHOICE', ...base, data, correct_answer: { option_id: ids[0] } };
}

test('el corpus tiene 100 preguntas de los cuatro tipos importables', () => {
  assert.equal(corpus.length, 100);
  assert.deepEqual([...new Set(corpus.map(q => q.t))].sort((a, b) => a.localeCompare(b)), ['C', 'M', 'S', 'V']);
});

for (const [formato, { nombre, crear, importar }] of Object.entries(FORMATOS)) {
  test(`precisión de importación ${formato} sobre 100 preguntas ≥ 95 %`, async t => {
    const fallos = [];
    for (const inicio of [0, 50]) {
      const parte = corpus.slice(inicio, inicio + 50), archivo = crear(parte);
      assert.equal(verificarArchivo(nombre, archivo), formato);
      const r = await importar(archivo);
      assert.equal(r.title, TITULO);
      assert.deepEqual(r.errors, []);
      assert.equal(r.questions.length, 50);
      r.questions.forEach(({ question, errors }, i) => {
        try {
          assert.deepEqual(question, esperada(parte[i]));
          assert.deepEqual(errors, {});
        } catch (e) { fallos.push(`#${inicio + i + 1}: ${e.message.split('\n')[0]}`); }
      });
    }
    const precision = (100 - fallos.length) / 100;
    t.diagnostic(`${formato}: ${100 - fallos.length}/100 correctas (${(precision * 100).toFixed(0)} %)`);
    fallos.forEach(f => t.diagnostic(f));
    assert.ok(precision >= 0.95, `precisión ${formato} ${precision}: ${fallos.join('; ')}`);
  });
}
