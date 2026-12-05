const {test}=require('node:test'); const assert=require('node:assert/strict'); const {Pool}=require('pg'); const {spawn}=require('node:child_process'); const {createServer}=require('node:net');
if (!process.env.SIMULATOR_TEST_ISSUER) throw new Error('Falta SIMULATOR_TEST_ISSUER');
const {authorizeTeacherOrAdmin}=require('../dist/identity'); const {createRoomFromProvider}=require('../dist/snapshot-provider');
if(!process.env.TEST_DATABASE_URL) throw Error('Falta TEST_DATABASE_URL'); const pool=new Pool({connectionString:process.env.TEST_DATABASE_URL});
test('crea partida con snapshot del proveedor y bloquea su alteración',async()=>{
 const port=await new Promise((resolve,reject)=>{const server=createServer(); server.once('error',reject); server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port));});});
 const serviceToken='prueba-simulador-servicio-32-caracteres',base=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['simulator/server.js'],{env:{...process.env,NODE_ENV:'development',ALLOW_DEV_SIMULATOR:'true',SERVICE_TOKEN:serviceToken,PORT:String(port)},stdio:'ignore'}); let room;
 try {
  let ready=false; for(let i=0;i<500;i++){try{if((await fetch(base+'/health')).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,100));} assert.ok(ready);
  const credentials=await (await fetch(base+'/dev/token?as=teacher')).json();
  const principal=await authorizeTeacherOrAdmin(credentials.access_token,'DOCENTE',{jwksUrl:base+'/api/v1/auth/jwks',accountsUrl:base+'/internal/v1/accounts',issuer:process.env.SIMULATOR_TEST_ISSUER,audience:'cuestionarios-b',serviceToken});
  room=await createRoomFromProvider(pool,principal,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',{baseUrl:base+'/internal/v1/quizzes',serviceToken,production:false});
  const saved=await pool.query('SELECT owner_id,snapshot FROM games WHERE id=$1',[room.gameId]); assert.equal(saved.rows[0].owner_id,principal.userId); assert.equal(saved.rows[0].snapshot.questions.length,5);
  await assert.rejects(pool.query("UPDATE games SET snapshot='{}' WHERE id=$1",[room.gameId]),e=>e.code==='23514');
  await assert.rejects(pool.query("UPDATE games SET owner_id='22222222-2222-4222-8222-222222222222' WHERE id=$1",[room.gameId]),e=>e.code==='23514');
  await pool.query('UPDATE games SET locked=true WHERE id=$1',[room.gameId]);
 } finally {if(room) await pool.query('DELETE FROM games WHERE id=$1',[room.gameId]); await pool.end(); child.kill();}
});
