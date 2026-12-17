import { test, expect } from '@playwright/test';

test('el docente crea una sala y abre la primera pregunta',async({page})=>{
 let opened=false;
 await page.route('**/api/v1/quizzes?status=PUBLICADO',route=>route.fulfill({json:{items:[{quiz_id:'quiz-1',title:'Repaso'}]}}));
 await page.route('**/api/v1/games**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/v1/games') {expect(route.request().postDataJSON()).toEqual({quiz_id:'quiz-1'});return route.fulfill({json:{gameId:'game-1',pin:'123456'}});}
  if(path.endsWith('/rounds')) {opened=true;return route.fulfill({json:{roundId:'round-1'}});}
  return route.fulfill({json:{gameId:'game-1',pin:'123456',title:'Repaso',state:opened?'QUESTION_OPEN':'WAITING',totalQuestions:1,questionOrder:opened?1:0,participants:[{id:'p1',nickname:'Luna'}]}});
 });
 await page.goto('/partidas/nueva');
 await page.getByLabel('Cuestionario').selectOption('quiz-1');
 await page.getByRole('button',{name:'Crear sala'}).click();
 await expect(page.getByText('123456')).toBeVisible();
 await expect(page.getByText('Luna')).toBeVisible();
 await page.getByRole('button',{name:'Iniciar primera pregunta'}).click();
 await expect(page.getByText('La pregunta se cerrará cuando termine el tiempo.')).toBeVisible();
});
