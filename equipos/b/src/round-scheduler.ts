import { Pool } from 'pg';

/** PostgreSQL serializes this update with answers and other transitions on the game row. */
export async function closeDueRounds(pool: Pool): Promise<number> {
 const result = await pool.query(`UPDATE games g SET state='ROUND_RANKING'
  WHERE g.state='QUESTION_OPEN' AND EXISTS (
   SELECT 1 FROM rounds r WHERE r.game_id=g.id
   AND r.question_order=(SELECT max(last_round.question_order) FROM rounds last_round WHERE last_round.game_id=g.id)
   AND r.closes_at <= clock_timestamp()
  )`);
 return result.rowCount ?? 0;
}

/** Development only: production needs a managed worker and observable retry policy. */
export function startRoundScheduler(pool: Pool, delayMs = 1000): () => void {
 let stopped = false;
 let timer: NodeJS.Timeout | undefined;
 const tick = async () => {
  try { await closeDueRounds(pool); }
  catch { console.error('No se pudieron cerrar las rondas vencidas'); }
  if (!stopped) timer = setTimeout(() => { void tick(); }, delayMs);
 };
 void tick();
 return () => { stopped = true; if (timer) clearTimeout(timer); };
}
