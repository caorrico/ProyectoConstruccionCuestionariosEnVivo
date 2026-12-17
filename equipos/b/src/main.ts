import 'reflect-metadata';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpException, Module, Param, Post, Req, Res, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { authorizeTeacherOrAdmin, PrivilegedRole, Principal } from './identity';
import { identityConfigFromEnv } from './identity-config';
import { validCsrf } from './csrf';
import { createRoomFromProvider } from './snapshot-provider';
import { expelParticipant, joinRoom, RoomError, setRoomLocked, teacherRoomView } from './rooms';
import { closeRoundNow, finishGame, openNextRound } from './rounds';
import { participantView } from './participant-view';
import { submitAnswer } from './answers';
import { startRoundScheduler } from './round-scheduler';
import { acknowledgeScoring, authorizedService, nextScoringBatch } from './scoring-transfer';
import { startScoringWorker } from './scoring-worker';
import { resultsForGame } from './scoring-results';
import { GameEventHub } from './events';
import { adminAudit, adminInterrupt, adminMonitor, teacherHistory } from './operations';

const service = process.env.SERVICE_NAME;
if (!['m3', 'm4', 'm5'].includes(service ?? '')) throw new Error('SERVICE_NAME debe ser m3, m4 o m5');
// 30 players polling and streaming per game: a pool of 20 connections covers several simultaneous games.
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX || 20) });
const hub = new GameEventHub(process.env.DATABASE_URL);
const allowLan = process.env.B_ALLOW_LAN_ORIGINS === 'true';
const trustProxy = process.env.TRUST_PROXY === 'true';

@Controller()
class HealthController {
  @Get('health') async health() { await pool.query('SELECT 1'); return { status: 'ok', service, streams: service === 'm3' ? hub.connections() : undefined }; }
}

