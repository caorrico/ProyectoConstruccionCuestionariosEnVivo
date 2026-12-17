import { Pool } from 'pg';

/** PostgreSQL serializes this update with answers and other transitions on the game row. */
export async function closeDueRounds(pool: Pool): Promise<number> {
 const result = await pool.query(`WITH closed AS (UPDATE games g SET state='ROUND_RANKING'
  WHERE g.state='QUESTION_OPEN' AND EXISTS (
   SELECT 1 FROM rounds r WHERE r.game_id=g.id
   AND r.question_order=(SELECT max(last_round.question_order) FROM rounds last_round WHERE last_round.game_id=g.id)
   AND r.closes_at <= clock_timestamp()
  ) RETURNING g.id) SELECT id, pg_notify('game_events', id::text || ':all') FROM closed`);
 return result.rowCount ?? 0;
}

/**
 * Housekeeping: games left open for more than 12 h are closed by the system (their PIN is released) and
 * game data older than the retention period (RNF-07, 180 days by default) is deleted.
 */
export async function maintenance(pool: Pool, retentionDays = Number(process.env.RETENTION_DAYS || 180)): Promise<void> {
 await pool.query(`WITH stale AS (UPDATE games SET state='INTERRUPTED',pin=NULL,ended_at=clock_timestamp(),interrupt_reason='Cerrada automáticamente por inactividad'
   WHERE state NOT IN ('FINISHED','INTERRUPTED') AND created_at < clock_timestamp()-interval '12 hours' RETURNING id)
  SELECT pg_notify('game_events', id::text || ':all') FROM stale`);
 const days = Number.isFinite(retentionDays) && retentionDays >= 1 ? Math.floor(retentionDays) : 180;
 await pool.query(`DELETE FROM games WHERE state IN ('FINISHED','INTERRUPTED') AND coalesce(ended_at,created_at) < clock_timestamp() - make_interval(days => $1)`, [days]);
 await pool.query(`DELETE FROM game_audit WHERE created_at < clock_timestamp() - make_interval(days => $1)`, [days]);
}

/** Single-process scheduler; with several M3 instances the UPDATE statements stay idempotent. */
export function startRoundScheduler(pool: Pool, delayMs = 1000): () => void {
 let stopped = false;
 let timer: NodeJS.Timeout | undefined;
 let ticks = 0;
 const tick = async () => {
  try { await closeDueRounds(pool); }
  catch { console.error('No se pudieron cerrar las rondas vencidas'); }
  if (ticks++ % 600 === 0) { try { await maintenance(pool); } catch { console.error('No se pudo ejecutar el mantenimiento de partidas'); } }
  if (!stopped) timer = setTimeout(() => { void tick(); }, delayMs);
 };
 void tick();
 return () => { stopped = true; if (timer) clearTimeout(timer); };
}
