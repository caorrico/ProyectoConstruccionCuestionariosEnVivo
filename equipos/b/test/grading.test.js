const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isCorrect,scoreAnswer,normalizeShortAnswer}=require('../dist/grading');
const q=(type,correct_answer)=>({id:'q',order:1,prompt:'Pregunta',time_limit_seconds:10,type,data:{},correct_answer});
test('califica los cinco tipos con coincidencia exacta y sin puntaje parcial',()=>{
 assert.equal(isCorrect(q('SINGLE_CHOICE',{option_id:'a'}),{option_id:'a'}),true);
 assert.equal(isCorrect(q('SINGLE_CHOICE',{option_id:'a'}),{option_id:'b'}),false);
 assert.equal(isCorrect(q('TRUE_FALSE',{value:true}),{value:true}),true);
 assert.equal(isCorrect(q('TRUE_FALSE',{value:true}),{value:'true'}),false);
 const multiple=q('MULTIPLE_CHOICE',{option_ids:['a','c']});
 assert.equal(isCorrect(multiple,{option_ids:['c','a']}),true);
 assert.equal(isCorrect(multiple,{option_ids:['a']}),false);
 assert.equal(isCorrect(multiple,{option_ids:['a','a','c']}),false);
 const pairs=q('MATCHING',{pairs:[{left_id:'l1',right_id:'r1'},{left_id:'l2',right_id:'r2'}]});
 assert.equal(isCorrect(pairs,{pairs:[{left_id:'l2',right_id:'r2'},{left_id:'l1',right_id:'r1'}]}),true);
 assert.equal(isCorrect(pairs,{pairs:[{left_id:'l1',right_id:'r2'},{left_id:'l2',right_id:'r1'}]}),false);
 const short=q('SHORT_ANSWER',{accepted_answers:['Mañana azul']});
 assert.equal(isCorrect(short,{text:'  MAÑÁNA   AZUL '}),true);
 assert.equal(isCorrect(short,{text:'manana azul'}),false);
 assert.equal(normalizeShortAnswer('  NIÑO\tÁRBOL '),'niño arbol');
});
test('usa el reloj del servidor y no puntúa ausencia, error ni respuesta tardía',()=>{
 const question=q('TRUE_FALSE',{value:true}),start=new Date('2026-01-01T00:00:00Z'),end=new Date('2026-01-01T00:00:10Z');
 assert.deepEqual(scoreAnswer(question,{value:true},start,end,start),{correct:true,points:1000});
 assert.deepEqual(scoreAnswer(question,{value:true},start,end,new Date('2026-01-01T00:00:05Z')),{correct:true,points:750});
 assert.deepEqual(scoreAnswer(question,{value:true},start,end,end),{correct:false,points:0});
 assert.deepEqual(scoreAnswer(question,{value:false},start,end,start),{correct:false,points:0});
 assert.deepEqual(scoreAnswer(question,null,start,end,null),{correct:false,points:0});
});
