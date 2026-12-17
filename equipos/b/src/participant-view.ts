import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { RoomError } from './rooms';
import { publicQuestion, validateSnapshot } from './snapshot';

/** Returns only information available to a participant, including after reconnecting. */
export async function participantView(pool: Pool, gameId: string, token: string) {
 if(typeof token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new RoomError('Sesión no válida');
 const hash=createHash('sha256').update(token).digest('hex');
 const result=await pool.query(`SELECT p.id AS participant_id,p.nickname,g.id AS game_id,g.owner_id,g.quiz_id,g.snapshot,g.state,
   r.id AS round_id,r.question_id,r.question_order,r.opens_at,r.closes_at,COALESCE(clock_timestamp()<r.closes_at,false) AS open_now,
   EXISTS (SELECT 1 FROM answers a WHERE a.round_id=r.id AND a.participant_id=p.id) AS answered
   FROM participants p JOIN games g ON g.id=p.game_id
   LEFT JOIN LATERAL (SELECT id,question_id,question_order,opens_at,closes_at FROM rounds WHERE game_id=g.id ORDER BY question_order DESC LIMIT 1) r ON true
   WHERE p.game_id=$1 AND p.session_token_hash=$2 AND p.expelled_at IS NULL AND p.session_expires_at>clock_timestamp()`,[gameId,hash]);
 const row=result.rows[0]; if(!row) throw new RoomError('Sesión no válida');
 const base={participantId:row.participant_id,nickname:row.nickname,state:row.state};
 if(row.state==='ROUND_RANKING'||row.state==='FINISHED') return {...base,questionOrder:row.question_order ?? 0};
 if(row.state!=='QUESTION_OPEN') return base;
 if(!row.round_id) throw new RoomError('Ronda no disponible');
 if(!row.open_now) return {...base,state:'QUESTION_EXPIRED'};
 const q=validateSnapshot(row.snapshot,row.quiz_id,row.owner_id).questions.find(x=>x.id===row.question_id);
 if(!q) throw new RoomError('Ronda no disponible');
 return {...base,round:{id:row.round_id,opensAt:row.opens_at,closesAt:row.closes_at,answered:row.answered,question:publicQuestion(q)}};
}
