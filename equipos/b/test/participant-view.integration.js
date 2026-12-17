const {test}=require('node:test'); const assert=require('node:assert/strict'); const {Pool}=require('pg');
const {createRoom,joinRoom,expelParticipant}=require('../dist/rooms'); const {openNextRound}=require('../dist/rounds'); const {participantView}=require('../dist/participant-view');
const {submitAnswer}=require('../dist/answers');
if(!process.env.TEST_DATABASE_URL) throw Error('Falta TEST_DATABASE_URL'); const pool=new Pool({connectionString:process.env.TEST_DATABASE_URL});
const owner='11111111-1111-4111-8111-111111111111',quiz='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',principal={userId:owner,roles:['DOCENTE']};
const fixture={quiz_id:quiz,owner_id:owner,version_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',title:'Prueba',questions:[{id:'00000000-0000-4000-8000-000000000001',order:1,prompt:'Ejemplo',time_limit_seconds:30,type:'SHORT_ANSWER',data:{},correct_answer:{accepted_answers:['secreto']}}]};
test('reconecta sin revelar respuestas y deja de mostrar preguntas vencidas',async()=>{
 let game;
 try {game=await createRoom(pool,principal,quiz,fixture); const first=await joinRoom(pool,game.pin,'Alumna'); const removed=await joinRoom(pool,game.pin,'Segundo');
  assert.deepEqual(await participantView(pool,game.gameId,first.token),{participantId:first.participantId,nickname:'Alumna',state:'WAITING'});
  await expelParticipant(pool,principal,game.gameId,removed.participantId); await assert.rejects(participantView(pool,game.gameId,removed.token),/Sesión/);
  const round=await openNextRound(pool,principal,game.gameId); const view=await participantView(pool,game.gameId,first.token); assert.equal(view.round.id,round.roundId); assert.ok(!JSON.stringify(view).includes('secreto')); assert.ok(!JSON.stringify(view).includes('accepted_answers'));
  assert.equal(view.round.answered,false);
  await submitAnswer(pool,game.gameId,round.roundId,first.token,{text:'respuesta'});
  const resumed=await participantView(pool,game.gameId,first.token);
  assert.equal(resumed.round.answered,true); assert.ok(!JSON.stringify(resumed).includes('respuesta'));
  await pool.query("UPDATE rounds SET opens_at=clock_timestamp()-interval '2 seconds',closes_at=clock_timestamp()-interval '1 second' WHERE id=$1",[round.roundId]);
  const expired=await participantView(pool,game.gameId,first.token); assert.equal(expired.state,'QUESTION_EXPIRED'); assert.equal(expired.round,undefined);
  await pool.query("UPDATE participants SET session_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[first.participantId]); await assert.rejects(participantView(pool,game.gameId,first.token),/Sesión/);
 } finally {if(game) await pool.query('DELETE FROM games WHERE id=$1',[game.gameId]); await pool.end();}
});
