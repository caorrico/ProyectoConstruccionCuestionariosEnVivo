// Estado del editor con el formato del contrato v1. Las reglas completas (RN-05) las valida M2
// al guardar; aquí solo se arma cada tipo y se respetan los límites de opciones al agregar o quitar.
export type Tipo = 'SINGLE_CHOICE' | 'TRUE_FALSE' | 'MULTIPLE_CHOICE' | 'MATCHING' | 'SHORT_ANSWER';
export type Opcion = { id: string; text: string };
export type Lista = 'options' | 'left' | 'right';
export interface Pregunta {
  type: Tipo;
  prompt: string;
  time_limit_seconds: number;
  data: Partial<Record<Lista, Opcion[]>>;
  correct_answer: { option_id?: string; option_ids?: string[]; value?: boolean; accepted_answers?: string[]; pairs?: { left_id: string; right_id: string }[] };
}

export const NOMBRES: Record<Tipo, string> = {
  SINGLE_CHOICE: 'Opción única', TRUE_FALSE: 'Verdadero o falso', MULTIPLE_CHOICE: 'Opción múltiple',
  MATCHING: 'Emparejar', SHORT_ANSWER: 'Respuesta corta',
};
export const ESTADOS: Record<string, string> = { BORRADOR: 'Borrador', PUBLICADO: 'Publicado', ARCHIVADO: 'Archivado' };
export const LIMITE_OPCIONES: Partial<Record<Tipo, [number, number]>> = { SINGLE_CHOICE: [2, 4], MULTIPLE_CHOICE: [3, 6], MATCHING: [2, 6] };

// Ids opacos y estables: no dependen de la posición, así reordenar no cambia la respuesta.
let contador = 0;
export const nuevoId = (prefijo: string) => `${prefijo}-${Date.now().toString(36)}${(contador++).toString(36)}`;
const vacias = (n: number, prefijo: string) => Array.from({ length: n }, () => ({ id: nuevoId(prefijo), text: '' }));

/** Pregunta vacía del tipo pedido; al cambiar de tipo conserva enunciado y tiempo. */
export function nuevaPregunta(type: Tipo, base?: Pick<Pregunta, 'prompt' | 'time_limit_seconds'>): Pregunta {
  const comun = { type, prompt: base?.prompt ?? '', time_limit_seconds: base?.time_limit_seconds ?? 20 };
  switch (type) {
    case 'SINGLE_CHOICE': return { ...comun, data: { options: vacias(4, 'op') }, correct_answer: {} };
    case 'MULTIPLE_CHOICE': return { ...comun, data: { options: vacias(4, 'op') }, correct_answer: { option_ids: [] } };
    case 'MATCHING': return { ...comun, data: { left: vacias(3, 'iz'), right: vacias(3, 'de') }, correct_answer: { pairs: [] } };
    case 'TRUE_FALSE': return { ...comun, data: {}, correct_answer: { value: true } };
    case 'SHORT_ANSWER': return { ...comun, data: {}, correct_answer: { accepted_answers: [''] } };
  }
}

/** Agrega una opción (o un par en MATCHING) si no se supera el máximo del tipo. */
export function agregarOpcion(p: Pregunta): Pregunta {
  const [, max] = LIMITE_OPCIONES[p.type] ?? [0, 0];
  if (p.type === 'MATCHING') {
    if ((p.data.left?.length ?? 0) >= max) return p;
    return { ...p, data: { left: [...(p.data.left ?? []), ...vacias(1, 'iz')], right: [...(p.data.right ?? []), ...vacias(1, 'de')] } };
  }
  if ((p.data.options?.length ?? 0) >= max) return p;
  return { ...p, data: { options: [...(p.data.options ?? []), ...vacias(1, 'op')] } };
}

/** Quita la opción de la fila indicada y la retira también de la respuesta correcta. */
export function quitarFila(p: Pregunta, fila: number): Pregunta {
  const [min] = LIMITE_OPCIONES[p.type] ?? [0, 0];
  const listas: Lista[] = p.type === 'MATCHING' ? ['left', 'right'] : ['options'];
  if ((p.data[listas[0]]?.length ?? 0) <= min) return p;
  const quitado = p.data.options?.[fila]?.id;
  const data = Object.fromEntries(listas.map(l => [l, (p.data[l] ?? []).filter((_, i) => i !== fila)]));
  const r = { ...p.correct_answer };
  if (r.option_id === quitado) delete r.option_id;
  if (r.option_ids) r.option_ids = r.option_ids.filter(id => id !== quitado);
  return { ...p, data, correct_answer: r };
}

/** Cuerpo para M2: en MATCHING cada fila es un par (izquierda i ↔ derecha i) y se quitan respuestas vacías. */
export function paraGuardar(p: Pregunta): Pregunta {
  if (p.type === 'MATCHING') {
    const der = p.data.right ?? [];
    return { ...p, correct_answer: { pairs: (p.data.left ?? []).map((l, i) => ({ left_id: l.id, right_id: der[i]?.id })) } };
  }
  if (p.type === 'SHORT_ANSWER') {
    return { ...p, correct_answer: { accepted_answers: (p.correct_answer.accepted_answers ?? []).map(a => a.trim()).filter(Boolean) } };
  }
  return p;
}

/** RF-06: Publicar solo se habilita con un borrador guardado y sin errores; el motivo se muestra como texto. */
export function motivoSinPublicar(estado: string, valido: boolean, sinGuardar: boolean): string | null {
  if (estado !== 'BORRADOR') return 'Solo se publican borradores.';
  if (sinGuardar) return 'Guarda los cambios antes de publicar.';
  if (!valido) return 'Corrige los errores marcados antes de publicar.';
  return null;
}
