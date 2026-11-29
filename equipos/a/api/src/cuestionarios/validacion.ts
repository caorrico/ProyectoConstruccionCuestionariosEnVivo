// RN-05 y contrato v1: reglas de los cinco tipos de pregunta. Son funciones puras, sin
// dependencias de Nest ni de la base, para que las usen por igual el guardado, la
// publicación (RF-04, RF-06) y la importación (RF-05). Cada error se asocia a su campo.

export const TIPOS = ['SINGLE_CHOICE', 'TRUE_FALSE', 'MULTIPLE_CHOICE', 'MATCHING', 'SHORT_ANSWER'] as const;
export type Tipo = (typeof TIPOS)[number];
export const LIMITES = { preguntas: [1, 50], segundos: [5, 120], enunciado: 500, texto: 200, id: 64, respuesta: 120 } as const;

type Obj = Record<string, unknown>;
export type Errores = Record<string, string>;
export type ErroresCuestionario = { valid: boolean; errors: Errores; questions: { order: number; errors: Errores }[] };

const esObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const conTexto = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const unicos = (xs: string[]) => new Set(xs).size === xs.length;

// SHORT_ANSWER: espacios repetidos, mayúsculas y tildes vocálicas no cuentan; la ñ se conserva.
export function normalizarRespuesta(texto: string): string {
  return texto.normalize('NFD').replace(/([aeiou])[̀-ͯ]+/gi, '$1').normalize('NFC')
    .trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

// Opciones {id, text}: devuelve los ids válidos o null si la lista no sirve (error ya anotado).
function opciones(lista: unknown, min: number, max: number, campo: string, e: Errores): string[] | null {
  if (!Array.isArray(lista) || lista.length < min || lista.length > max) {
    e[campo] = `Debe tener entre ${min} y ${max} elementos`;
    return null;
  }
  for (const [i, o] of lista.entries()) {
    if (!esObj(o) || !conTexto(o.id) || o.id.length > LIMITES.id) e[`${campo}.${i}.id`] = 'Identificador no válido';
    else if (!conTexto(o.text)) e[`${campo}.${i}.text`] = 'Escribe el texto';
    else if (o.text.length > LIMITES.texto) e[`${campo}.${i}.text`] = `Admite hasta ${LIMITES.texto} caracteres`;
  }
  if (Object.keys(e).some(k => k.startsWith(`${campo}.`))) return null;
  const ids = lista.map(o => (o as Obj).id as string);
  if (!unicos(ids)) { e[campo] = 'Los identificadores se repiten'; return null; }
  const textos = lista.map(o => normalizarRespuesta((o as Obj).text as string));
  if (!unicos(textos)) { e[campo] = 'Hay textos repetidos'; return null; }
  return ids;
}

function respuesta(tipo: Tipo, datos: Obj, sol: Obj, e: Errores): void {
  const R = 'correct_answer';
  switch (tipo) {
    case 'SINGLE_CHOICE': {
      const ids = opciones(datos.options, 2, 4, 'data.options', e);
      if (ids && !(typeof sol.option_id === 'string' && ids.includes(sol.option_id))) e[R] = 'Marca la opción correcta';
      return;
    }
    case 'TRUE_FALSE':
      if (Object.keys(datos).length > 0) e.data = 'Verdadero o falso no lleva opciones';
      if (typeof sol.value !== 'boolean') e[R] = 'Indica si la afirmación es verdadera o falsa';
      return;
    case 'MULTIPLE_CHOICE': {
      const ids = opciones(datos.options, 3, 6, 'data.options', e);
      if (!ids) return;
      const marcadas = sol.option_ids;
      if (!Array.isArray(marcadas) || !marcadas.every(x => typeof x === 'string' && ids.includes(x))) e[R] = 'Marca opciones de la lista';
      else if (!unicos(marcadas)) e[R] = 'Una opción está marcada dos veces';
      else if (marcadas.length < 2) e[R] = 'Marca al menos dos opciones correctas';
      return;
    }
    case 'MATCHING': {
      const izq = opciones(datos.left, 2, 6, 'data.left', e);
      const der = opciones(datos.right, 2, 6, 'data.right', e);
      if (!izq || !der) return;
      if (izq.length !== der.length) { e.data = 'Las dos columnas deben tener la misma cantidad'; return; }
      const pares = sol.pairs;
      const bien = Array.isArray(pares) && pares.every(p => esObj(p) && izq.includes(p.left_id as string) && der.includes(p.right_id as string));
      if (!bien) { e[R] = 'Relaciona elementos de ambas columnas'; return; }
      const ls = pares.map(p => p.left_id as string), rs = pares.map(p => p.right_id as string);
      if (pares.length !== izq.length || !unicos(ls) || !unicos(rs)) e[R] = 'Cada elemento debe tener exactamente una pareja';
      return;
    }
    case 'SHORT_ANSWER': {
      if (Object.keys(datos).length > 0) e.data = 'La respuesta corta no lleva opciones';
      const ok = sol.accepted_answers;
      if (!Array.isArray(ok) || ok.length === 0 || ok.length > 10 || !ok.every(conTexto)) e[R] = 'Escribe entre 1 y 10 respuestas aceptadas';
      else if (ok.some(x => x.length > LIMITES.respuesta)) e[R] = `Cada respuesta admite hasta ${LIMITES.respuesta} caracteres`;
      else if (!unicos(ok.map(normalizarRespuesta))) e[R] = 'Hay respuestas aceptadas equivalentes';
    }
  }
}

export function validarPregunta(p: unknown): Errores {
  const e: Errores = {};
  if (!esObj(p)) return { question: 'La pregunta no tiene el formato esperado' };
  if (!TIPOS.includes(p.type as Tipo)) e.type = 'Tipo de pregunta no admitido';
  if (!conTexto(p.prompt)) e.prompt = 'Escribe el enunciado';
  else if (p.prompt.length > LIMITES.enunciado) e.prompt = `El enunciado admite hasta ${LIMITES.enunciado} caracteres`;
  const [min, max] = LIMITES.segundos;
  const s = p.time_limit_seconds;
  if (!Number.isInteger(s) || (s as number) < min || (s as number) > max) e.time_limit_seconds = `El tiempo debe ser un entero de ${min} a ${max} segundos`;
  if (!esObj(p.data)) e.data = 'Los datos de la pregunta deben ser un objeto';
  if (!esObj(p.correct_answer)) e.correct_answer = 'Falta la respuesta correcta';
  if (!e.type && !e.data && !e.correct_answer) respuesta(p.type as Tipo, p.data as Obj, p.correct_answer as Obj, e);
  return e;
}

// Validación completa para publicar: título, cantidad (1 a 50) y cada pregunta en su orden.
export function validarCuestionario(titulo: unknown, preguntas: unknown): ErroresCuestionario {
  const errors: Errores = {};
  if (!conTexto(titulo) || titulo.trim().length > 120) errors.title = 'El título es obligatorio y admite hasta 120 caracteres';
  const lista = Array.isArray(preguntas) ? preguntas : [];
  const [min, max] = LIMITES.preguntas;
  if (lista.length < min || lista.length > max) errors.questions = `El cuestionario debe tener entre ${min} y ${max} preguntas`;
  const questions = lista.map((p, i) => ({ order: i + 1, errors: validarPregunta(p) })).filter(q => Object.keys(q.errors).length > 0);
  return { valid: Object.keys(errors).length === 0 && questions.length === 0, errors, questions };
}
