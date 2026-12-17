import type { Question } from './snapshot';

type RecordValue=Record<string,unknown>;
function object(value:unknown):RecordValue { return value && typeof value==='object' && !Array.isArray(value) ? value as RecordValue : {}; }
function stringArray(value:unknown):string[] | null {
 if(!Array.isArray(value) || !value.every(x=>typeof x==='string')) return null;
 if(new Set(value).size!==value.length) return null;
 return value;
}
function sameSet(a:string[]|null,b:string[]|null):boolean {
 return !!a && !!b && a.length===b.length && a.every(x=>b.includes(x));
}
/** Fold case, whitespace and acute accents on vowels; retain ñ and other marks. */
export function normalizeShortAnswer(text:string):string {
 return text.trim().replace(/\s+/gu,' ').toLocaleLowerCase('es').normalize('NFD')
  .replace(/([aeiou])\u0301/gu,'$1').normalize('NFC');
}
function matchingPairs(value:unknown):string[]|null {
 if(!Array.isArray(value)) return null;
 const pairs=value.map(object);
 if(pairs.some(p=>typeof p.left_id!=='string'||typeof p.right_id!=='string')) return null;
 const left=pairs.map(p=>p.left_id as string),right=pairs.map(p=>p.right_id as string);
 if(new Set(left).size!==left.length||new Set(right).size!==right.length) return null;
 return pairs.map(p=>JSON.stringify([p.left_id,p.right_id]));
}
export function isCorrect(q:Question,raw:unknown):boolean {
 const answer=object(raw),correct=q.correct_answer;
 switch(q.type) {
  case 'SINGLE_CHOICE': return typeof answer.option_id==='string' && answer.option_id===correct.option_id;
  case 'TRUE_FALSE': return typeof answer.value==='boolean' && answer.value===correct.value;
  case 'MULTIPLE_CHOICE': return sameSet(stringArray(answer.option_ids),stringArray(correct.option_ids));
  case 'MATCHING': return sameSet(matchingPairs(answer.pairs),matchingPairs(correct.pairs));
  case 'SHORT_ANSWER': return typeof answer.text==='string' && Array.isArray(correct.accepted_answers) && correct.accepted_answers.some(x=>typeof x==='string' && normalizeShortAnswer(x)===normalizeShortAnswer(answer.text as string));
  default: return false;
 }
}
export function scoreAnswer(q:Question,answer:unknown,openedAt:Date,closesAt:Date,receivedAt:Date|null):{correct:boolean;points:number} {
 const opened=openedAt.getTime(),closes=closesAt.getTime(),received=receivedAt?.getTime();
 if(received===undefined || !Number.isFinite(received) || !Number.isFinite(opened) || !Number.isFinite(closes) || closes<=opened || received<opened || received>=closes || !isCorrect(q,answer)) return {correct:false,points:0};
 return {correct:true,points:Math.round(500+500*(closes-received)/(closes-opened))};
}