// Process-local limiter: enough for one instance (classroom/LAN). Several cloud instances need a shared store.
const attempts = new Map<string, { count: number; expires: number }>();
function localLimit(key: string, max = 600): void {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, value] of attempts) if (value.expires <= now) attempts.delete(k);
  const current = attempts.get(key);
  if (current && current.expires <= now) attempts.delete(key);
  const live = attempts.get(key);
  if (!live && attempts.size >= 20000) throw new HttpException('Demasiadas solicitudes', 429);
  if (live && live.count >= max) throw new HttpException('Demasiadas solicitudes; espera un momento', 429);
  if (live) live.count++; else attempts.set(key, { count: 1, expires: now + 60000 });
}
function clientIp(req: Request): string {
  if (trustProxy) { const forwarded = (req.header('x-forwarded-for') ?? '').split(',')[0].trim(); if (forwarded) return forwarded; }
  return req.socket.remoteAddress ?? 'desconocido';
}
function gamesEnabled(): void {
  if (process.env.NODE_ENV !== 'development' && process.env.GAMES_ENABLED !== 'true') throw new ServiceUnavailableException('Partidas no disponibles en este entorno');
}
function publicRequest(req: Request): void {
  gamesEnabled();
  const auth = req.header('authorization') ?? '';
  const participant = /^Bearer [A-Za-z0-9_-]{43}$/.test(auth);
  localLimit(participant ? 'session:' + createHash('sha256').update(auth).digest('hex') : 'ip:' + clientIp(req));
}
function validId(id: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id); }
function requireId(...ids: string[]): void { if (!ids.every(validId)) throw new BadRequestException('Identificador inválido'); }
function internalRequest(req: Request): void {
  gamesEnabled();
  if (!authorizedService(req.header('authorization'), process.env.B_INTERNAL_TOKEN)) throw new UnauthorizedException('Servicio no autorizado');
}
function participantToken(req: Request): string {
  const value = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.header('authorization') ?? '');
  if (!value) throw new UnauthorizedException('Sesión no válida');
  return value[1];
}
function checkCsrf(req: Request): void {
  if (!validCsrf(req.headers.cookie, req.header('x-csrf-token'), req.header('origin'), process.env.B_PUBLIC_ORIGIN, allowLan)) throw new ForbiddenException('Protección CSRF inválida; recarga la página');
}
async function principal(req: Request, role: PrivilegedRole): Promise<Principal> {
  const cookies = (req.headers.cookie ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith('cv_acceso='));
  if (cookies.length !== 1) throw new UnauthorizedException('Inicia sesión para continuar');
  let config;
  try { config = identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
  try { return await authorizeTeacherOrAdmin(cookies[0].slice('cv_acceso='.length), role, config); }
  catch { throw new UnauthorizedException('Tu sesión no es válida; inicia sesión de nuevo'); }
}
/** Domain errors carry messages written for users; everything else stays generic. */
function fail(error: unknown, fallback: string): never {
  if (error instanceof HttpException) throw error;
  throw new BadRequestException(error instanceof RoomError ? error.message : fallback);
}

type Results = { ranking: { position: number; participantId: string; nickname: string; points: number; correct: number }[]; questions: { order: number }[]; lastRound: { order: number; entries: { participantId: string; correct: boolean; points: number }[] } | null };
// Short cache: 30 players refreshing at the same moment cause a single request to M4.
const resultsCache = new Map<string, { at: number; value: Promise<Results | null> }>();
async function fetchResults(gameId: string): Promise<Results | null> {
  const base = process.env.M4_INTERNAL_URL, secret = process.env.B_INTERNAL_TOKEN;
  if (!base || !secret || secret.length < 32) return null;
  try {
    const response = await fetch(`${base}/internal/v1/scoring/games/${gameId}`, { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(4000), redirect: 'error' });
    if (!response.ok) return null;
    const result = await response.json() as Results;
    return Array.isArray(result.questions) && Array.isArray(result.ranking) ? result : null;
  } catch { return null; }
}
async function gameResults(gameId: string, questionOrder: number) {
  const now = Date.now();
  for (const [k, v] of resultsCache) if (now - v.at > 5000) resultsCache.delete(k);
  let entry = resultsCache.get(gameId);
  if (!entry || now - entry.at > 600) { entry = { at: now, value: fetchResults(gameId) }; resultsCache.set(gameId, entry); }
  const result = await entry.value;
  if (!result || result.questions.length < questionOrder) { resultsCache.delete(gameId); return { status: 'processing' as const }; }
  return { status: 'ready' as const, ...result };
}
function participantResults(results: Awaited<ReturnType<typeof gameResults>>, participantId: string, final: boolean) {
  if (results.status !== 'ready') return results;
  const mine = results.ranking.find(r => r.participantId === participantId);
  const last = results.lastRound?.entries.find(e => e.participantId === participantId);
  return {
    status: 'ready', players: results.ranking.length,
    ranking: results.ranking.slice(0, final ? 3 : 5).map(({ position, participantId: id, nickname, points }) => ({ position, participantId: id, nickname, points })),
    me: mine ? { position: mine.position, points: mine.points, correct: mine.correct, lastPoints: last?.points ?? 0, lastCorrect: last?.correct ?? false } : null,
  };
}

@Controller('api/v1/games')
class SessionController {
  @Post() @Header('Cache-Control', 'no-store') async create(@Req() req: Request, @Body() body: unknown) {
    gamesEnabled(); localLimit('create:' + clientIp(req), 60); checkCsrf(req);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof (body as { quiz_id?: unknown }).quiz_id !== 'string') throw new BadRequestException('Cuestionario inválido');
    const teacher = await principal(req, 'DOCENTE');
    let config; try { config = identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
    const baseUrl = process.env.A_QUIZZES_URL;
    if (!baseUrl) throw new ServiceUnavailableException('Proveedor de cuestionarios no configurado');
    try { return await createRoomFromProvider(pool, teacher, (body as { quiz_id: string }).quiz_id, { baseUrl, serviceToken: config.serviceToken, production: process.env.NODE_ENV === 'production' }); }
    catch (e) { fail(e, 'No se pudo iniciar la partida'); }
  }
  @Get('history') @Header('Cache-Control', 'no-store') async history(@Req() req: Request) {
    gamesEnabled();
    const teacher = await principal(req, 'DOCENTE');
    return teacherHistory(pool, teacher);
  }
  /** Public join address for the projector (e.g. http://192.168.1.20:8080/jugar), set by the LAN start script. */
  @Get('config') @Header('Cache-Control', 'no-store') config() {
    const url = process.env.PUBLIC_JOIN_URL;
    return { joinUrl: url && /^https?:\/\/[^\s]+$/.test(url) ? url : null, maxPlayers: 30 };
  }
  @Get('session') @Header('Cache-Control', 'no-store') async session(@Req() req: Request) {
    const teacher = await principal(req, 'DOCENTE');
    return { user_id: teacher.userId, roles: teacher.roles, name: teacher.name ?? null };
  }
  @Post('join') @Header('Cache-Control', 'no-store') async join(@Req() req: Request, @Body() body: unknown) {
    publicRequest(req);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort((a, b) => a.localeCompare(b)).join(',') !== 'nickname,pin') throw new BadRequestException('Datos inválidos');
    const input = body as { pin: unknown; nickname: unknown };
    if (typeof input.pin !== 'string') throw new BadRequestException('El PIN tiene 6 dígitos.');
    try { return await joinRoom(pool, input.pin, input.nickname); } catch (e) { fail(e, 'No se pudo ingresar a la sala'); }
  }
  @Get(':gameId/participant') @Header('Cache-Control', 'no-store') async view(@Req() req: Request, @Param('gameId') gameId: string) {
    publicRequest(req); requireId(gameId);
    const token = participantToken(req); let result;
    try { result = await participantView(pool, gameId, token); } catch { throw new UnauthorizedException('Tu sesión en la partida terminó. Vuelve a ingresar con el PIN.'); }
    if (result.state === 'ROUND_RANKING' || result.state === 'FINISHED' || result.state === 'QUESTION_EXPIRED') {
      const order = 'questionOrder' in result ? result.questionOrder : 0;
      return { ...result, results: participantResults(await gameResults(gameId, order), result.participantId, result.state === 'FINISHED') };
    }
    return result;
  }
  @Get(':gameId/teacher') @Header('Cache-Control', 'no-store') async teacherView(@Req() req: Request, @Param('gameId') gameId: string) {
    gamesEnabled(); requireId(gameId);
    const teacher = await principal(req, 'DOCENTE');
    let result;
    try { result = await teacherRoomView(pool, teacher, gameId); } catch { throw new BadRequestException('Partida no disponible'); }
    if (result.state === 'ROUND_RANKING' || result.state === 'FINISHED' || (result.state === 'INTERRUPTED' && result.questionOrder > 0)) return { ...result, results: await gameResults(gameId, result.state === 'INTERRUPTED' ? 0 : result.questionOrder) };
    return result;
  }
  /** Server-Sent Events: a "change" message tells the client to refresh its view (RNF-01, ≤ 1 s). */
  @Get(':gameId/events') async events(@Req() req: Request, @Res() res: Response, @Param('gameId') gameId: string) {
    gamesEnabled(); requireId(gameId);
    let audience: 'teacher' | 'participant';
    if (/^Bearer /.test(req.header('authorization') ?? '')) {
      publicRequest(req);
      const hash = createHash('sha256').update(participantToken(req)).digest('hex');
      const ok = await pool.query('SELECT 1 FROM participants WHERE game_id=$1 AND session_token_hash=$2 AND session_expires_at>clock_timestamp()', [gameId, hash]);
      if (!ok.rowCount) throw new UnauthorizedException('Sesión no válida');
      audience = 'participant';
    } else {
      const teacher = await principal(req, 'DOCENTE');
      const ok = await pool.query('SELECT 1 FROM games WHERE id=$1 AND owner_id=$2', [gameId, teacher.userId]);
      if (!ok.rowCount) throw new BadRequestException('Partida no disponible');
      audience = 'teacher';
    }
    if (hub.connections() >= Number(process.env.MAX_STREAMS || 3000)) throw new ServiceUnavailableException('Servidor ocupado; se usará la actualización periódica');
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 2000\n\nevent: ready\ndata: {}\n\n');
    let last = 0, pending: NodeJS.Timeout | undefined;
    // Coalesce bursts (e.g. 30 answers in one second) into at most ~4 messages per second per client.
    const send = () => { pending = undefined; last = Date.now(); res.write('event: change\ndata: {}\n\n'); };
    const unsubscribe = hub.subscribe(gameId, kind => {
      if (kind === 'teacher' && audience !== 'teacher') return;
      if (pending) return;
      const wait = Math.max(0, 250 - (Date.now() - last));
      if (wait === 0) send(); else pending = setTimeout(send, wait);
    });
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(heartbeat); if (pending) clearTimeout(pending); unsubscribe(); });
  }
  @Post(':gameId/rounds') @Header('Cache-Control', 'no-store') async open(@Req() req: Request, @Param('gameId') gameId: string) {
    gamesEnabled(); requireId(gameId); checkCsrf(req);
    const teacher = await principal(req, 'DOCENTE');
    try { return await openNextRound(pool, teacher, gameId); } catch (e) { fail(e, 'No se pudo abrir la pregunta'); }
  }
  @Post(':gameId/rounds/close') @Header('Cache-Control', 'no-store') async closeRound(@Req() req: Request, @Param('gameId') gameId: string) {
    gamesEnabled(); requireId(gameId); checkCsrf(req);
    const teacher = await principal(req, 'DOCENTE');
    try { await closeRoundNow(pool, teacher, gameId); return { closed: true }; } catch (e) { fail(e, 'No se pudo cerrar la pregunta'); }
  }
  @Post(':gameId/lock') @Header('Cache-Control', 'no-store') async lock(@Req() req: Request, @Param('gameId') gameId: string, @Body() body: unknown) {
    gamesEnabled(); requireId(gameId); checkCsrf(req);
    const locked = (body as { locked?: unknown } | null)?.locked;
    if (typeof locked !== 'boolean') throw new BadRequestException('Indica si la sala queda bloqueada');
    const teacher = await principal(req, 'DOCENTE');
    try { await setRoomLocked(pool, teacher, gameId, locked); return { locked }; } catch (e) { fail(e, 'No se pudo cambiar el bloqueo de la sala'); }
  }
  @Post(':gameId/participants/:participantId/expel') @Header('Cache-Control', 'no-store') async expel(@Req() req: Request, @Param('gameId') gameId: string, @Param('participantId') participantId: string) {
    gamesEnabled(); requireId(gameId, participantId); checkCsrf(req);
    const teacher = await principal(req, 'DOCENTE');
    try { await expelParticipant(pool, teacher, gameId, participantId); return { expelled: true }; } catch (e) { fail(e, 'No se pudo expulsar al jugador'); }
  }
  @Post(':gameId/finish') @Header('Cache-Control', 'no-store') async finish(@Req() req: Request, @Param('gameId') gameId: string) {
    gamesEnabled(); requireId(gameId); checkCsrf(req);
    const teacher = await principal(req, 'DOCENTE');
    try { await finishGame(pool, teacher, gameId); return { finished: true }; } catch (e) { fail(e, 'No se pudo finalizar la partida'); }
  }
  @Post(':gameId/rounds/:roundId/answers') @Header('Cache-Control', 'no-store') async answer(@Req() req: Request, @Param('gameId') gameId: string, @Param('roundId') roundId: string, @Body() body: unknown) {
    publicRequest(req); requireId(gameId, roundId);
    const token = participantToken(req);
    try { return await submitAnswer(pool, gameId, roundId, token, body); } catch (e) { fail(e, 'No se pudo registrar la respuesta'); }
  }
}

