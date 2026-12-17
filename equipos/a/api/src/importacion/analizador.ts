// RF-05 / RN-06: analizador determinista de preguntas en texto, sin IA. Recibe líneas ya
// extraídas (TXT, DOCX o PDF) y produce preguntas en el formato del contrato v1, con los
// errores de cada una para la vista previa editable (RF-06). Formato admitido:
//   1. Enunciado (o «1)», «Pregunta 1:»); puede seguir en las líneas siguientes.
//   A) Opción   (A–F, con «)» o «.»); la correcta se marca con «*» o en negrita (DOCX).
//   Respuesta: B   (o «A, C», «Verdadero», o el texto de una respuesta corta; «|» separa varias).
//   Tiempo: 30     (opcional, en segundos; por defecto 20).
import { LIMITES, validarPregunta, type Errores } from '../cuestionarios/validacion';

export type Linea = { texto: string; negrita?: boolean };
export type PreguntaImportada = {
  type: string; prompt: string; time_limit_seconds: number;
  data: Record<string, unknown>; correct_answer: Record<string, unknown>;
};
export type ResultadoImportacion = {
  title: string | null;
  errors: string[];
  questions: { order: number; line: number; question: PreguntaImportada; errors: Errores }[];
};

const INICIO = /^\s*(?:pregunta\s+)?(\d{1,3})\s*[.):-]\s*(.*)$/i;
const OPCION = /^\s*(\*)?\s*([A-F])\s*[.)]\s+(\*)?\s*(.*?)\s*(\*)?\s*$/i;
const RESPUESTA = /^\s*respuestas?\s*(?:correctas?)?\s*:\s*(.*)$/i;
const TIEMPO = /^\s*tiempo\s*:\s*(\d{1,4})\s*(?:s|seg(?:undos)?)?\.?\s*$/i;
const LETRAS = /^[A-F](?:\s*(?:,|;|y)\s*[A-F])*$/i;
const TIEMPO_POR_DEFECTO = 20;

type Opcion = { letra: string; texto: string; marcada: boolean };
type Bloque = { linea: number; numero: number; enunciado: string[]; opciones: Opcion[]; respuesta: string | null; tiempo: number | null; avisos: Errores };

const quitarTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function booleano(s: string): boolean | null {
  const v = quitarTildes(s).replace(/\.$/, '');
  if (['verdadero', 'v', 'cierto', 'true'].includes(v)) return true;
  if (['falso', 'f', 'false'].includes(v)) return false;
  return null;
}

// Compara dos listas de letras sin importar el orden ni las repeticiones.
function mismasLetras(a: string[], b: string[]): boolean {
  const ordenar = (xs: string[]) => [...new Set(xs)].sort((x, y) => x.localeCompare(y)).join();
  return ordenar(a) === ordenar(b);
}

export function analizarTexto(texto: string): ResultadoImportacion {
  return analizarLineas(texto.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map(t => ({ texto: t })));
}

export function analizarLineas(lineas: Linea[]): ResultadoImportacion {
  const bloques: Bloque[] = [];
  const preambulo: string[] = [];
  lineas.forEach(({ texto, negrita }, i) => {
    const t = texto.replace(/\s+/g, ' ').trim();
    if (!t) return;
    const actual = bloques.at(-1);
    const inicio = INICIO.exec(t);
    if (inicio) {
      bloques.push({ linea: i + 1, numero: Number(inicio[1]), enunciado: inicio[2] ? [inicio[2]] : [], opciones: [], respuesta: null, tiempo: null, avisos: {} });
      return;
    }
    if (!actual) { preambulo.push(t); return; }
    const respuesta = RESPUESTA.exec(t), tiempo = TIEMPO.exec(t), opcion = OPCION.exec(t);
    if (respuesta) actual.respuesta = respuesta[1].trim();
    else if (tiempo) actual.tiempo = Number(tiempo[1]);
    else if (opcion) actual.opciones.push({ letra: opcion[2].toUpperCase(), texto: opcion[4], marcada: Boolean(opcion[1] || opcion[3] || opcion[5] || negrita) });
    else if (actual.opciones.length === 0) actual.enunciado.push(t);
    else actual.avisos[`line.${i + 1}`] = `Línea ${i + 1} no reconocida después de las opciones: «${t.slice(0, 60)}»`;
  });

  const errors: string[] = [];
  const [min, max] = LIMITES.preguntas;
  if (bloques.length < min) errors.push('No se encontraron preguntas numeradas («1.», «2.», …)');
  if (bloques.length > max) errors.push(`El archivo tiene ${bloques.length} preguntas; se admiten hasta ${max}`);
  const questions = bloques.slice(0, max).map((b, i) => {
    const question = construir(b);
    return { order: i + 1, line: b.linea, question, errors: { ...validarPregunta(question), ...b.avisos } };
  });
  return { title: preambulo[0]?.slice(0, 120) ?? null, errors, questions };
}

