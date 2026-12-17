const {test}=require('node:test'); const assert=require('node:assert/strict'); const {Pool}=require('pg');
const {createRoom,joinRoom}=require('../dist/rooms'); const {openNextRound,closeExpiredRound}=require('../dist/rounds'); const {submitAnswer}=require('../dist/answers');
const {closeDueRounds,startRoundScheduler}=require('../dist/round-scheduler');
if(!process.env.TEST_DATABASE_URL) throw Error('Falta TEST_DATABASE_URL'); const pool=new Pool({connectionString:process.env.TEST_DATABASE_URL,max:10});
const owner='11111111-1111-4111-8111-111111111111',quiz='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',principal={userId:owner,roles:['DOCENTE']};
const fixture={quiz_id:quiz,owner_id:owner,version_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',title:'Prueba',questions:[{id:'00000000-0000-4000-8000-000000000001',order:1,prompt:'Ejemplo',time_limit_seconds:30,type:'TRUE_FALSE',data:{},correct_answer:{value:true}}]};
test('el cierre respeta el reloj, la propiedad y los cierres simultáneos',async()=>{
 let game;
 try {
  game=await createRoom(pool,principal,quiz,fixture); const participant=await joinRoom(pool,game.pin,'Alumna'); const round=await openNextRound(pool,principal,game.gameId);
  await assert.rejects(closeExpiredRound(pool,{userId:'22222222-2222-4222-8222-222222222222',roles:['DOCENTE']},game.gameId,round.roundId));
  await assert.rejects(closeExpiredRound(pool,principal,game.gameId,round.roundId),/todavía/);
  await closeDueRounds(pool);
  assert.equal((await pool.query('SELECT state FROM games WHERE id=$1',[game.gameId])).rows[0].state,'QUESTION_OPEN');
  await pool.query("UPDATE rounds SET opens_at=clock_timestamp()-interval '2 seconds', closes_at=clock_timestamp()-interval '1 second' WHERE id=$1",[round.roundId]);
  await Promise.all([closeDueRounds(pool),closeDueRounds(pool),closeExpiredRound(pool,principal,game.gameId,round.roundId)]);
  assert.equal((await closeExpiredRound(pool,principal,game.gameId,round.roundId)).alreadyClosed,true);
  await assert.rejects(submitAnswer(pool,game.gameId,round.roundId,participant.token,{value:true}));
  assert.equal((await pool.query('SELECT state FROM games WHERE id=$1',[game.gameId])).rows[0].state,'ROUND_RANKING');
  await pool.query("UPDATE games SET state='QUESTION_OPEN' WHERE id=$1",[game.gameId]);
  const stop=startRoundScheduler(pool,25);
  try {
   let state;
   for(let attempt=0;attempt<40;attempt++) {
    state=(await pool.query('SELECT state FROM games WHERE id=$1',[game.gameId])).rows[0].state;
    if(state==='ROUND_RANKING') break;
    await new Promise(resolve=>setTimeout(resolve,25));
   }
   assert.equal(state,'ROUND_RANKING');
  } finally { stop(); }
 } finally {if(game) await pool.query('DELETE FROM games WHERE id=$1',[game.gameId]);await pool.end();}
});
