import { Pool } from 'pg';

export async function resultsForGame(pool:Pool,gameId:string) {
 const [ranking,rounds]=await Promise.all([
  pool.query(`SELECT participant_id,nickname,sum(points)::int AS points FROM results WHERE game_id=$1
   GROUP BY participant_id,nickname ORDER BY points DESC,nickname ASC,participant_id ASC`,[gameId]),
  pool.query(`SELECT round_id,question_id,question_order,prompt,participant_count,correct_count FROM scored_rounds
   WHERE game_id=$1 ORDER BY question_order`,[gameId])
 ]);
 return {ranking:ranking.rows.map((r,i)=>({position:i+1,participantId:r.participant_id,nickname:r.nickname,points:r.points})),
  questions:rounds.rows.map(r=>({roundId:r.round_id,questionId:r.question_id,order:r.question_order,prompt:r.prompt,participants:r.participant_count,correct:r.correct_count,accuracy:r.participant_count ? Math.round(10000*r.correct_count/r.participant_count)/100 : 0}))};
}
