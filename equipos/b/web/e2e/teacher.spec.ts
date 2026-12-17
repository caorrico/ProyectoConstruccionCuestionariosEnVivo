import { test, expect } from '@playwright/test';

test('el docente abre la sala, ve el PIN y lanza la primera pregunta', async ({ page }) => {
  let opened = false;
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user_id: 'u', correo: 'docente@espe.edu.ec', nombres: 'Mayra', apellidos: 'Alvarez', roles: ['DOCENTE'] } }));
  await page.route('**/api/v1/quizzes?status=PUBLICADO', route => route.fulfill({ json: { items: [{ quiz_id: 'quiz-1', title: 'Repaso' }] } }));
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route('**/api/v1/games**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/events')) return route.fulfill({ status: 503, json: {} });
    if (path === '/api/v1/games/config') return route.fulfill({ json: { joinUrl: 'http://192.168.1.20:8080/jugar' } });
    if (path === '/api/v1/games') { expect(route.request().postDataJSON()).toEqual({ quiz_id: 'quiz-1' }); return route.fulfill({ json: { gameId: id, pin: '123456' } }); }
    if (path.endsWith('/rounds')) { opened = true; return route.fulfill({ json: { roundId: 'r' } }); }
    const now = Date.now();
    return route.fulfill({ json: { gameId: id, pin: '123456', title: 'Repaso', state: opened ? 'QUESTION_OPEN' : 'WAITING', locked: false, totalQuestions: 1, questionOrder: opened ? 1 : 0,
      serverTime: new Date(now).toISOString(), createdAt: new Date(now).toISOString(), opensAt: new Date(now).toISOString(), closesAt: new Date(now + 20000).toISOString(), answeredCount: 0,
      participants: [{ id: 'p1', nickname: 'Luna', online: true, answered: false }],
      question: opened ? { id: 'q', order: 1, prompt: '¿Capital de Ecuador?', type: 'SINGLE_CHOICE', time_limit_seconds: 20, data: { options: [{ id: 'a', text: 'Quito' }, { id: 'b', text: 'Lima' }] } } : undefined } });
  });
  await page.goto('/partidas/nueva?quiz_id=quiz-1');
  await page.getByRole('button', { name: /Abrir sala/ }).click();
  await expect(page.getByText('123 456')).toBeVisible();
  await expect(page.getByRole('button', { name: /Luna/ })).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar partida ▶' }).click();
  await expect(page.getByRole('heading', { name: '¿Capital de Ecuador?' })).toBeVisible();
  await expect(page.getByText('0 / 1')).toBeVisible();
});
