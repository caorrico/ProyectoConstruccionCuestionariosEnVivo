import { isCorrect } from './grading';
import type { Question } from './snapshot';

type Item = { id: string; text: string };
type Obj = Record<string, unknown>;
function items(value: unknown): Item[] {
 return Array.isArray(value) ? value.map(x => x as Obj).filter(x => typeof x.id === 'string' && typeof x.text === 'string').map(x => ({ id: x.id as string, text: x.text as string })) : [];
}
function obj(value: unknown): Obj { return value && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {}; }

export interface Reveal {
 type: string;
 correctOptionIds?: string[];
 correctValue?: boolean;
 correctPairs?: { left: string; right: string }[];
 acceptedAnswers?: string[];
 distribution: { id: string; text: string; count: number; correct: boolean }[];
 answered: number;
 correct: number;
 participants: number;
}

/**
 * Builds what may be shown once the round has closed (RNF-06): the solution and how many chose each option.
 * Never call it for an open round.
 */
export function revealRound(q: Question, answers: unknown[], participants: number): Reveal {
 const correct = answers.filter(a => isCorrect(q, a)).length;
 const base = { type: q.type, answered: answers.length, correct, participants };
 const solution = obj(q.correct_answer);
 switch (q.type) {
  case 'SINGLE_CHOICE':
  case 'MULTIPLE_CHOICE': {
   const ids = q.type === 'SINGLE_CHOICE' ? [solution.option_id as string] : (solution.option_ids as string[]);
   const counts = new Map<string, number>();
   for (const a of answers) {
    const value = obj(a);
    const chosen = q.type === 'SINGLE_CHOICE' ? [value.option_id] : Array.isArray(value.option_ids) ? value.option_ids : [];
    for (const id of chosen) if (typeof id === 'string') counts.set(id, (counts.get(id) ?? 0) + 1);
   }
   return { ...base, correctOptionIds: ids, distribution: items(q.data.options).map(o => ({ ...o, count: counts.get(o.id) ?? 0, correct: ids.includes(o.id) })) };
  }
  case 'TRUE_FALSE': {
   const yes = answers.filter(a => obj(a).value === true).length, no = answers.filter(a => obj(a).value === false).length;
   return { ...base, correctValue: solution.value === true, distribution: [
    { id: 'true', text: 'Verdadero', count: yes, correct: solution.value === true },
    { id: 'false', text: 'Falso', count: no, correct: solution.value === false }] };
  }
  case 'MATCHING': {
   const left = items(q.data.left), right = items(q.data.right);
   const pairs = Array.isArray(solution.pairs) ? solution.pairs.map(obj) : [];
   return { ...base, distribution: [], correctPairs: pairs.map(p => ({ left: left.find(x => x.id === p.left_id)?.text ?? '', right: right.find(x => x.id === p.right_id)?.text ?? '' })) };
  }
  case 'SHORT_ANSWER':
   return { ...base, distribution: [], acceptedAnswers: (Array.isArray(solution.accepted_answers) ? solution.accepted_answers : []).filter((x): x is string => typeof x === 'string').slice(0, 5) };
  default:
   return { ...base, distribution: [] };
 }
}
