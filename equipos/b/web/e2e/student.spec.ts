import { test, expect } from '@playwright/test';

const options=[{id:'a',text:'Uno'},{id:'b',text:'Dos'},{id:'c',text:'Tres'}];
const cases=[
 {type:'SINGLE_CHOICE',data:{options:options.slice(0,2)},answer:{option_id:'a'}},
 {type:'TRUE_FALSE',data:{},answer:{value:true}},
 {type:'MULTIPLE_CHOICE',data:{options},answer:{option_ids:['a','b']}},
 {type:'MATCHING',data:{left:[{id:'l1',text:'Primero'},{id:'l2',text:'Segundo'}],right:[{id:'r1',text:'Rojo'},{id:'r2',text:'Azul'}]},answer:{pairs:[{left_id:'l1',right_id:'r1'},{left_id:'l2',right_id:'r2'}]}},
 {type:'SHORT_ANSWER',data:{},answer:{text:'hola'}},
];
for(const item of cases) test(`estudiante responde ${item.type} y recupera su estado`,async({page})=>{
 let answered=false;
 await page.route('**/api/v1/games/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/join')) return route.fulfill({json:{gameId:'demo',token:'token'}});
  if(path.endsWith('/answers')) { expect(route.request().postDataJSON()).toEqual(item.answer); answered=true; return route.fulfill({json:{accepted:true}}); }
  return route.fulfill({json:{nickname:'Luna',state:'QUESTION_OPEN',round:{id:'ronda',closesAt:new Date(Date.now()+60000).toISOString(),answered,question:{id:'q',order:1,prompt:'Pregunta de prueba',type:item.type,data:item.data}}}});
 });
 await page.goto('/jugar');
 await page.getByLabel('PIN de la partida').fill('123456'); await page.getByLabel('Tu apodo').fill('Luna'); await page.getByRole('button',{name:'Unirme a la partida'}).click();
 await expect(page.getByRole('heading',{name:'Pregunta de prueba'})).toBeVisible();
 if(item.type==='SINGLE_CHOICE') await page.getByLabel('Uno').check();
 if(item.type==='TRUE_FALSE') await page.getByLabel('Verdadero').check();
 if(item.type==='MULTIPLE_CHOICE') {await page.getByRole('checkbox',{name:'Uno'}).check();await page.getByRole('checkbox',{name:'Dos'}).check();}
 if(item.type==='MATCHING') {await page.getByRole('combobox',{name:'Primero'}).selectOption('r1');await page.getByRole('combobox',{name:'Segundo'}).selectOption('r2');}
 if(item.type==='SHORT_ANSWER') await page.getByLabel('Tu respuesta').fill('hola');
 await page.getByRole('button',{name:'Enviar respuesta'}).click();
 await expect(page.getByText('¡Respuesta registrada!',{exact:false})).toBeVisible();
 await page.reload(); await expect(page.getByText('¡Respuesta registrada!',{exact:false})).toBeVisible();
});
