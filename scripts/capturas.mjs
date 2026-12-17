#!/usr/bin/env node
// Recorrido real del sistema con navegador (Playwright + Google Chrome instalado) que guarda capturas de
// escritorio y celular en evidencias/capturas. Requiere el sistema levantado (iniciar.ps1) y `npm install`.
//   node scripts/capturas.mjs --url http://192.168.1.120:8080
/* global window, document */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const BASE = opt('url', 'http://127.0.0.1:8080').replace(/\/$/, '');
const DIR = opt('salida', 'evidencias/capturas');
mkdirSync(DIR, { recursive: true });
const registro = [];
const espera = ms => new Promise(r => setTimeout(r, ms));

async function foto(page, nombre, descripcion) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: false });
  registro.push({ archivo: `${nombre}.png`, descripcion });
  console.log('captura', nombre);
}

// Cliente HTTP mínimo con cookies (para sembrar datos y simular estudiantes adicionales).
class Api {
  cookies = new Map();
  async req(path, method = 'GET', body, token) {
    const h = { Accept: 'application/json', Origin: BASE };
    if (this.cookies.size) h.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (method !== 'GET' && this.cookies.has('cv_csrf')) h['X-CSRF-Token'] = this.cookies.get('cv_csrf');
    if (token) h.Authorization = `Bearer ${token}`;
    const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.cookies.set(kv.slice(0, i), kv.slice(i + 1)); }
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${JSON.stringify(d)}`);
    return d;
  }
}

const TITULO = 'Repaso rápido: Construcción de Software';
async function sembrar(api) {
  const { items } = await api.req('/api/v1/quizzes?status=PUBLICADO');
  const q = items.find(x => x.title === TITULO);
  if (q) return q.quiz_id;
  const nuevo = await api.req('/api/v1/quizzes', 'POST', { title: TITULO });
  const op = (t, i) => ({ id: `o${i}`, text: t });
  await api.req(`/api/v1/quizzes/${nuevo.quiz_id}`, 'PUT', { title: TITULO, questions: [
    { type: 'SINGLE_CHOICE', prompt: '¿Qué fase del ciclo de vida verifica que el sistema cumple los requisitos?', time_limit_seconds: 30, data: { options: ['Diseño', 'Pruebas', 'Despliegue', 'Mantenimiento'].map(op) }, correct_answer: { option_id: 'o1' } },
    { type: 'TRUE_FALSE', prompt: 'Las pruebas de integración verifican cómo colaboran varios módulos.', time_limit_seconds: 20, data: {}, correct_answer: { value: true } },
    { type: 'SINGLE_CHOICE', prompt: '¿Qué herramienta mide bugs, vulnerabilidades y deuda técnica?', time_limit_seconds: 30, data: { options: ['Docker', 'SonarQube', 'Postman', 'Figma'].map(op) }, correct_answer: { option_id: 'o1' } },
  ] });
  await api.req(`/api/v1/quizzes/${nuevo.quiz_id}/publish`, 'POST');
  return nuevo.quiz_id;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const escritorio = await browser.newContext({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 1, locale: 'es-EC' });
const movil = () => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-EC' });

try {
  // ---------- Acceso (PRT-01 a PRT-08)
  const d = await escritorio.newPage();
  await d.goto(`${BASE}/cuentas/ingresar`); await d.getByRole('heading', { name: 'Iniciar sesión' }).waitFor();
  await foto(d, '01-inicio-sesion', 'PRT-05 Inicio de sesión del docente y del administrador');
  await d.goto(`${BASE}/cuentas/registro`); await d.getByRole('heading', { name: /Crear cuenta/ }).waitFor();
  await d.getByLabel('Correo institucional').fill('docente@gmail.com'); await d.getByRole('button', { name: 'Registrarme' }).click();
  await d.waitForTimeout(800);
  await foto(d, '02-registro-validacion', 'PRT-01 Registro: solo se aceptan correos @espe.edu.ec (RN-01)');
  await d.goto(`${BASE}/cuentas/recuperar`); await d.getByRole('heading', { name: 'Recuperar contraseña' }).waitFor();
  await foto(d, '03-recuperar-contrasena', 'PRT-07 Recuperar contraseña con enlace de 1 hora');
  await d.goto(`${BASE}/cuentas/ingresar`);
  await d.getByLabel('Correo institucional').fill('docente@espe.edu.ec'); await d.getByLabel('Contraseña').fill('Incorrecta2026');
  await d.getByRole('button', { name: 'Ingresar' }).click(); await d.getByRole('alert').waitFor();
  await foto(d, '04-error-inicio-sesion', 'PRT-06 Error de inicio de sesión (RN-04 bloquea tras 5 intentos)');

  // ---------- Docente: cuestionarios (PRT-09 a PRT-14)
  const docente = new Api();
  await docente.req('/api/v1/auth/login', 'POST', { correo: 'docente@espe.edu.ec', contrasena: 'DocenteLocal2026' });
  const quizId = await sembrar(docente);
  await d.goto(`${BASE}/cuentas/ingresar`);
  await d.getByLabel('Correo institucional').fill('docente@espe.edu.ec'); await d.getByLabel('Contraseña').fill('DocenteLocal2026');
  await d.getByRole('button', { name: 'Ingresar' }).click(); await d.waitForURL('**/cuestionarios'); await d.getByText('Listos para una partida').waitFor();
  await foto(d, '05-mis-cuestionarios', 'PRT-09 Mis cuestionarios con estado, inicio de partida y últimas partidas');
  await d.goto(`${BASE}/cuestionarios/importar`); await d.waitForTimeout(600);
  await foto(d, '06-importar-archivo', 'PRT-11 Importar preguntas desde TXT, DOCX o PDF');
  await d.goto(`${BASE}/cuestionarios/${quizId}`); await d.waitForTimeout(1200);
  await foto(d, '07-editor-cuestionario', 'PRT-10/PRT-13 Editor y revisión del cuestionario');

  // ---------- Partida: sala de espera (PRT-15, PRT-22 a PRT-25)
  await d.goto(`${BASE}/partidas/nueva?quiz_id=${quizId}`); await d.getByRole('button', { name: /Abrir sala/ }).waitFor();
  await foto(d, '08-nueva-partida', 'Elegir el cuestionario publicado y abrir la sala');
  await d.getByRole('button', { name: /Abrir sala/ }).click(); await d.waitForURL('**/partidas/sala**');
  await d.getByText('PIN de la partida').first().waitFor();
  const gameId = new URL(d.url()).searchParams.get('id');
  const sala = await docente.req(`/api/v1/games/${gameId}/teacher`);
  const pin = sala.pin;

  const ctxA = await movil(); const ana = await ctxA.newPage();
  await ana.goto(`${BASE}/jugar`); await ana.getByLabel('PIN de 6 dígitos').waitFor();
  await foto(ana, '20-movil-ingresar-pin', 'PRT-22 Estudiante: ingresar PIN desde el celular');
  await ana.getByLabel('PIN de 6 dígitos').fill('000000'); await ana.getByRole('button', { name: 'Continuar' }).click();
  await ana.getByLabel('Apodo', { exact: true }).fill('Ana_ESPE'); await ana.getByRole('button', { name: '¡Entrar a la sala!' }).click();
  await ana.getByRole('alert').waitFor();
  await foto(ana, '21-movil-pin-no-valido', 'PRT-23 PIN no válido');
  await ana.getByLabel('PIN de 6 dígitos').fill(pin); await ana.getByRole('button', { name: 'Continuar' }).click();
  await ana.getByLabel('Apodo', { exact: true }).fill('Ana_ESPE');
  await foto(ana, '22-movil-elegir-apodo', 'PRT-24 Elegir apodo');
  await ana.getByRole('button', { name: '¡Entrar a la sala!' }).click(); await ana.getByText(/Ya estás dentro/).waitFor();

  const nombres = ['Karla_A', 'CamiloO', 'Andrés M', 'Sofi', 'DaniR', 'Mateo22', 'Valentina', 'JoseL', 'Pao', 'Gaby', 'Nico_V', 'Luis F', 'Emilia', 'Santi', 'Majo', 'Bryan'];
  const bots = [];
  for (const n of nombres) { const r = await new Api().req('/api/v1/games/join', 'POST', { pin, nickname: n }); bots.push(r); }
  await espera(1500);
  await foto(ana, '23-movil-sala-espera', 'PRT-25 Sala de espera del estudiante');
  await d.waitForTimeout(800);
  await foto(d, '09-sala-espera-docente', 'PRT-15 Sala de espera proyectable: PIN, dirección de la LAN y jugadores (máx. 30)');
  await d.getByRole('button', { name: /Bloquear sala/ }).click(); await d.waitForTimeout(800);
  await foto(d, '10-sala-bloqueada', 'RF-07 Sala bloqueada por el docente');
  await d.getByRole('button', { name: /Desbloquear/ }).click(); await d.waitForTimeout(500);
  await d.getByRole('button', { name: /^Bryan/ }).click(); await d.getByRole('dialog').waitFor();
  await foto(d, '11-expulsar-jugador', 'RF-07 Confirmación para expulsar a un jugador');
  await d.getByRole('button', { name: 'Expulsar', exact: true }).click(); await d.waitForTimeout(800);
  const ctxB = await movil(); const bryan = await ctxB.newPage();
  await bryan.goto(`${BASE}/jugar`);
  await bryan.evaluate(([g, t]) => localStorage.setItem('cv-partida-estudiante', JSON.stringify({ gameId: g, token: t, nickname: 'Bryan' })), [gameId, bots.at(-1).token]);
  await bryan.reload(); await bryan.getByText('Saliste de la partida').waitFor();
  await foto(bryan, '29-movil-expulsado', 'PRT-31 Estudiante expulsado');
  bots.pop();

  // ---------- Preguntas
  const responder = async (n, q, correcta) => {
    const vistas = await Promise.all(bots.map(b => new Api().req(`/api/v1/games/${gameId}/participant`, 'GET', undefined, b.token)));
    await Promise.all(bots.map((b, i) => {
      const r = vistas[i].round; if (!r) return null;
      const ops = r.question.type === 'TRUE_FALSE' ? null : r.question.data.options;
      const ok = i % 3 !== 0;
      const body = r.question.type === 'TRUE_FALSE' ? { value: ok } : { option_id: ok ? correcta : ops[(i + 2) % ops.length].id };
      return new Api().req(`/api/v1/games/${gameId}/rounds/${r.id}/answers`, 'POST', body, b.token).catch(() => null);
    }));
  };
  for (let q = 1; q <= 3; q++) {
    await d.getByRole('button', { name: q === 1 ? 'Iniciar partida ▶' : 'Siguiente pregunta ▶' }).click();
    await d.getByText('respuestas', { exact: true }).first().waitFor(); await ana.getByRole('timer').waitFor();
    if (q === 1) {
      await foto(ana, '24-movil-responder', 'PRT-26 Estudiante: responder (opciones A–D con letra y color)');
      await responder(q, null, 'o1'); await d.waitForTimeout(1200);
      await foto(d, '12-pregunta-en-curso', 'PRT-16 Pregunta en curso proyectada: tiempo y respuestas recibidas (sin revelar la correcta)');
      await ana.getByRole('button', { name: /Pruebas/ }).click(); await d.getByText(/acertaron/).first().waitFor({ timeout: 15000 });
      await ana.getByText('¡Correcto!').waitFor({ timeout: 15000 }); await ana.getByText(/\+\d+ puntos/).waitFor({ timeout: 15000 });
      await foto(ana, '25-movil-correcto', 'PRT-28 Resultado correcto con puntos y posición');
      await d.getByText('Top 5').waitFor({ timeout: 15000 });
      await foto(d, '13-resultado-pregunta', 'PRT-17 Resultado de la pregunta: respuesta correcta, distribución y top 5');
    } else if (q === 2) {
      await ana.getByRole('button', { name: /Falso/ }).click(); await ana.getByText('¡Respuesta enviada!').waitFor().catch(() => null);
      await foto(ana, '26-movil-respuesta-enviada', 'PRT-27 Respuesta enviada').catch(() => null);
      await responder(q, null, null); await ana.getByText('Incorrecto').waitFor({ timeout: 15000 }); await ana.getByText(/\+\d+ puntos/).waitFor({ timeout: 15000 });
      await foto(ana, '27-movil-incorrecto', 'PRT-29 Resultado incorrecto y respuesta correcta');
      await d.getByText('Top 5').waitFor({ timeout: 15000 });
    } else {
      await responder(q, null, 'o1'); await ana.getByRole('button', { name: /SonarQube/ }).click();
      await d.getByText('Top 5').waitFor({ timeout: 15000 });
    }
  }
  await d.getByRole('button', { name: /Mostrar podio/ }).click(); await d.getByRole('heading', { name: 'Podio' }).waitFor();
  await d.waitForTimeout(1200); await d.evaluate(() => window.scrollTo(0, 0));
  await foto(d, '14-podio', 'PRT-18 Podio final');
  await d.evaluate(() => document.querySelector('.metricas')?.scrollIntoView({ block: 'start' }));
  await foto(d, '15-reporte-partida', 'PRT-19 Reporte de acierto por pregunta con descarga CSV');
  const [descarga] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: /Descargar CSV/ }).click()]);
  await descarga.saveAs(`${DIR}/reporte-partida.csv`);
  await ana.getByText('¡Partida terminada!').waitFor({ timeout: 15000 }); await ana.waitForTimeout(1200);
  await foto(ana, '28-movil-posicion-final', 'PRT-30 Posición final y podio en el celular');
  await d.goto(`${BASE}/partidas/historial`); await d.getByRole('heading', { name: 'Historial y reportes' }).waitFor(); await d.waitForTimeout(500);
  await foto(d, '16-historial', 'PRT-20 Historial de partidas');
  await d.goto(`${BASE}/cuestionarios`); await d.waitForTimeout(1200);
  await foto(d, '05b-mis-cuestionarios-con-partidas', 'PRT-09 Panel del docente con las últimas partidas');

  // ---------- Administración (PRT-32 a PRT-36)
  const activa = await docente.req('/api/v1/games', 'POST', { quiz_id: quizId });
  for (const n of ['Invitado1', 'Invitado2', 'Invitado3']) await new Api().req('/api/v1/games/join', 'POST', { pin: activa.pin, nickname: n });
  const ctxAdm = await browser.newContext({ viewport: { width: 1366, height: 820 }, locale: 'es-EC' }); const a = await ctxAdm.newPage();
  await a.goto(`${BASE}/cuentas/ingresar`);
  await a.getByLabel('Correo institucional').fill('admin@espe.edu.ec'); await a.getByLabel('Contraseña').fill('AdminLocal2026');
  await a.getByRole('button', { name: 'Ingresar' }).click(); await a.waitForURL('**/cuentas/administracion'); await a.waitForTimeout(1200);
  await foto(a, '17-admin-cuentas', 'PRT-32 Administración de cuentas docentes');
  await a.goto(`${BASE}/admin/partidas`); await a.getByText('Partidas activas', { exact: true }).first().waitFor(); await a.waitForTimeout(1500);
  await foto(a, '18-admin-monitoreo', 'PRT-34 Monitoreo de partidas activas (se actualiza cada 5 s)');
  await a.getByRole('button', { name: 'Finalizar', exact: true }).first().click(); await a.getByLabel(/Motivo/).fill('Prueba de cierre administrativo en el aula');
  await foto(a, '19-admin-finalizar', 'PRT-35 Finalizar partida indicando el motivo');
  await a.getByRole('button', { name: 'Finalizar partida', exact: true }).click(); await a.waitForTimeout(1200);
  await a.getByRole('tab', { name: 'Registro de acciones' }).click(); await a.waitForTimeout(1500);
  await foto(a, '19b-admin-registro', 'PRT-36 Registro de acciones auditadas');
  const prof = await escritorio.newPage(); await prof.goto(`${BASE}/partidas/sala?id=${activa.gameId}`); await prof.waitForTimeout(1500);
  await foto(prof, '16b-partida-finalizada-admin', 'PRT-21 Aviso al docente: partida finalizada por el administrador');

  // ---------- Vistas móviles del docente y de acceso
  const ctxM = await movil(); const m = await ctxM.newPage();
  await m.goto(`${BASE}/cuentas/ingresar`); await m.waitForTimeout(600);
  await foto(m, '30-movil-inicio-sesion', 'Inicio de sesión en celular (360–390 px)');
  await m.getByLabel('Correo institucional').fill('docente@espe.edu.ec'); await m.getByLabel('Contraseña').fill('DocenteLocal2026');
  await m.getByRole('button', { name: 'Ingresar' }).click(); await m.waitForURL('**/cuestionarios'); await m.waitForTimeout(1200);
  await foto(m, '31-movil-mis-cuestionarios', 'Panel del docente en celular');
  await m.goto(`${BASE}/partidas/historial`); await m.waitForTimeout(1000);
  await foto(m, '32-movil-historial', 'Historial en celular (tabla adaptada a tarjetas)');
} finally {
  writeFileSync(`${DIR}/indice.json`, JSON.stringify(registro, null, 2));
  await browser.close();
}
console.log(`${registro.length} capturas en ${DIR}`);
