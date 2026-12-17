#!/usr/bin/env node
// Cuestionarios en Vivo · siembra de datos de demostración y prueba de carga (RNF-01, RNF-02, OBJ-03).
// Sin dependencias: Node 20 o superior.
//
//   node scripts/demo.mjs --solo-sembrar                 publica el cuestionario de ejemplo
//   node scripts/demo.mjs --jugadores 30                 partida completa con 30 estudiantes simulados
//   node scripts/demo.mjs --jugadores 30 --partidas 3    tres partidas simultáneas (90 clientes)
//   opciones: --url http://127.0.0.1:8080 --preguntas 10 --salida evidencias/carga.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const BASE = opt('url', process.env.DEMO_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '');
const JUGADORES = Math.min(30, Number(opt('jugadores', 30)));
const PARTIDAS = Number(opt('partidas', 1));
const PREGUNTAS = Number(opt('preguntas', 10));
const SALIDA = opt('salida', '');
const SOLO_SEMBRAR = args.includes('--solo-sembrar');
const DOCENTE = { correo: process.env.DEMO_DOCENTE ?? 'docente@espe.edu.ec', contrasena: process.env.DEMO_DOCENTE_CLAVE ?? 'DocenteLocal2026' };
const TITULO = 'Repaso: Ingeniería de Software (demo)';

class Sesion {
  cookies = new Map();
  async fetch(path, { method = 'GET', body, headers = {} } = {}) {
    const h = { Accept: 'application/json', Origin: BASE, ...headers };
    if (this.cookies.size) h.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (method !== 'GET' && this.cookies.has('cv_csrf')) h['X-CSRF-Token'] = this.cookies.get('cv_csrf');
    const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.cookies.set(kv.slice(0, i), kv.slice(i + 1)); }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
    return data;
  }
}

const PREGUNTAS_DEMO = [
  ['¿Qué fase del ciclo de vida verifica que el sistema cumple los requisitos?', ['Diseño', 'Pruebas', 'Despliegue', 'Mantenimiento'], 1],
  ['¿Qué artefacto de Scrum contiene el trabajo priorizado del producto?', ['Product Backlog', 'Burndown', 'Incremento', 'Definition of Done'], 0],
  ['Un requisito no funcional describe…', ['Una pantalla', 'Una cualidad del sistema', 'Un caso de uso', 'Un actor'], 1],
  ['¿Qué diagrama UML muestra actores y casos de uso?', ['Clases', 'Secuencia', 'Casos de uso', 'Despliegue'], 2],
  ['¿Qué práctica integra el código varias veces al día?', ['Integración continua', 'Pair programming', 'Refactorización', 'TDD'], 0],
  ['En Git, ¿qué comando crea una rama nueva y cambia a ella?', ['git merge', 'git switch -c', 'git push', 'git stash'], 1],
  ['¿Qué tipo de prueba verifica una unidad aislada de código?', ['Aceptación', 'Sistema', 'Unitaria', 'Carga'], 2],
  ['¿Qué métrica de SonarQube mide el código repetido?', ['Cobertura', 'Duplicación', 'Complejidad', 'Deuda'], 1],
  ['La matriz de trazabilidad relaciona…', ['Requisitos y pruebas', 'Costos y tiempos', 'Riesgos y personas', 'Servidores y redes'], 0],
  ['¿Qué principio SOLID pide depender de abstracciones?', ['Responsabilidad única', 'Abierto/cerrado', 'Sustitución de Liskov', 'Inversión de dependencias'], 3],
  ['¿Qué patrón separa modelo, vista y controlador?', ['MVC', 'Singleton', 'Observer', 'Adapter'], 0],
  ['¿Qué significa API?', ['Interfaz de programación de aplicaciones', 'Aplicación principal integrada', 'Algoritmo de procesos internos', 'Archivo de parámetros'], 0],
];

