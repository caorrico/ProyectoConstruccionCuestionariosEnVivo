const {test}=require('node:test'); const assert=require('node:assert/strict'); const {spawn}=require('node:child_process'); const {createServer}=require('node:net'); const {Pool}=require('pg');
if(!process.env.TEST_DATABASE_URL || !process.env.SIMULATOR_TEST_ISSUER) throw new Error('Faltan variables de prueba');
const pool=new Pool({connectionString:process.env.TEST_DATABASE_URL});
async function freePort(){return new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});}
async function wait(base){for(let i=0;i<500;i++){try{if((await fetch(base+'/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Servicio no disponible');}
test('creación de sala de desarrollo exige identidad, origen y CSRF y no expone snapshot',async()=>{
 const simPort=await freePort(),appPort=await freePort(),sim=`http://127.0.0.1:${simPort}`,app=`http://127.0.0.1:${appPort}`,serviceToken='test-servicio-aleatorio-32-caracteres',origin='http://localhost:3200',csrf='a'.repeat(43),quiz='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const simulator=spawn(process.execPath,['simulator/server.js'],{env:{...process.env,PORT:String(simPort),NODE_ENV:'development',ALLOW_DEV_SIMULATOR:'true',SERVICE_TOKEN:serviceToken},stdio:'ignore'});
 let service,gameId;
 try {
  await wait(sim); const token=(await (await fetch(sim+'/dev/token?as=teacher')).json()).access_token;
  service=spawn(process.execPath,['dist/main.js'],{env:{...process.env,NODE_ENV:'development',SERVICE_NAME:'m3',PORT:String(appPort),DATABASE_URL:process.env.TEST_DATABASE_URL,A_JWKS_URL:sim+'/api/v1/auth/jwks',A_ACCOUNTS_URL:sim+'/internal/v1/accounts',A_JWT_ISSUER:process.env.SIMULATOR_TEST_ISSUER,A_JWT_AUDIENCE:'cuestionarios-b',A_SERVICE_TOKEN:serviceToken,A_QUIZZES_URL:sim+'/internal/v1/quizzes',B_PUBLIC_ORIGIN:origin},stdio:'ignore'});
  await wait(app); const request=(headers={})=>fetch(app+'/api/v1/games',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({quiz_id:quiz})});
  const cookie=`cv_acceso=${token}; cv_csrf=${csrf}`;
  assert.equal((await request({cookie,origin})).status,403);
  assert.equal((await request({cookie,origin:'http://localhost:9999','x-csrf-token':csrf})).status,403);
  assert.equal((await request({cookie:`cv_csrf=${csrf}`,origin,'x-csrf-token':csrf})).status,401);
  const response=await request({cookie,origin,'x-csrf-token':csrf}); assert.equal(response.status,201); const data=await response.json(); gameId=data.gameId;
  assert.deepEqual(Object.keys(data).sort((a,b)=>a.localeCompare(b)),['gameId','pin']); assert.match(data.pin,/^\d{6}$/); assert.equal(response.headers.get('cache-control'),'no-store');
  const saved=await pool.query('SELECT owner_id,snapshot FROM games WHERE id=$1',[gameId]); assert.equal(saved.rowCount,1); assert.equal(saved.rows[0].snapshot.questions.length,5);
  const join=await fetch(app+'/api/v1/games/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:data.pin,nickname:'Alumna'})}); assert.equal(join.status,201); const player=await join.json(); assert.equal(player.gameId,gameId);
  const classmates=await Promise.all(Array.from({length:29},(_,i)=>fetch(app+'/api/v1/games/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:data.pin,nickname:'Alumno'+i})}).then(r=>r.json())));
  assert.equal(classmates.filter(p=>typeof p.token==='string').length,29);
  assert.equal((await fetch(`${app}/api/v1/games/${gameId}/teacher`)).status,401);
  const roomView=await fetch(`${app}/api/v1/games/${gameId}/teacher`,{headers:{cookie}}); assert.equal(roomView.status,200);
  const room=await roomView.json(); assert.equal(room.participants[0].nickname,'Alumna'); assert.ok(!JSON.stringify(room).includes('correct_answer'));
  const playerHeaders={authorization:'Bearer '+player.token};
  const waiting=await fetch(`${app}/api/v1/games/${gameId}/participant`,{headers:playerHeaders}); assert.equal((await waiting.json()).state,'WAITING');
  assert.equal((await fetch(`${app}/api/v1/games/${gameId}/participant`)).status,401);
  const open=await fetch(`${app}/api/v1/games/${gameId}/rounds`,{method:'POST',headers:{cookie,origin,'x-csrf-token':csrf}}); assert.equal(open.status,201); const round=await open.json(); assert.ok(!JSON.stringify(round).includes('correct_answer'));
  const current=await fetch(`${app}/api/v1/games/${gameId}/participant`,{headers:playerHeaders}); assert.ok(!JSON.stringify(await current.json()).includes('correct_answer'));
  const polls=await Promise.all([player,...classmates].flatMap(p=>Array.from({length:11},()=>fetch(`${app}/api/v1/games/${gameId}/participant`,{headers:{authorization:'Bearer '+p.token}}))));
  assert.ok(polls.every(r=>r.status===200),'El sondeo de sesiones distintas no debe agotar un límite compartido');
  const answer=()=>fetch(`${app}/api/v1/games/${gameId}/rounds/${round.roundId}/answers`,{method:'POST',headers:{...playerHeaders,'content-type':'application/json'},body:JSON.stringify({option_id:'a'})});
  assert.equal((await answer()).status,201); assert.equal((await answer()).status,400);

 } finally {if(gameId) await pool.query('DELETE FROM games WHERE id=$1',[gameId]); await pool.end(); if(service)service.kill(); simulator.kill();}
});
