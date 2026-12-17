import { Pool } from 'pg';
import { Principal } from './identity';
import { RoomError } from './rooms';
import { audit, notifyGame } from './events';

const ACTIVE = "g.state NOT IN ('FINISHED','INTERRUPTED')";

/** PRT-20: the teacher's own games, newest first. */
export async function teacherHistory(pool: Pool, principal: Principal) {
 if (!principal.roles.includes('DOCENTE')) throw new RoomError('No autorizado');
 const result = await pool.query(`SELECT g.id,g.state,g.pin,g.snapshot->>'title' AS title,g.created_at,g.ended_at,g.interrupt_reason,
   jsonb_array_length(g.snapshot->'questions') AS total_questions,
   (SELECT count(*)::int FROM participants p WHERE p.game_id=g.id AND p.expelled_at IS NULL) AS players,
   (SELECT count(*)::int FROM rounds r WHERE r.game_id=g.id) AS rounds
   FROM games g WHERE g.owner_id=$1 ORDER BY g.created_at DESC LIMIT 100`, [principal.userId]);
 return { items: result.rows.map(r => ({ gameId: r.id, state: r.state, pin: r.pin, title: r.title, createdAt: r.created_at, endedAt: r.ended_at,
  interruptReason: r.interrupt_reason, totalQuestions: r.total_questions, players: r.players, rounds: r.rounds })) };
}

/** RF-12 / PRT-34: active games with PIN, teacher, quiz, players and state. */
export async function adminMonitor(pool: Pool, principal: Principal) {
 if (!principal.roles.includes('ADMINISTRADOR')) throw new RoomError('No autorizado');
 const [games, summary] = await Promise.all([
  pool.query(`SELECT g.id,g.pin,g.state,g.locked,g.owner_id,g.owner_name,g.owner_email,g.snapshot->>'title' AS title,g.created_at,
    jsonb_array_length(g.snapshot->'questions') AS total_questions,
    (SELECT count(*)::int FROM rounds r WHERE r.game_id=g.id) AS question_order,
    (SELECT count(*)::int FROM participants p WHERE p.game_id=g.id AND p.expelled_at IS NULL) AS players,
    (SELECT count(*)::int FROM participants p WHERE p.game_id=g.id AND p.expelled_at IS NULL AND p.last_seen_at>clock_timestamp()-interval '20 seconds') AS online
    FROM games g WHERE ${ACTIVE} ORDER BY g.created_at DESC LIMIT 200`),
  pool.query(`SELECT
    (SELECT count(*) FROM games g WHERE ${ACTIVE})::int AS active,
    (SELECT count(*) FROM participants p JOIN games g ON g.id=p.game_id WHERE ${ACTIVE} AND p.expelled_at IS NULL)::int AS players,
    (SELECT count(*) FROM games g WHERE g.state='FINISHED' AND g.ended_at>=date_trunc('day',clock_timestamp()))::int AS finished_today,
    (SELECT count(*) FROM games g WHERE g.state='INTERRUPTED' AND g.ended_at>=date_trunc('day',clock_timestamp()))::int AS interrupted_today`),
 ]);
 const s = summary.rows[0];
 return {
  serverTime: new Date().toISOString(),
  summary: { active: s.active, players: s.players, finishedToday: s.finished_today, interruptedToday: s.interrupted_today },
  items: games.rows.map(r => ({ gameId: r.id, pin: r.pin, state: r.state, locked: r.locked, ownerId: r.owner_id, ownerName: r.owner_name, ownerEmail: r.owner_email,
   title: r.title, createdAt: r.created_at, totalQuestions: r.total_questions, questionOrder: r.question_order, players: r.players, online: r.online })),
 };
}

/** RN-09 / PRT-35: closing a game requires a reason; the teacher and players see it and the action is audited. */
export async function adminInterrupt(pool: Pool, principal: Principal, gameId: string, reason: unknown): Promise<void> {
 if (!principal.roles.includes('ADMINISTRADOR')) throw new RoomError('No autorizado');
 if (typeof reason !== 'string' || reason.trim().length < 5 || reason.length > 300) throw new RoomError('Indica un motivo de 5 a 300 caracteres');
 const client = await pool.connect();
 try {
  await client.query('BEGIN');
  const result = await client.query(`UPDATE games g SET state='INTERRUPTED',pin=NULL,ended_at=clock_timestamp(),interrupt_reason=$2,interrupted_by=$3
   WHERE g.id=$1 AND ${ACTIVE} RETURNING id`, [gameId, reason.trim(), principal.userId]);
  if (!result.rowCount) throw new RoomError('La partida ya no está activa');
  await audit(client, gameId, principal.userId, 'ADMINISTRADOR', 'INTERRUPT', reason.trim());
  await notifyGame(client, gameId);
  await client.query('COMMIT');
 } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

/** PRT-36: latest audited actions on games. */
export async function adminAudit(pool: Pool, principal: Principal) {
 if (!principal.roles.includes('ADMINISTRADOR')) throw new RoomError('No autorizado');
 const result = await pool.query(`SELECT a.id,a.game_id,a.actor_role,a.action,a.detail,a.created_at,g.snapshot->>'title' AS title,g.owner_name
  FROM game_audit a LEFT JOIN games g ON g.id=a.game_id ORDER BY a.created_at DESC LIMIT 100`);
 return { items: result.rows.map(r => ({ id: r.id, gameId: r.game_id, role: r.actor_role, action: r.action, detail: r.detail, createdAt: r.created_at, title: r.title, ownerName: r.owner_name })) };
}