function cuestionario() {
  const preguntas = PREGUNTAS_DEMO.slice(0, Math.min(PREGUNTAS, PREGUNTAS_DEMO.length)).map(([prompt, opciones, ok]) => ({
    type: 'SINGLE_CHOICE', prompt, time_limit_seconds: 20,
    data: { options: opciones.map((text, i) => ({ id: `o${i + 1}`, text })) }, correct_answer: { option_id: `o${ok + 1}` },
  }));
  preguntas.push(
    { type: 'TRUE_FALSE', prompt: 'Las pruebas de regresión se ejecutan después de un cambio.', time_limit_seconds: 15, data: {}, correct_answer: { value: true } },
    { type: 'MULTIPLE_CHOICE', prompt: 'Selecciona las metodologías ágiles.', time_limit_seconds: 25, data: { options: [{ id: 'a', text: 'Scrum' }, { id: 'b', text: 'Kanban' }, { id: 'c', text: 'Cascada' }] }, correct_answer: { option_ids: ['a', 'b'] } },
  );
  return preguntas;
}

async function sembrar(docente) {
  const { items } = await docente.fetch('/api/v1/quizzes?status=PUBLICADO');
  const existente = items.find(q => q.title === TITULO);
  if (existente) return existente.quiz_id;
  const q = await docente.fetch('/api/v1/quizzes', { method: 'POST', body: { title: TITULO } });
  await docente.fetch(`/api/v1/quizzes/${q.quiz_id}`, { method: 'PUT', body: { title: TITULO, questions: cuestionario() } });
  await docente.fetch(`/api/v1/quizzes/${q.quiz_id}/publish`, { method: 'POST' });
  return q.quiz_id;
}

const espera = ms => new Promise(r => setTimeout(r, ms));
const p = (arr, q) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]; };

/** Estudiante simulado: escucha el flujo de eventos como el navegador y registra cuándo ve cada pregunta. */
class Jugador {
  constructor(gameId, token, nombre) { Object.assign(this, { gameId, token, nombre, vistas: new Map(), errores: 0, respondidas: 0, control: new AbortController() }); }
  async vista() {
    const res = await fetch(`${BASE}/api/v1/games/${this.gameId}/participant`, { headers: { Authorization: `Bearer ${this.token}` } });
    if (!res.ok) { this.errores++; return null; }
    return res.json();
  }
  async escuchar(alVer) {
    const refrescar = async () => { const v = await this.vista().catch(() => { this.errores++; return null; }); if (v?.round && !this.vistas.has(v.round.id)) { this.vistas.set(v.round.id, Date.now()); alVer(this, v.round); } };
    try {
      const res = await fetch(`${BASE}/api/v1/games/${this.gameId}/events`, { headers: { Authorization: `Bearer ${this.token}` }, signal: this.control.signal });
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let i;
        while ((i = buffer.indexOf('\n\n')) >= 0) { const bloque = buffer.slice(0, i); buffer = buffer.slice(i + 2); if (/event: (change|ready)/.test(bloque)) void refrescar(); }
      }
    } catch (e) { if (e.name !== 'AbortError') this.errores++; }
  }
  async responder(round) {
    await espera(500 + Math.random() * 3000);
    const opciones = round.question.type === 'TRUE_FALSE' ? null : round.question.data.options;
    const body = round.question.type === 'TRUE_FALSE' ? { value: Math.random() < .7 }
      : round.question.type === 'MULTIPLE_CHOICE' ? { option_ids: opciones.slice(0, 2).map(o => o.id) }
      : { option_id: opciones[Math.floor(Math.random() * opciones.length)].id };
    const res = await fetch(`${BASE}/api/v1/games/${this.gameId}/rounds/${round.id}/answers`, { method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) this.respondidas++; else this.errores++;
  }
}

