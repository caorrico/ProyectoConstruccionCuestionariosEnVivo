import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { Principal } from './identity';
import { publicQuestion, validateSnapshot } from './snapshot';
import { revealRound } from './reveal';
import { audit, notifyGame } from './events';

export class RoomError extends Error { constructor(message: string) { super(message); } }
export const MAX_PLAYERS = 30;
const forbidden = new Set(['puta','puto','putas','putos','mierda','idiota','idiotas','imbecil','estupido','estupida','pendejo','pendeja','cabron','marica','maricon','verga','pene','culo','zorra','perra','hdp','hijueputa','gonorrea','malparido','joder','fuck','shit','bitch','sex','sexo','nazi']);
export function validNickname(value: unknown): value is string {
 if(typeof value !== 'string' || value !== value.trim() || !/^[\p{L}\p{N}_ -]{3,15}$/u.test(value)) return false;
 const normalized=value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return !normalized.split(/[^a-z0-9]+/).some(word=>forbidden.has(word));
}
function hashToken(token: string): string { return createHash('sha256').update(token).digest('hex'); }
export async function createRoom(pool: Pool, principal: Principal, quizId: string, rawSnapshot: unknown): Promise<{gameId:string;pin:string}> {
 if(!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const snapshot=validateSnapshot(rawSnapshot,quizId,principal.userId);
 for(let attempt=0;attempt<20;attempt++) {
  const gameId=randomUUID(), pin=String(randomInt(1_000_000)).padStart(6,'0');
  try {
   await pool.query("INSERT INTO games(id,owner_id,quiz_id,version_id,snapshot,pin,state,owner_name,owner_email) VALUES($1,$2,$3,$4,$5,$6,'WAITING',$7,$8)",[gameId,principal.userId,quizId,snapshot.version_id,JSON.stringify(snapshot),pin,principal.name ?? null,principal.email ?? null]);
   await audit(pool,gameId,principal.userId,'DOCENTE','CREATE',snapshot.title.slice(0,200));
   await notifyGame(pool,gameId);
   return {gameId,pin};
  }
  catch(error) { const e=error as {code?:string;constraint?:string}; if(e.code!=='23505' || e.constraint!=='games_active_pin') throw error; }
 }
 throw new RoomError('No fue posible asignar un PIN');
}
export async function joinRoom(pool: Pool, pin: string, nickname: unknown): Promise<{participantId:string;gameId:string;token:string}> {
 if(!/^\d{6}$/.test(pin)) throw new RoomError('El PIN tiene 6 dígitos.');
 if(!validNickname(nickname)) throw new RoomError('Elige otro apodo: de 3 a 15 letras o números, sin palabras ofensivas.');
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const result=await client.query("SELECT id, locked, state FROM games WHERE pin=$1 FOR UPDATE",[pin]);
  const game=result.rows[0];
  if(!game) throw new RoomError('PIN no válido. Revisa el número que muestra tu docente.');
  if(game.state!=='WAITING') throw new RoomError('La partida ya comenzó; no admite nuevos jugadores.');
  if(game.locked) throw new RoomError('La sala está cerrada por el docente.');
  const count=await client.query('SELECT count(*)::int AS n FROM participants WHERE game_id=$1 AND expelled_at IS NULL',[game.id]);
  if(count.rows[0].n>=MAX_PLAYERS) throw new RoomError('La sala está llena (máximo 30 jugadores).');
  const participantId=randomUUID(), token=randomBytes(32).toString('base64url');
  await client.query("INSERT INTO participants(id,game_id,nickname,session_token_hash,session_expires_at,last_seen_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '12 hours',clock_timestamp())",[participantId,game.id,nickname,hashToken(token)]);
  await notifyGame(client,game.id);
  await client.query('COMMIT'); return {participantId,gameId:game.id,token};
 } catch(error) {
  await client.query('ROLLBACK');
  const e=error as {code?:string;constraint?:string};
  if(e.code==='23505' && e.constraint==='participants_nickname') throw new RoomError('Ese apodo ya está en uso en esta sala; elige otro.');
  throw error;
 } finally { client.release(); }
}

/** Caller must supply a principal verified against the identity provider. */
export async function setRoomLocked(pool: Pool, principal: Principal, gameId: string, locked: boolean): Promise<void> {
 if(!principal.roles.includes('DOCENTE') || typeof locked!=='boolean') throw new RoomError('No autorizado');
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const result=await client.query("UPDATE games SET locked=$3 WHERE id=$1 AND owner_id=$2 AND state='WAITING' RETURNING id",[gameId,principal.userId,locked]);
  if(!result.rowCount) throw new RoomError('Partida no disponible');
  await audit(client,gameId,principal.userId,'DOCENTE',locked?'LOCK':'UNLOCK');
  await notifyGame(client,gameId);
  await client.query('COMMIT');
 } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
