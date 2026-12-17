const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Pool}=require('pg');
const {createRoom,joinRoom}=require('../dist/rooms');
const {openNextRound,closeExpiredRound,finishGame}=require('../dist/rounds');
const {submitAnswer}=require('../dist/answers');
const {nextScoringBatch,acknowledgeScoring,authorizedService}=require('../dist/scoring-transfer');
const {storeScoringBatch}=require('../dist/scoring-worker');
const {resultsForGame}=require('../dist/scoring-results');
if(!process.env.TEST_M3_URL||!process.env.TEST_M4_URL) throw new Error('Faltan las bases temporales de M3 y M4');
const m3=new Pool({connectionString:process.env.TEST_M3_URL}),m4=new Pool({connectionString:process.env.TEST_M4_URL});
const owner='11111111-1111-4111-8111-111111111111',quiz='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',principal={userId:owner,roles:['DOCENTE']};
const fixture={quiz_id:quiz,owner_id:owner,version_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',title:'Prueba',questions:[{id:'00000000-0000-4000-8000-000000000001',order:1,prompt:'Ejemplo',time_limit_seconds:30,type:'TRUE_FALSE',data:{},correct_answer:{value:true}}]};
test('entrega resultados de una ronda cerrada de forma idempotente y finaliza sin PIN',async()=>{
 let game;
 try {
  assert.equal(authorizedService('Bearer abc','abc'),false);
  const secret='s'.repeat(32);assert.equal(authorizedService('Bearer '+secret,secret),true);assert.equal(authorizedService('Bearer '+secret+'x',secret),false);
  game=await createRoom(m3,principal,quiz,fixture);
  const p=await joinRoom(m3,game.pin,'Alumna');await joinRoom(m3,game.pin,'Ausente');
  const round=await openNextRound(m3,principal,game.gameId);
  await submitAnswer(m3,game.gameId,round.roundId,p.token,{value:true});
  assert.equal(await nextScoringBatch(m3),null);assert.equal(await acknowledgeScoring(m3,round.roundId),false);
  await m3.query("UPDATE rounds SET opens_at=clock_timestamp()-interval '20 seconds',closes_at=clock_timestamp()-interval '1 second' WHERE id=$1",[round.roundId]);
  await m3.query("UPDATE answers SET received_at=(SELECT opens_at+interval '10 seconds' FROM rounds WHERE id=$1) WHERE round_id=$1",[round.roundId]);
  await closeExpiredRound(m3,principal,game.gameId,round.roundId);
  await assert.rejects(finishGame(m3,principal,game.gameId),/resultados/);
  const batch=await nextScoringBatch(m3);assert.equal(batch.participants.length,2);
  await Promise.all([storeScoringBatch(m4,batch),storeScoringBatch(m4,batch)]);
  const result=await resultsForGame(m4,game.gameId);
  assert.equal(result.questions[0].accuracy,50);assert.equal(result.ranking.length,2);
  assert.equal(result.ranking.find(x=>x.nickname==='Ausente').points,0);
  assert.ok(result.ranking.find(x=>x.nickname==='Alumna').points>500);
  assert.equal(await acknowledgeScoring(m3,round.roundId),true);assert.equal(await nextScoringBatch(m3),null);
  await finishGame(m3,principal,game.gameId);await finishGame(m3,principal,game.gameId);
  const row=(await m3.query('SELECT state,pin FROM games WHERE id=$1',[game.gameId])).rows[0];assert.equal(row.state,'FINISHED');assert.equal(row.pin,null);
 } finally {
  if(game) {await m4.query('DELETE FROM results WHERE game_id=$1',[game.gameId]);await m4.query('DELETE FROM scored_rounds WHERE game_id=$1',[game.gameId]);await m3.query('DELETE FROM games WHERE id=$1',[game.gameId]);}
  await m3.end();await m4.end();
 }
});
