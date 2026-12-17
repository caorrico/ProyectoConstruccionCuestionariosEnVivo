import { Pool } from 'pg';

/** Aggregated results of a game (M4). lastRound lets each player see their own outcome of the latest question. */
export async function resultsForGame(pool:Pool,gameId:string) {
 const [ranking,rounds,last]=await Promise.all([
  pool.query(`SELECT participant_id,nickname,sum(points)::int AS points,count(*) FILTER (WHERE correct)::int AS correct FROM results WHERE game_id=$1
   GROUP BY participant_id,nickname ORDER BY points DESC,nickname ASC,participant_id ASC`,[gameId]),
  pool.query(`SELECT round_id,question_id,question_order,prompt,participant_count,correct_count FROM scored_rounds
   WHERE game_id=$1 ORDER BY question_order`,[gameId]),
  pool.query(`SELECT s.question_order,r.participant_id,r.correct,r.points FROM results r JOIN scored_rounds s ON s.round_id=r.round_id
   WHERE r.game_id=$1 AND s.question_order=(SELECT max(question_order) FROM scored_rounds WHERE game_id=$1)`,[gameId])
 ]);
 return {ranking:ranking.rows.map((r,i)=>({position:i+1,participantId:r.participant_id,nickname:r.nickname,points:r.points,correct:r.correct})),
  questions:rounds.rows.map(r=>({roundId:r.round_id,questionId:r.question_id,order:r.question_order,prompt:r.prompt,participants:r.participant_count,correct:r.correct_count,accuracy:r.participant_count ? Math.round(10000*r.correct_count/r.participant_count)/100 : 0})),
  lastRound:last.rowCount ? {order:last.rows[0].question_order,entries:last.rows.map(r=>({participantId:r.participant_id,correct:r.correct,points:r.points}))} : null};
}

/** RNF-07: scoring data follows the same retention period as the games in M3. */
export async function purgeResults(pool:Pool,retentionDays=Number(process.env.RETENTION_DAYS || 180)):Promise<void> {
 const days=Number.isFinite(retentionDays) && retentionDays>=1 ? Math.floor(retentionDays) : 180;
 await pool.query('DELETE FROM results WHERE recorded_at < clock_timestamp() - make_interval(days => $1)',[days]);
 await pool.query('DELETE FROM scored_rounds WHERE recorded_at < clock_timestamp() - make_interval(days => $1)',[days]);
}
