import { randomUUID } from 'node:crypto';
import { Pool, PoolClient } from 'pg';
import { Principal } from './identity';
import { publicQuestion, validateSnapshot } from './snapshot';
import { RoomError } from './rooms';
import { audit, notifyGame } from './events';

/** Opens exactly the next round. All timestamps come from PostgreSQL. */
export async function openNextRound(pool: Pool, principal: Principal, gameId: string) {
 if (!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const client = await pool.connect();
 try {
  await client.query('BEGIN');
  const games = await client.query('SELECT id, owner_id, quiz_id, snapshot, state FROM games WHERE id=$1 FOR UPDATE', [gameId]);
  const game = games.rows[0];
  if (!game || game.owner_id !== principal.userId) throw new RoomError('Partida no disponible');
  if (!['WAITING','ROUND_RANKING'].includes(game.state)) throw new RoomError('La partida no permite abrir una ronda');
  if (game.state==='ROUND_RANKING') {
   const pending=await client.query('SELECT 1 FROM rounds WHERE game_id=$1 AND scoring_delivered_at IS NULL LIMIT 1',[gameId]);
   if(pending.rowCount) throw new RoomError('Los resultados aún se están calculando');
  }
  const snapshot = validateSnapshot(game.snapshot, game.quiz_id, game.owner_id);
  const previous = await client.query('SELECT count(*)::int AS n FROM rounds WHERE game_id=$1', [gameId]);
  const question = snapshot.questions[previous.rows[0].n];
  if (!question) throw new RoomError('No quedan preguntas');
  const roundId = randomUUID();
  const result = await client.query("INSERT INTO rounds(id,game_id,question_id,question_order,opens_at,closes_at,scheduled_close_at) SELECT $1,$2,$3,$4,t,t+($5 * interval '1 second'),t+($5 * interval '1 second') FROM (SELECT clock_timestamp() AS t) c RETURNING opens_at,closes_at", [roundId,gameId,question.id,question.order,question.time_limit_seconds]);
  await client.query("UPDATE games SET state='QUESTION_OPEN', locked=true WHERE id=$1", [gameId]);
  await notifyGame(client, gameId);
  await client.query('COMMIT');
  return { roundId, opensAt:result.rows[0].opens_at, closesAt:result.rows[0].closes_at, question:publicQuestion(question) };
 } catch (error) { await client.query('ROLLBACK'); throw error; }
 finally { client.release(); }
}

/** Closes the current round after its server deadline; callers must verify the principal. */
export async function closeExpiredRound(pool: Pool, principal: Principal, gameId: string, roundId: string): Promise<{closed: true; alreadyClosed: boolean}> {
 if (!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const result=await client.query('SELECT id,owner_id,state FROM games WHERE id=$1 FOR UPDATE',[gameId]);
  const game=result.rows[0];
  if(!game || game.owner_id!==principal.userId) throw new RoomError('Partida no disponible');
  const current=await client.query('SELECT id,clock_timestamp() >= closes_at AS expired FROM rounds WHERE game_id=$1 ORDER BY question_order DESC LIMIT 1',[gameId]);
  const round=current.rows[0];
  if(!round || round.id!==roundId) throw new RoomError('Ronda no disponible');
  if(game.state==='ROUND_RANKING') { await client.query('COMMIT'); return {closed:true,alreadyClosed:true}; }
  if(game.state!=='QUESTION_OPEN') throw new RoomError('Ronda no disponible');
  if(!round.expired) throw new RoomError('La ronda todavía está abierta');
  await client.query("UPDATE games SET state='ROUND_RANKING' WHERE id=$1",[gameId]);
  await client.query('COMMIT'); return {closed:true,alreadyClosed:false};
 } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

/** Finish only after all questions have closed and their scores are persisted. */
export async function finishGame(pool:Pool,principal:Principal,gameId:string):Promise<void> {
 if(!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const result=await client.query('SELECT owner_id,quiz_id,snapshot,state FROM games WHERE id=$1 FOR UPDATE',[gameId]);
  const game=result.rows[0];
  if(!game || game.owner_id!==principal.userId) throw new RoomError('Partida no disponible');
  if(game.state==='FINISHED') {await client.query('COMMIT');return;}
  if(game.state!=='ROUND_RANKING') throw new RoomError('La partida todavía está en curso');
  const snapshot=validateSnapshot(game.snapshot,game.quiz_id,game.owner_id);
  const rounds=await client.query('SELECT count(*)::int AS total,count(*) FILTER (WHERE scoring_delivered_at IS NOT NULL)::int AS delivered FROM rounds WHERE game_id=$1',[gameId]);
  if(rounds.rows[0].total!==snapshot.questions.length || rounds.rows[0].delivered!==snapshot.questions.length) throw new RoomError('Esperando resultados de todas las preguntas');
  await client.query("UPDATE games SET state='FINISHED',pin=NULL,ended_at=clock_timestamp() WHERE id=$1",[gameId]);
  await audit(client,gameId,principal.userId,'DOCENTE','FINISH');
  await notifyGame(client,gameId);
  await client.query('COMMIT');
 } catch(error){await client.query('ROLLBACK');throw error;} finally {client.release();}
}

/**
 * Ends the open question before its deadline (teacher action or every player answered).
 * Only closes_at moves: scheduled_close_at keeps the configured time so RN-08 scores are unchanged.
 */
export async function closeOpenRound(db: Pool | PoolClient, gameId: string, ownerId: string | null): Promise<boolean> {
 const result = await db.query(`UPDATE rounds r SET closes_at=clock_timestamp()
  FROM games g WHERE g.id=r.game_id AND g.id=$1 AND ($2::uuid IS NULL OR g.owner_id=$2::uuid) AND g.state='QUESTION_OPEN'
  AND r.question_order=(SELECT max(question_order) FROM rounds WHERE game_id=$1) AND r.closes_at>clock_timestamp() RETURNING r.id`, [gameId, ownerId]);
 if (!result.rowCount) return false;
 await db.query("UPDATE games SET state='ROUND_RANKING' WHERE id=$1 AND state='QUESTION_OPEN'", [gameId]);
 await notifyGame(db, gameId);
 return true;
}

export async function closeRoundNow(pool: Pool, principal: Principal, gameId: string): Promise<void> {
 if (!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const client = await pool.connect();
 try {
  await client.query('BEGIN');
  const game = await client.query('SELECT owner_id,state FROM games WHERE id=$1 FOR UPDATE', [gameId]);
  if (!game.rowCount || game.rows[0].owner_id !== principal.userId) throw new RoomError('Partida no disponible');
  if (game.rows[0].state === 'QUESTION_OPEN') {
   if (await closeOpenRound(client, gameId, principal.userId)) await audit(client, gameId, principal.userId, 'DOCENTE', 'CLOSE_ROUND');
  }
  await client.query('COMMIT');
 } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
