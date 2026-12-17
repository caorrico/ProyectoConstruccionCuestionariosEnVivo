import { timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { validateSnapshot } from './snapshot';

export function authorizedService(header:string|undefined,secret:string|undefined):boolean {
 if(!secret || secret.length<32 || !header?.startsWith('Bearer ')) return false;
 const given=Buffer.from(header.slice(7)),expected=Buffer.from(secret);
 return given.length===expected.length && timingSafeEqual(given,expected);
}

/** Only closed rounds are transferred; solutions never enter public game responses. */
export async function nextScoringBatch(pool:Pool) {
 const client=await pool.connect();
 try {
 await client.query('BEGIN');
 const result=await client.query(`SELECT g.id AS game_id,g.quiz_id,g.owner_id,g.snapshot,
   r.id AS round_id,r.question_id,r.question_order,r.opens_at,COALESCE(r.scheduled_close_at,r.closes_at) AS closes_at
   FROM rounds r JOIN games g ON g.id=r.game_id
   WHERE r.closes_at<=clock_timestamp() AND r.scoring_delivered_at IS NULL
   ORDER BY r.closes_at,r.id LIMIT 1 FOR UPDATE OF g`);
 if(!result.rowCount) { await client.query('COMMIT'); return null; }
 const row=result.rows[0];
 const question=validateSnapshot(row.snapshot,row.quiz_id,row.owner_id).questions.find(q=>q.id===row.question_id);
 if(!question) throw new Error('Pregunta de ronda no disponible');
 const participants=await client.query(`SELECT p.id,p.nickname,a.answer,a.received_at
  FROM participants p LEFT JOIN answers a ON a.participant_id=p.id AND a.round_id=$2
  WHERE p.game_id=$1 AND p.expelled_at IS NULL ORDER BY p.joined_at,p.id`,[row.game_id,row.round_id]);
 const batch={gameId:row.game_id,roundId:row.round_id,question,opensAt:row.opens_at,closesAt:row.closes_at,participants:participants.rows.map(p=>({id:p.id,nickname:p.nickname,answer:p.answer,receivedAt:p.received_at}))};
 await client.query('COMMIT');
 return batch;
 } catch(error) { await client.query('ROLLBACK'); throw error; } finally {client.release();}
}
export async function acknowledgeScoring(pool:Pool,roundId:string):Promise<boolean> {
 const result=await pool.query(`WITH acked AS (UPDATE rounds SET scoring_delivered_at=COALESCE(scoring_delivered_at,clock_timestamp()) WHERE id=$1 AND closes_at<=clock_timestamp() RETURNING game_id)
  SELECT game_id, pg_notify('game_events', game_id::text || ':all') FROM acked`,[roundId]);
 return !!result.rowCount;
}
