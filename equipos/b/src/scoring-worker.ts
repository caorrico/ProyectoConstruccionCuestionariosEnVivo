import { Pool } from 'pg';
import { scoreAnswer } from './grading';
import { Question } from './snapshot';
import { purgeResults } from './scoring-results';

type Participant={id:string;nickname:string;answer:unknown;receivedAt:string|null};
export type ScoringBatch={gameId:string;roundId:string;question:Question;opensAt:string;closesAt:string;participants:Participant[]};

/** Idempotent: round metadata and all participant results commit together in M4. */
export async function storeScoringBatch(pool:Pool,batch:ScoringBatch):Promise<void> {
 if(!batch || !Array.isArray(batch.participants) || batch.participants.length>30 || !batch.question || !batch.roundId || !batch.gameId) throw new Error('Lote de puntaje inválido');
 const opened=new Date(batch.opensAt),closes=new Date(batch.closesAt);
 if(!Number.isFinite(opened.getTime())||!Number.isFinite(closes.getTime())||closes<=opened) throw new Error('Tiempo de ronda inválido');
 const rows=batch.participants.map(p=>({...p,...scoreAnswer(batch.question,p.answer,opened,closes,p.receivedAt ? new Date(p.receivedAt) : null)}));
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const inserted=await client.query(`INSERT INTO scored_rounds(round_id,game_id,question_id,question_order,prompt,participant_count,correct_count)
   VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(round_id) DO NOTHING RETURNING round_id`,[batch.roundId,batch.gameId,batch.question.id,batch.question.order,batch.question.prompt,rows.length,rows.filter(x=>x.correct).length]);
  if(inserted.rowCount) for(const row of rows) await client.query(`INSERT INTO results(game_id,round_id,question_id,participant_id,correct,points,nickname) VALUES($1,$2,$3,$4,$5,$6,$7)`,[batch.gameId,batch.roundId,batch.question.id,row.id,row.correct,row.points,row.nickname]);
  await client.query('COMMIT');
 } catch(error) { await client.query('ROLLBACK'); throw error; } finally {client.release();}
}

export async function processScoringOnce(pool:Pool,baseUrl:string,secret:string):Promise<boolean> {
 const headers={authorization:`Bearer ${secret}`};
 const response=await fetch(`${baseUrl}/internal/v1/scoring/pending`,{headers,signal:AbortSignal.timeout(5000),redirect:'error'});
 if(!response.ok) throw new Error('No se pudo consultar el lote');
 const body=await response.json() as {batch:ScoringBatch|null};
 if(!body.batch) return false;
 await storeScoringBatch(pool,body.batch);
 const ack=await fetch(`${baseUrl}/internal/v1/scoring/${encodeURIComponent(body.batch.roundId)}/ack`,{method:'POST',headers,signal:AbortSignal.timeout(5000),redirect:'error'});
 if(!ack.ok) throw new Error('No se pudo confirmar el lote');
 return true;
}
export function startScoringWorker(pool:Pool,baseUrl:string,secret:string):()=>void {
 let stopped=false;let timer:NodeJS.Timeout|undefined;let ticks=0;
 // Drain every pending round before sleeping; the short delay keeps results visible in about half a second.
 const tick=async()=>{
  let delay=400;
  try { for(let i=0;i<20 && await processScoringOnce(pool,baseUrl,secret);i++) delay=50; } catch {console.error('No se pudo actualizar el puntaje; se reintentará');delay=1000;}
  if(ticks++ % 3000===0) { try { await purgeResults(pool); } catch { console.error('No se pudo depurar resultados antiguos'); } }
  if(!stopped) timer=setTimeout(()=>{void tick();},delay);
 };
 void tick();
 return ()=>{stopped=true;if(timer)clearTimeout(timer);};
}