async function partida(docente, quizId, n) {
  const { gameId, pin } = await docente.fetch('/api/v1/games', { method: 'POST', body: { quiz_id: quizId } });
  const jugadores = await Promise.all(Array.from({ length: JUGADORES }, async (_, i) => {
    const r = await (await fetch(`${BASE}/api/v1/games/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, nickname: `Bot${n}_${String(i + 1).padStart(2, '0')}` }) })).json();
    if (!r.token) throw new Error(`No se pudo unir el jugador ${i + 1}: ${JSON.stringify(r)}`);
    return new Jugador(gameId, r.token, `Bot${n}_${i + 1}`);
  }));
  const intentoExtra = await fetch(`${BASE}/api/v1/games/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, nickname: `Extra${n}` }) });
  const salaLlena = !intentoExtra.ok && /llena/.test(JSON.stringify(await intentoExtra.json().catch(() => ({}))));
  const latencias = [];
  const aperturas = new Map();
  for (const j of jugadores) void j.escuchar((jug, round) => { const t0 = aperturas.get(round.question.order); if (t0) latencias.push(jug.vistas.get(round.id) - t0); void jug.responder(round); });
  await espera(800);
  const sala = await docente.fetch(`/api/v1/games/${gameId}/teacher`);
  for (let q = 1; q <= sala.totalQuestions; q++) {
    // Latencia RNF-01: desde que el docente pide abrir la pregunta hasta que cada estudiante la tiene en pantalla.
    aperturas.set(q, Date.now());
    await docente.fetch(`/api/v1/games/${gameId}/rounds`, { method: 'POST' });
    let v;
    for (let k = 0; k < 120; k++) { await espera(500); v = await docente.fetch(`/api/v1/games/${gameId}/teacher`); if (v.state === 'ROUND_RANKING' && v.results?.status === 'ready') break; }
    process.stdout.write(`  partida ${n} · pregunta ${q}/${sala.totalQuestions} · ${v.answeredCount}/${v.participants.length} respuestas\n`);
  }
  await docente.fetch(`/api/v1/games/${gameId}/finish`, { method: 'POST' });
  const final = await docente.fetch(`/api/v1/games/${gameId}/teacher`);
  for (const j of jugadores) j.control.abort();
  const vistasFinales = await Promise.all(jugadores.slice(0, 3).map(j => j.vista()));
  return {
    gameId, pin, jugadores: jugadores.length, salaLlenaAlJugador31: salaLlena,
    respuestas: jugadores.reduce((s, j) => s + j.respondidas, 0), errores: jugadores.reduce((s, j) => s + j.errores, 0),
    participacion: Math.round(1000 * jugadores.reduce((s, j) => s + j.respondidas, 0) / (jugadores.length * sala.totalQuestions)) / 10,
    latenciaMs: { muestras: latencias.length, p50: p(latencias, .5), p95: p(latencias, .95), max: Math.max(0, ...latencias) },
    podio: final.results?.ranking?.slice(0, 3).map(r => `${r.position}. ${r.nickname} (${r.points})`),
    reporte: final.results?.questions?.map(q => ({ pregunta: q.order, acierto: q.accuracy })),
    estudianteVePodio: vistasFinales.every(v => v?.state === 'FINISHED'),
  };
}

const docente = new Sesion();
await docente.fetch('/api/v1/auth/login', { method: 'POST', body: DOCENTE });
const quizId = await sembrar(docente);
console.log(`Cuestionario publicado «${TITULO}»: ${quizId}`);
if (SOLO_SEMBRAR) process.exit(0);
console.log(`Simulando ${PARTIDAS} partida(s) con ${JUGADORES} estudiantes cada una contra ${BASE}…`);
const inicio = Date.now();
const resultados = await Promise.all(Array.from({ length: PARTIDAS }, (_, i) => partida(docente, quizId, i + 1)));
const resumen = {
  fecha: new Date().toISOString(), base: BASE, partidas: PARTIDAS, jugadoresPorPartida: JUGADORES, duracionSegundos: Math.round((Date.now() - inicio) / 1000),
  p95GlobalMs: Math.max(...resultados.map(r => r.latenciaMs.p95)), erroresTotales: resultados.reduce((s, r) => s + r.errores, 0),
  cumpleRNF01: resultados.every(r => r.latenciaMs.p95 <= 1000), cumpleCapacidad: resultados.every(r => r.jugadores === JUGADORES && r.errores === 0),
  resultados,
};
console.log(JSON.stringify(resumen, null, 2));
if (SALIDA) { mkdirSync(dirname(SALIDA), { recursive: true }); writeFileSync(SALIDA, JSON.stringify(resumen, null, 2)); console.log(`Resultados guardados en ${SALIDA}`); }
process.exit(resumen.cumpleRNF01 && resumen.cumpleCapacidad ? 0 : 1);
