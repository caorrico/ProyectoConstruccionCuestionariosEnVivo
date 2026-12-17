const {test}=require('node:test'); const assert=require('node:assert/strict');
const {fetchOwnedSnapshot,createRoomFromProvider}=require('../dist/snapshot-provider');
const owner='11111111-1111-4111-8111-111111111111',quiz='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',principal={userId:owner,roles:['DOCENTE']};
const config={baseUrl:'http://a.test/internal/v1/quizzes/',serviceToken:'x'.repeat(32),production:false};
const snapshot={quiz_id:quiz,owner_id:owner,version_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',title:'Prueba',questions:[{id:'00000000-0000-4000-8000-000000000001',order:1,prompt:'Ejemplo',time_limit_seconds:30,type:'TRUE_FALSE',data:{},correct_answer:{value:true}}]};
test('deriva el propietario autenticado y no expone el snapshot al crear sala',async()=>{
 const old=global.fetch; let captured,inserted;
 global.fetch=async(url,options)=>{captured={url:String(url),options}; return Response.json(snapshot);};
 const pool={query:async(sql,params)=>{if(sql.startsWith('INSERT INTO games')) inserted={sql,params}; return {rowCount:1};}};
 try {
  const room=await createRoomFromProvider(pool,principal,quiz,config);
  assert.match(captured.url,/\/internal\/v1\/quizzes\/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\/published-snapshot\?owner_id=11111111-1111-4111-8111-111111111111$/);
  assert.equal(captured.options.headers.authorization,'Bearer '+config.serviceToken); assert.equal(captured.options.redirect,'error');
  assert.equal(inserted.params[1],owner); assert.match(room.pin,/^\d{6}$/); assert.deepEqual(Object.keys(room).sort(),['gameId','pin']);
 } finally {global.fetch=old;}
});
test('rechaza proveedor no disponible, credenciales inválidas, propietario o tipos incorrectos',async()=>{
 const old=global.fetch;
 try {
  global.fetch=async()=>new Response('',{status:404}); await assert.rejects(fetchOwnedSnapshot(principal,quiz,config));
  global.fetch=async()=>new Response('a'.repeat(1024*1024+1)); await assert.rejects(fetchOwnedSnapshot(principal,quiz,config));
  global.fetch=async()=>{throw Error('servicio inaccesible');}; await assert.rejects(fetchOwnedSnapshot(principal,quiz,config));
  global.fetch=async()=>Response.json({...snapshot,owner_id:'22222222-2222-4222-8222-222222222222'}); await assert.rejects(fetchOwnedSnapshot(principal,quiz,config));
  global.fetch=async()=>Response.json({...snapshot,questions:[{...snapshot.questions[0],type:'DESCONOCIDO'}]}); await assert.rejects(fetchOwnedSnapshot(principal,quiz,config));
  await assert.rejects(fetchOwnedSnapshot(principal,quiz,{...config,serviceToken:'corta'}));
  await assert.rejects(fetchOwnedSnapshot(principal,quiz,{...config,production:true}));
  await assert.rejects(fetchOwnedSnapshot(principal,'../../otro',config));
  await assert.rejects(fetchOwnedSnapshot({...principal,roles:['ADMINISTRADOR']},quiz,config));
 } finally {global.fetch=old;}
});
