const {test}=require('node:test'); const assert=require('node:assert/strict'); const {spawn}=require('node:child_process'); const {createServer}=require('node:net');
if (!process.env.SIMULATOR_TEST_ISSUER) throw new Error('Falta SIMULATOR_TEST_ISSUER');
const {authorizeTeacherOrAdmin}=require('../dist/identity'); const {fetchOwnedSnapshot}=require('../dist/snapshot-provider');
test('consume el snapshot del simulador con identidad efectiva y credencial de servicio',async()=>{
 const port=await new Promise((resolve,reject)=>{const server=createServer(); server.once('error',reject); server.listen(0,'127.0.0.1',()=>{const port=server.address().port; server.close(()=>resolve(port));});});
 const serviceToken='prueba-simulador-servicio-32-caracteres'; const base=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['simulator/server.js'],{env:{...process.env,NODE_ENV:'development',ALLOW_DEV_SIMULATOR:'true',SERVICE_TOKEN:serviceToken,PORT:String(port)},stdio:'ignore'});
 try {
  let ready=false; for(let i=0;i<500;i++){try{if((await fetch(base+'/health')).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,100));} assert.ok(ready);
  const credentials=await (await fetch(base+'/dev/token?as=teacher')).json();
  const principal=await authorizeTeacherOrAdmin(credentials.access_token,'DOCENTE',{jwksUrl:base+'/api/v1/auth/jwks',accountsUrl:base+'/internal/v1/accounts',issuer:process.env.SIMULATOR_TEST_ISSUER,audience:'cuestionarios-b',serviceToken});
  const config={baseUrl:base+'/internal/v1/quizzes',serviceToken,production:false};
  const snapshot=await fetchOwnedSnapshot(principal,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',config);
  assert.equal(snapshot.owner_id,principal.userId); assert.equal(snapshot.questions.length,5);
  await assert.rejects(fetchOwnedSnapshot(principal,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',{...config,serviceToken:'incorrecto'.repeat(4)}));
 } finally {child.kill();}
});