export async function expelParticipant(pool: Pool, principal: Principal, gameId: string, participantId: string): Promise<void> {
 if(!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const game=await client.query("SELECT id FROM games WHERE id=$1 AND owner_id=$2 AND state NOT IN ('FINISHED','INTERRUPTED') FOR UPDATE",[gameId,principal.userId]);
  if(!game.rowCount) throw new RoomError('Partida no disponible');
  // The session secret is kept (it expires in 12 h) only so the expelled player sees why they left (PRT-31).
  const result=await client.query('UPDATE participants SET expelled_at=clock_timestamp() WHERE id=$1 AND game_id=$2 AND expelled_at IS NULL RETURNING nickname',[participantId,gameId]);
  if(!result.rowCount) throw new RoomError('Participante no disponible');
  await audit(client,gameId,principal.userId,'DOCENTE','EXPEL',result.rows[0].nickname);
  await notifyGame(client,gameId);
  await client.query('COMMIT');
 } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

/** Resume with the original bearer secret; returns no snapshot, PIN or solution. */
export async function resumeParticipant(pool: Pool, gameId: string, token: string): Promise<{participantId:string;nickname:string;state:string}> {
 if(typeof token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new RoomError('Sesión no válida');
 const result=await pool.query(`SELECT p.id,p.nickname,g.state FROM participants p JOIN games g ON g.id=p.game_id WHERE p.game_id=$1 AND p.session_token_hash=$2 AND p.expelled_at IS NULL AND p.session_expires_at>clock_timestamp()`,[gameId,hashToken(token)]);
 if(!result.rowCount) throw new RoomError('Sesión no válida');
 return {participantId:result.rows[0].id,nickname:result.rows[0].nickname,state:result.rows[0].state};
}

/** Public room details for its authenticated owner; the solution is only included once the round is closed. */
export async function teacherRoomView(pool: Pool, principal: Principal, gameId: string) {
 if(!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const result=await pool.query(`SELECT g.id,g.pin,g.state,g.locked,g.snapshot,g.quiz_id,g.owner_id,g.interrupt_reason,g.created_at,g.ended_at,
  jsonb_array_length(g.snapshot->'questions') AS total_questions,
  r.id AS round_id,r.question_id,r.question_order,r.opens_at,r.closes_at,r.scheduled_close_at,clock_timestamp() AS server_time,
  COALESCE(clock_timestamp()<r.closes_at,false) AS open_now,
  COALESCE((SELECT json_agg(json_build_object('id',p.id,'nickname',p.nickname,'online',COALESCE(p.last_seen_at>clock_timestamp()-interval '20 seconds',false),
     'answered',EXISTS(SELECT 1 FROM answers a WHERE a.round_id=r.id AND a.participant_id=p.id)) ORDER BY p.joined_at,p.id)
    FROM participants p WHERE p.game_id=g.id AND p.expelled_at IS NULL),'[]'::json) AS participants
  FROM games g LEFT JOIN LATERAL (SELECT id,question_id,question_order,opens_at,closes_at,scheduled_close_at FROM rounds WHERE game_id=g.id ORDER BY question_order DESC LIMIT 1) r ON true
  WHERE g.id=$1 AND g.owner_id=$2`,[gameId,principal.userId]);
 if(!result.rowCount) throw new RoomError('Partida no disponible');
 const row=result.rows[0];
 const snapshot=validateSnapshot(row.snapshot,row.quiz_id,row.owner_id);
 const participants=row.participants as {id:string;nickname:string;online:boolean;answered:boolean}[];
 const base={gameId:row.id,pin:row.pin,state:row.state,locked:row.locked,title:snapshot.title,totalQuestions:row.total_questions,
  questionOrder:row.question_order ?? 0,opensAt:row.opens_at,closesAt:row.closes_at,serverTime:row.server_time,createdAt:row.created_at,endedAt:row.ended_at,
  interruptReason:row.interrupt_reason ?? null,
  participants:participants.map(p=>({id:p.id,nickname:p.nickname,online:p.online,answered:p.answered})),
  answeredCount:participants.filter(p=>p.answered).length};
 if(!row.round_id) return base;
 const question=snapshot.questions.find(q=>q.id===row.question_id);
 if(!question) return base;
 if(row.state==='QUESTION_OPEN' && row.open_now) return {...base,question:publicQuestion(question)};
 const answers=await pool.query(`SELECT a.answer FROM answers a JOIN participants p ON p.id=a.participant_id AND p.expelled_at IS NULL WHERE a.round_id=$1`,[row.round_id]);
 return {...base,question:publicQuestion(question),reveal:revealRound(question,answers.rows.map(x=>x.answer),participants.length)};
}
