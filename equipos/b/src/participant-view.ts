import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { RoomError } from './rooms';
import { publicQuestion, validateSnapshot } from './snapshot';
import { revealRound } from './reveal';
import { isCorrect } from './grading';

/**
 * Returns only information available to a participant, including after reconnecting.
 * While a round is open the response never contains the solution (RNF-06); once it closes the
 * participant sees the correct answer and whether their own answer was right.
 */
export async function participantView(pool: Pool, gameId: string, token: string) {
 if(typeof token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new RoomError('Sesión no válida');
 const hash=createHash('sha256').update(token).digest('hex');
 const result=await pool.query(`SELECT p.id AS participant_id,p.nickname,p.expelled_at,g.id AS game_id,g.owner_id,g.quiz_id,g.snapshot,g.state,g.interrupt_reason,
   jsonb_array_length(g.snapshot->'questions') AS total_questions,
   (SELECT count(*)::int FROM participants x WHERE x.game_id=g.id AND x.expelled_at IS NULL) AS players,
   r.id AS round_id,r.question_id,r.question_order,r.opens_at,r.closes_at,COALESCE(clock_timestamp()<r.closes_at,false) AS open_now,clock_timestamp() AS server_time,
   (SELECT a.answer FROM answers a WHERE a.round_id=r.id AND a.participant_id=p.id) AS my_answer,
   (p.last_seen_at IS NULL OR p.last_seen_at < clock_timestamp()-interval '10 seconds') AS touch
   FROM participants p JOIN games g ON g.id=p.game_id
   LEFT JOIN LATERAL (SELECT id,question_id,question_order,opens_at,closes_at FROM rounds WHERE game_id=g.id ORDER BY question_order DESC LIMIT 1) r ON true
   WHERE p.game_id=$1 AND p.session_token_hash=$2 AND p.session_expires_at>clock_timestamp()`,[gameId,hash]);
 const row=result.rows[0]; if(!row) throw new RoomError('Sesión no válida');
 if(row.expelled_at) return {participantId:row.participant_id,nickname:row.nickname,state:'EXPELLED',serverTime:row.server_time};
 // Presence for the teacher and the administrator; written at most every 10 s per player.
 if(row.touch) await pool.query('UPDATE participants SET last_seen_at=clock_timestamp() WHERE id=$1',[row.participant_id]);
 const snapshot=validateSnapshot(row.snapshot,row.quiz_id,row.owner_id);
 const base={participantId:row.participant_id,nickname:row.nickname,state:row.state as string,title:snapshot.title,totalQuestions:row.total_questions as number,
  players:row.players as number,questionOrder:(row.question_order ?? 0) as number,serverTime:row.server_time};
 if(row.state==='INTERRUPTED') return {...base,interruptReason:row.interrupt_reason ?? null};
 if(row.state==='WAITING' || !row.round_id) return base;
 const q=snapshot.questions.find(x=>x.id===row.question_id);
 if(!q) throw new RoomError('Ronda no disponible');
 if(row.state==='QUESTION_OPEN' && row.open_now) {
  return {...base,round:{id:row.round_id,opensAt:row.opens_at,closesAt:row.closes_at,answered:row.my_answer!==null,question:publicQuestion(q)}};
 }
 // Closed round (expired, ranking or finished): reveal the solution and the player's own outcome.
 const answers=await pool.query('SELECT a.answer FROM answers a JOIN participants p ON p.id=a.participant_id AND p.expelled_at IS NULL WHERE a.round_id=$1',[row.round_id]);
 const reveal=revealRound(q,answers.rows.map(x=>x.answer),row.players);
 const mine={answered:row.my_answer!==null,correct:row.my_answer!==null && isCorrect(q,row.my_answer),answer:row.my_answer ?? null};
 return {...base,state:row.state==='QUESTION_OPEN'?'QUESTION_EXPIRED':row.state,question:publicQuestion(q),reveal,mine};
}