/** M3 side of administration: only reachable with the internal service token (never through the gateway). */
@Controller('internal/v1/admin')
class InternalAdminController {
  @Get('monitor') @Header('Cache-Control', 'no-store') async monitor(@Req() req: Request) {
    internalRequest(req);
    return adminMonitor(pool, internalAdmin(req));
  }
  @Get('audit') @Header('Cache-Control', 'no-store') async audit(@Req() req: Request) {
    internalRequest(req);
    return adminAudit(pool, internalAdmin(req));
  }
  @Post('games/:gameId/interrupt') @Header('Cache-Control', 'no-store') async interrupt(@Req() req: Request, @Param('gameId') gameId: string, @Body() body: unknown) {
    internalRequest(req); requireId(gameId);
    try { await adminInterrupt(pool, internalAdmin(req), gameId, (body as { reason?: unknown } | null)?.reason); return { interrupted: true }; } catch (e) { fail(e, 'No se pudo finalizar la partida'); }
  }
}
/** M5 forwards the administrator verified against A; M3 trusts it only together with the service token. */
function internalAdmin(req: Request): Principal {
  const id = req.header('x-admin-id') ?? '';
  if (!validId(id)) throw new BadRequestException('Administrador no indicado');
  return { userId: id, roles: ['ADMINISTRADOR'] };
}