function construir(b: Bloque): PreguntaImportada {
  const e = b.avisos;
  const prompt = b.enunciado.join(' ');
  const time_limit_seconds = b.tiempo ?? TIEMPO_POR_DEFECTO;
  const base = { prompt, time_limit_seconds };
  const ops = b.opciones;

  if (ops.length === 0) {
    if (b.respuesta === null || b.respuesta === '') {
      e.correct_answer = 'Sin opciones, agrega «Respuesta: Verdadero», «Respuesta: Falso» o el texto de la respuesta corta';
      return { type: 'SHORT_ANSWER', ...base, data: {}, correct_answer: {} };
    }
    const valor = booleano(b.respuesta);
    if (valor !== null) return { type: 'TRUE_FALSE', ...base, data: {}, correct_answer: { value: valor } };
    const accepted_answers = b.respuesta.split('|').map(s => s.trim()).filter(Boolean);
    return { type: 'SHORT_ANSWER', ...base, data: {}, correct_answer: { accepted_answers } };
  }

  const letras = ops.map(o => o.letra);
  if (new Set(letras).size !== letras.length) e['data.options'] = 'Hay letras de opción repetidas';
  const options = ops.map((o, i) => ({ id: `o${i + 1}`, text: o.texto }));
  const idDe = (letra: string) => options[letras.indexOf(letra)]?.id;

  let marcadas = ops.filter(o => o.marcada).map(o => o.letra);
  if (ops.length > 1 && marcadas.length === ops.length) {
    marcadas = [];
    e.correct_answer = 'Todas las opciones están marcadas; deja marcada solo la correcta';
  }
  if (b.respuesta !== null) {
    const valor = booleano(b.respuesta);
    const indicadas = LETRAS.test(b.respuesta)
      ? b.respuesta.toUpperCase().split(/\s*(?:,|;|Y)\s*/)
      : valor !== null && ops.length === 2 ? ops.filter(o => booleano(o.texto) === valor).map(o => o.letra) : null;
    if (!indicadas || indicadas.some(l => !letras.includes(l))) e.correct_answer = `«Respuesta: ${b.respuesta}» no corresponde a ninguna opción`;
    else if (marcadas.length > 0 && !mismasLetras(indicadas, marcadas)) e.correct_answer = 'La línea «Respuesta:» no coincide con la opción marcada';
    else marcadas = indicadas;
  }
  if (marcadas.length === 0 && !e.correct_answer) e.correct_answer = 'Marca la respuesta con «*», negrita o una línea «Respuesta: B»';

  // Dos opciones «Verdadero» y «Falso» se importan como TRUE_FALSE.
  const valores = ops.map(o => booleano(o.texto));
  const vf = ops.length === 2 && valores.includes(true) && valores.includes(false);
  if (vf) {
    const elegida = ops.find(o => o.letra === marcadas[0]);
    return { type: 'TRUE_FALSE', ...base, data: {}, correct_answer: marcadas.length === 1 && elegida ? { value: booleano(elegida.texto) } : {} };
  }
  if (marcadas.length >= 2) return { type: 'MULTIPLE_CHOICE', ...base, data: { options }, correct_answer: { option_ids: marcadas.map(idDe) } };
  return { type: 'SINGLE_CHOICE', ...base, data: { options }, correct_answer: marcadas.length ? { option_id: idDe(marcadas[0]) } : {} };
}
