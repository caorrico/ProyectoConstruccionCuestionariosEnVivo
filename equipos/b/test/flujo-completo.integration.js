// Prueba de integración de punta a punta de los microservicios M3 (partidas), M4 (puntaje) y M5 (administración)
// con el simulador de A: 30 jugadores, eventos en vivo (SSE), cierre anticipado, puntaje, reporte y monitoreo.
const {test}=require('node:test'); const assert=require('node:assert/strict'); const {spawn}=require('node:child_process'); const {createServer}=require('node:net'); const {Pool}=require('pg');
if(!process.env.TEST_M3_URL || !process.env.TEST_M4_URL || !process.env.TEST_M5_URL || !process.env.SIMULATOR_TEST_ISSUER) throw new Error('Faltan TEST_M3_URL, TEST_M4_URL, TEST_M5_URL o SIMULATOR_TEST_ISSUER');
const pool=new Pool({connectionString:process.env.TEST_M3_URL});
const freePort=()=>new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
async function wait(base){for(let i=0;i<300;i++){try{if((await fetch(base+'/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Servicio no disponible: '+base);}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const p95=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.ceil(.95*s.length)-1];};

test('partida completa con 30 jugadores: eventos ≤ 1 s, puntaje en el servidor, reporte y cierre administrativo',{timeout:120000},async()=>{
 const [simPort,m3Port,m4Port,m5Port]=await Promise.all([freePort(),freePort(),freePort(),freePort()]);
 const sim=`http://127.0.0.1:${simPort}`,m3=`http://127.0.0.1:${m3Port}`,m4=`http://127.0.0.1:${m4Port}`,m5=`http://127.0.0.1:${m5Port}`;
 const serviceToken='test-servicio-aleatorio-32-caracteres',internal='interno-'.padEnd(40,'x'),origin='http://192.168.1.20:8080',csrf='a'.repeat(43),quiz='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const procs=[]; const games=[];
 const run=(file,env)=>{const p=spawn(process.execPath,[file],{env:{...process.env,NODE_ENV:'development',...env},stdio:'ignore'});procs.push(p);return p;};
 const common={A_JWKS_URL:sim+'/api/v1/auth/jwks',A_ACCOUNTS_URL:sim+'/internal/v1/accounts',A_JWT_ISSUER:process.env.SIMULATOR_TEST_ISSUER,A_JWT_AUDIENCE:'cuestionarios-b',A_SERVICE_TOKEN:serviceToken,
  A_QUIZZES_URL:sim+'/internal/v1/quizzes',B_PUBLIC_ORIGIN:'http://localhost:8080',B_ALLOW_LAN_ORIGINS:'true',B_INTERNAL_TOKEN:internal};
 try {
  run('simulator/server.js',{PORT:String(simPort),ALLOW_DEV_SIMULATOR:'true',SERVICE_TOKEN:serviceToken});
  await wait(sim);
  run('dist/main.js',{...common,SERVICE_NAME:'m3',PORT:String(m3Port),DATABASE_URL:process.env.TEST_M3_URL,M4_INTERNAL_URL:m4});
  run('dist/main.js',{SERVICE_NAME:'m4',PORT:String(m4Port),DATABASE_URL:process.env.TEST_M4_URL,M3_INTERNAL_URL:m3,B_INTERNAL_TOKEN:internal});
  run('dist/main.js',{...common,SERVICE_NAME:'m5',PORT:String(m5Port),DATABASE_URL:process.env.TEST_M5_URL,M3_INTERNAL_URL:m3});
  await Promise.all([wait(m3),wait(m4),wait(m5)]);
  const teacherToken=(await (await fetch(sim+'/dev/token?as=teacher')).json()).access_token;
  const adminToken=(await (await fetch(sim+'/dev/token?as=admin')).json()).access_token;
  const teacher={cookie:`cv_acceso=${teacherToken}; cv_csrf=${csrf}`,origin,'x-csrf-token':csrf,'content-type':'application/json'};
  const admin={cookie:`cv_acceso=${adminToken}; cv_csrf=${csrf}`,origin,'x-csrf-token':csrf,'content-type':'application/json'};
  const post=(url,headers,body)=>fetch(url,{method:'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});

  // Un origen de Internet no se acepta aunque la LAN esté permitida.
  assert.equal((await post(m3+'/api/v1/games',{...teacher,origin:'https://atacante.example'},{quiz_id:quiz})).status,403);
  const created=await (await post(m3+'/api/v1/games',teacher,{quiz_id:quiz})).json(); games.push(created.gameId);
  const {gameId,pin}=created;
  // RF-08: 30 jugadores; el 31 recibe «Sala llena».
  const players=await Promise.all(Array.from({length:30},(_,i)=>post(m3+'/api/v1/games/join',{'content-type':'application/json'},{pin,nickname:`Jugador${String(i+1).padStart(2,'0')}`}).then(r=>r.json())));
  assert.equal(players.filter(p=>p.token).length,30);
  const full=await post(m3+'/api/v1/games/join',{'content-type':'application/json'},{pin,nickname:'Jugador31'});
  assert.equal(full.status,400); assert.match((await full.json()).message,/llena/);
  // RF-07: bloquear y expulsar (la expulsión se audita y el jugador ve su estado).
  assert.equal((await post(`${m3}/api/v1/games/${gameId}/lock`,teacher,{locked:true})).status,201);
  assert.equal((await post(`${m3}/api/v1/games/${gameId}/lock`,teacher,{locked:false})).status,201);
  const expelled=players.pop();
  assert.equal((await post(`${m3}/api/v1/games/${gameId}/participants/${expelled.participantId}/expel`,teacher)).status,201);
  assert.equal((await (await fetch(`${m3}/api/v1/games/${gameId}/participant`,{headers:{authorization:'Bearer '+expelled.token}})).json()).state,'EXPELLED');

  // Cada jugador escucha el flujo de eventos y pide su vista al recibir un cambio.
  const seen=new Map(),controllers=[];
  await Promise.all(players.map(async p=>{
   const c=new AbortController(); controllers.push(c);
   const res=await fetch(`${m3}/api/v1/games/${gameId}/events`,{headers:{authorization:'Bearer '+p.token},signal:c.signal});
   assert.equal(res.status,200); assert.match(res.headers.get('content-type'),/text\/event-stream/);
   (async()=>{try{const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buf='';for(;;){const {value,done}=await reader.read();if(done)break;buf+=value;let i;while((i=buf.indexOf('\n\n'))>=0){const b=buf.slice(0,i);buf=buf.slice(i+2);if(/event: change/.test(b)){const v=await (await fetch(`${m3}/api/v1/games/${gameId}/participant`,{headers:{authorization:'Bearer '+p.token}})).json();if(v.round&&!seen.has(p.token+v.round.id))seen.set(p.token+v.round.id,{at:Date.now(),round:v.round});}}}}catch{}})();
  }));
  await sleep(300);
  const latencies=[];
  for(let q=1;q<=5;q++){
   const t0=Date.now();
   const open=await post(`${m3}/api/v1/games/${gameId}/rounds`,teacher); assert.equal(open.status,201,'abrir pregunta '+q);
   const round=await open.json();
   for(let i=0;i<50 && players.some(p=>!seen.has(p.token+round.roundId));i++) await sleep(20);
   for(const p of players){const s=seen.get(p.token+round.roundId);assert.ok(s,'el jugador vio la pregunta');latencies.push(s.at-t0);assert.ok(!JSON.stringify(s.round).includes('correct_answer'));}
   const answer=round.question.type==='SINGLE_CHOICE'?{option_id:'a'}:round.question.type==='TRUE_FALSE'?{value:true}:round.question.type==='MULTIPLE_CHOICE'?{option_ids:['a','c']}
    :round.question.type==='MATCHING'?{pairs:[{left_id:'l1',right_id:'r1'},{left_id:'l2',right_id:'r2'}]}:{text:'websocket'};
   // La mitad responde bien; el resto, mal (salvo en verdadero/falso). Todos responden: la pregunta se cierra sola.
   const results=await Promise.all(players.map((p,i)=>post(`${m3}/api/v1/games/${gameId}/rounds/${round.roundId}/answers`,{authorization:'Bearer '+p.token,'content-type':'application/json'},i%2===0||round.question.type==='TRUE_FALSE'?answer:round.question.type==='SHORT_ANSWER'?{text:'http'}:round.question.type==='SINGLE_CHOICE'?{option_id:'b'}:round.question.type==='MULTIPLE_CHOICE'?{option_ids:['b']}:{pairs:[{left_id:'l1',right_id:'r2'},{left_id:'l2',right_id:'r1'}]})));
   assert.ok(results.every(r=>r.status===201),'todas las respuestas aceptadas');
   let view; for(let i=0;i<60;i++){view=await (await fetch(`${m3}/api/v1/games/${gameId}/teacher`,{headers:teacher})).json(); if(view.state==='ROUND_RANKING'&&view.results?.status==='ready')break; await sleep(100);}
   assert.equal(view.state,'ROUND_RANKING'); assert.equal(view.answeredCount,29); assert.equal(view.results.status,'ready');
   assert.equal(view.reveal.correct,round.question.type==='TRUE_FALSE'?29:15);
   const me=await (await fetch(`${m3}/api/v1/games/${gameId}/participant`,{headers:{authorization:'Bearer '+players[0].token}})).json();
   assert.equal(me.mine.correct,true); assert.ok(me.results.me.lastPoints>=500); assert.ok(me.results.ranking.length<=5);
  }
  for(const c of controllers) c.abort();
  // RNF-01: la pregunta llega a todos los dispositivos en ≤ 1 s (p95).
  assert.ok(p95(latencies)<=1000,`p95 ${p95(latencies)} ms`);
  assert.equal((await post(`${m3}/api/v1/games/${gameId}/finish`,teacher)).status,201);
  const report=await (await fetch(`${m3}/api/v1/games/${gameId}/teacher`,{headers:teacher})).json();
  assert.equal(report.state,'FINISHED'); assert.equal(report.pin,null); assert.equal(report.results.questions.length,5);
  assert.deepEqual(report.results.questions.map(q=>q.accuracy),[51.72,100,51.72,51.72,51.72]);
  const history=await (await fetch(`${m3}/api/v1/games/history`,{headers:teacher})).json();
  assert.ok(history.items.some(g=>g.gameId===gameId&&g.state==='FINISHED'));

  // RF-12: el administrador (M5) monitorea y finaliza otra partida con motivo; el docente no puede usar el monitoreo.
  const second=await (await post(m3+'/api/v1/games',teacher,{quiz_id:quiz})).json(); games.push(second.gameId);
  const kid=await (await post(m3+'/api/v1/games/join',{'content-type':'application/json'},{pin:second.pin,nickname:'Visitante'})).json();
  assert.equal((await fetch(m5+'/api/v1/games/admin/monitor',{headers:teacher})).status,401);
  const monitor=await (await fetch(m5+'/api/v1/games/admin/monitor',{headers:admin})).json();
  const row=monitor.items.find(g=>g.gameId===second.gameId); assert.equal(row.pin,second.pin); assert.equal(row.players,1);
  assert.ok(monitor.summary.active>=1);
  assert.equal((await post(`${m5}/api/v1/games/admin/${second.gameId}/interrupt`,admin,{reason:''})).status,400);
  assert.equal((await post(`${m5}/api/v1/games/admin/${second.gameId}/interrupt`,admin,{reason:'Apodos ofensivos en la sala'})).status,201);
  const kidView=await (await fetch(`${m3}/api/v1/games/${second.gameId}/participant`,{headers:{authorization:'Bearer '+kid.token}})).json();
  assert.equal(kidView.state,'INTERRUPTED'); assert.equal(kidView.interruptReason,'Apodos ofensivos en la sala');
  const audit=await (await fetch(m5+'/api/v1/games/admin/audit',{headers:admin})).json();
  assert.ok(audit.items.some(a=>a.gameId===second.gameId&&a.action==='INTERRUPT'&&a.role==='ADMINISTRADOR'));
  assert.ok(audit.items.some(a=>a.gameId===gameId&&a.action==='EXPEL'));
  // /internal nunca acepta llamadas sin la credencial de servicio.
  assert.equal((await fetch(m3+'/internal/v1/admin/monitor')).status,401);
 } finally {
  for(const id of games){await pool.query('DELETE FROM game_audit WHERE game_id=$1',[id]);await pool.query('DELETE FROM games WHERE id=$1',[id]);}
  const m4pool=new Pool({connectionString:process.env.TEST_M4_URL});for(const id of games){await m4pool.query('DELETE FROM results WHERE game_id=$1',[id]);await m4pool.query('DELETE FROM scored_rounds WHERE game_id=$1',[id]);}await m4pool.end();
  await pool.end(); for(const p of procs) p.kill();
 }
});