/**
 * M5 Administración (RF-12, RN-09, PRT-34 a PRT-36): verifies the ADMINISTRADOR role with A, keeps its own
 * moderation record and asks M3 (owner of the games) to list or close games through the private network.
 */
async function m3Admin(path: string, admin: Principal, init: { method?: string; body?: unknown } = {}) {
  const base = process.env.M3_INTERNAL_URL, secret = process.env.B_INTERNAL_TOKEN;
  if (!base || !secret || secret.length < 32) throw new ServiceUnavailableException('Servicio de partidas no configurado');
  let response;
  try {
    response = await fetch(`${base}/internal/v1/admin/${path}`, { method: init.method ?? 'GET', headers: { authorization: `Bearer ${secret}`, 'x-admin-id': admin.userId, 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: AbortSignal.timeout(5000), redirect: 'error' });
  } catch { throw new ServiceUnavailableException('El servicio de partidas no responde'); }
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new HttpException(typeof data.message === 'string' ? data.message : 'No se pudo completar la acción', response.status >= 500 ? 503 : 400);
  return data;
}
@Controller('api/v1/games/admin')
class AdminController {
  @Get('monitor') @Header('Cache-Control', 'no-store') async monitor(@Req() req: Request) {
    gamesEnabled();
    return m3Admin('monitor', await principal(req, 'ADMINISTRADOR'));
  }
  @Get('audit') @Header('Cache-Control', 'no-store') async audit(@Req() req: Request) {
    gamesEnabled();
    return m3Admin('audit', await principal(req, 'ADMINISTRADOR'));
  }
  @Post(':gameId/interrupt') @Header('Cache-Control', 'no-store') async interrupt(@Req() req: Request, @Param('gameId') gameId: string, @Body() body: unknown) {
    gamesEnabled(); requireId(gameId); checkCsrf(req);
    const admin = await principal(req, 'ADMINISTRADOR');
    const reason = (body as { reason?: unknown } | null)?.reason;
    if (typeof reason !== 'string' || reason.trim().length < 5 || reason.length > 300) throw new BadRequestException('Indica un motivo de 5 a 300 caracteres');
    const result = await m3Admin(`games/${gameId}/interrupt`, admin, { method: 'POST', body: { reason: reason.trim() } });
    await pool.query("INSERT INTO moderation_audit(id,game_id,actor_id,action,reason) VALUES(gen_random_uuid(),$1,$2,'INTERRUPT',$3)", [gameId, admin.userId, reason.trim()]);
    return result;
  }
}

@Controller('internal/v1/scoring')
class ScoringSourceController {
  @Get('pending') @Header('Cache-Control', 'no-store') async pending(@Req() req: Request) { internalRequest(req); return { batch: await nextScoringBatch(pool) }; }
  @Post(':roundId/ack') async ack(@Req() req: Request, @Param('roundId') roundId: string) {
    internalRequest(req); if (!validId(roundId) || !(await acknowledgeScoring(pool, roundId))) throw new BadRequestException('Ronda no disponible');
    return { acknowledged: true };
  }
}
@Controller('internal/v1/scoring')
class ScoringResultsController {
  @Get('games/:gameId') @Header('Cache-Control', 'no-store') async game(@Req() req: Request, @Param('gameId') gameId: string) {
    internalRequest(req); if (!validId(gameId)) throw new BadRequestException('Partida inválida'); return resultsForGame(pool, gameId);
  }
}
@Module({ controllers: service === 'm3' ? [HealthController, InternalAdminController, SessionController, ScoringSourceController] : service === 'm4' ? [HealthController, ScoringResultsController] : [HealthController, AdminController] })
class AppModule {}
async function main() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.enableShutdownHooks();
  const server = await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
  // Long-lived SSE connections must not be cut by the default Node timeouts.
  server.keepAliveTimeout = 65000; server.headersTimeout = 66000; server.requestTimeout = 0;
  const enabled = process.env.NODE_ENV === 'development' || process.env.GAMES_ENABLED === 'true';
  if (service === 'm3' && enabled) {
    hub.start();
    const stop = startRoundScheduler(pool);
    app.getHttpServer().once('close', () => { stop(); hub.stop(); });
  }
  if (service === 'm4' && enabled && process.env.M3_INTERNAL_URL && (process.env.B_INTERNAL_TOKEN?.length ?? 0) >= 32) {
    const stop = startScoringWorker(pool, process.env.M3_INTERNAL_URL, process.env.B_INTERNAL_TOKEN!);
    app.getHttpServer().once('close', stop);
  }
  console.log(`Servicio ${service} escuchando en el puerto ${process.env.PORT || 3000}`);
}
void main();
