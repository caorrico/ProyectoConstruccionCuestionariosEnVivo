import 'reflect-metadata';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpException, Module, Param, Post, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request } from 'express';
import { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { authorizeTeacherOrAdmin } from './identity';
import { identityConfigFromEnv } from './identity-config';
import { validCsrf } from './csrf';
import { createRoomFromProvider } from './snapshot-provider';
import { joinRoom, teacherRoomView } from './rooms';
import { finishGame, openNextRound } from './rounds';
import { participantView } from './participant-view';
import { submitAnswer } from './answers';
import { startRoundScheduler } from './round-scheduler';
import { acknowledgeScoring, authorizedService, nextScoringBatch } from './scoring-transfer';
import { startScoringWorker } from './scoring-worker';
import { resultsForGame } from './scoring-results';

const service = process.env.SERVICE_NAME;
if (!['m3', 'm4', 'm5'].includes(service ?? '')) throw new Error('SERVICE_NAME debe ser m3, m4 o m5');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
@Controller()
class HealthController {
  @Get('health') async health() { await pool.query('SELECT 1'); return { status: 'ok', service }; }
}
const attempts=new Map<string,{count:number;expires:number}>();
function localLimit(key:string): void {
  const now=Date.now(); for(const [ip,value] of attempts) if(value.expires<=now) attempts.delete(ip);
  const current=attempts.get(key);
  if(!current && attempts.size>=10000) throw new HttpException('Demasiadas solicitudes',429);
  if(current && current.count>=300) throw new HttpException('Demasiadas solicitudes',429);
  if(current) current.count++; else attempts.set(key,{count:1,expires:now+60000});
}
function developmentRequest(req:Request): void {
  if(process.env.NODE_ENV!=='development') throw new ServiceUnavailableException('Partidas no disponibles en este entorno');
  const auth=req.header('authorization') ?? '';
  const participant=/^Bearer [A-Za-z0-9_-]{43}$/.test(auth);
  const key=participant ? 'session:'+createHash('sha256').update(auth).digest('hex') : 'ip:'+(req.socket.remoteAddress ?? 'desconocido');
  localLimit(key);
}
function validId(id:string):boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id); }
function internalRequest(req:Request):void {
  if(process.env.NODE_ENV!=='development') throw new ServiceUnavailableException('Servicio no disponible');
  if(!authorizedService(req.header('authorization'),process.env.B_INTERNAL_TOKEN)) throw new UnauthorizedException('Servicio no autorizado');
}
function participantToken(req:Request):string {
  const value=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.header('authorization') ?? '');
  if(!value) throw new UnauthorizedException('Sesión no válida');
  return value[1];
}
async function teacher(req:Request) {
 const cookies=(req.headers.cookie ?? '').split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_acceso='));
 if(cookies.length!==1) throw new UnauthorizedException('Sesión no válida');
 let config;
 try { config=identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
 try { return await authorizeTeacherOrAdmin(cookies[0].slice('cv_acceso='.length),'DOCENTE',config); }
 catch { throw new UnauthorizedException('Sesión no válida'); }
}
async function visibleResults(gameId:string,questionOrder:number) {
 const base=process.env.M4_INTERNAL_URL,secret=process.env.B_INTERNAL_TOKEN;
 if(!base || !secret || secret.length<32) return {status:'processing'};
 try {
  const response=await fetch(`${base}/internal/v1/scoring/games/${gameId}`,{headers:{authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(5000),redirect:'error'});
  if(!response.ok) return {status:'processing'};
  const result=await response.json() as {ranking:unknown[];questions:unknown[]};
  if(!Array.isArray(result.questions)||!Array.isArray(result.ranking)||result.questions.length<questionOrder) return {status:'processing'};
  return {status:'ready',...result};
 } catch {return {status:'processing'};}
}
@Controller('api/v1/games')
class SessionController {
  @Post() @Header('Cache-Control','no-store') async create(@Req() req:Request, @Body() body:unknown) {
    // This process-local limiter is only suitable for the single-instance development demo.
    if(process.env.NODE_ENV!=='development') throw new ServiceUnavailableException('Creación de partidas no disponible en este entorno');
    localLimit(req.socket.remoteAddress ?? 'desconocido');
    if(!validCsrf(req.headers.cookie,req.header('x-csrf-token'),req.header('origin'),process.env.B_PUBLIC_ORIGIN)) throw new ForbiddenException('Protección CSRF inválida');
    const cookies=(req.headers.cookie ?? '').split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_acceso='));
    if(cookies.length!==1) throw new UnauthorizedException('Sesión no válida');
    if(!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length!==1 || typeof (body as {quiz_id?:unknown}).quiz_id!=='string') throw new BadRequestException('Cuestionario inválido');
    let config; try { config=identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
    let principal; try { principal=await authorizeTeacherOrAdmin(cookies[0].slice('cv_acceso='.length),'DOCENTE',config); } catch { throw new UnauthorizedException('Sesión no válida'); }
    const baseUrl=process.env.A_QUIZZES_URL;
    if(!baseUrl) throw new ServiceUnavailableException('Proveedor de cuestionarios no configurado');
    try { return await createRoomFromProvider(pool,principal,(body as {quiz_id:string}).quiz_id,{baseUrl,serviceToken:config.serviceToken,production:false}); }
    catch { throw new BadRequestException('No se pudo iniciar la partida'); }
  }
  @Post('join') @Header('Cache-Control','no-store') async join(@Req() req:Request, @Body() body:unknown) {
    developmentRequest(req);
    if(!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).sort((a,b)=>a.localeCompare(b)).join(',')!=='nickname,pin') throw new BadRequestException('Datos inválidos');
    const input=body as {pin:unknown;nickname:unknown};
    if(typeof input.pin!=='string') throw new BadRequestException('Datos inválidos');
    try { return await joinRoom(pool,input.pin,input.nickname); } catch { throw new BadRequestException('No se pudo ingresar a la sala'); }
  }
  @Post(':gameId/rounds') @Header('Cache-Control','no-store') async open(@Req() req:Request, @Param('gameId') gameId:string) {
    developmentRequest(req); if(!validId(gameId)) throw new BadRequestException('Partida inválida');
    if(!validCsrf(req.headers.cookie,req.header('x-csrf-token'),req.header('origin'),process.env.B_PUBLIC_ORIGIN)) throw new ForbiddenException('Protección CSRF inválida');
    const cookies=(req.headers.cookie ?? '').split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_acceso='));
    if(cookies.length!==1) throw new UnauthorizedException('Sesión no válida');
    let config; try { config=identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
    let principal; try { principal=await authorizeTeacherOrAdmin(cookies[0].slice('cv_acceso='.length),'DOCENTE',config); } catch { throw new UnauthorizedException('Sesión no válida'); }
    try { return await openNextRound(pool,principal,gameId); } catch { throw new BadRequestException('No se pudo abrir la ronda'); }
  }
  @Get(':gameId/participant') @Header('Cache-Control','no-store') async view(@Req() req:Request, @Param('gameId') gameId:string) {
    developmentRequest(req); if(!validId(gameId)) throw new BadRequestException('Partida inválida');
    const token=participantToken(req); let result;
    try { result=await participantView(pool,gameId,token); } catch { throw new UnauthorizedException('Sesión no válida'); }
    if(result.state==='ROUND_RANKING'||result.state==='FINISHED') return {...result,results:await visibleResults(gameId,result.questionOrder ?? 0)};
    return result;
  }
  @Get(':gameId/teacher') @Header('Cache-Control','no-store') async teacherView(@Req() req:Request, @Param('gameId') gameId:string) {
    developmentRequest(req);
    if(!validId(gameId)) throw new BadRequestException('Partida inválida');
    const principal=await teacher(req);
    let result;
    try { result=await teacherRoomView(pool,principal,gameId); } catch { throw new BadRequestException('Partida no disponible'); }
    if(result.state==='ROUND_RANKING'||result.state==='FINISHED') return {...result,results:await visibleResults(gameId,result.questionOrder)};
    return result;
  }
  @Post(':gameId/finish') @Header('Cache-Control','no-store') async finish(@Req() req:Request,@Param('gameId') gameId:string) {
    developmentRequest(req);if(!validId(gameId)) throw new BadRequestException('Partida inválida');
    if(!validCsrf(req.headers.cookie,req.header('x-csrf-token'),req.header('origin'),process.env.B_PUBLIC_ORIGIN)) throw new ForbiddenException('Protección CSRF inválida');
    const principal=await teacher(req);
    try {await finishGame(pool,principal,gameId);return {finished:true};} catch {throw new BadRequestException('No se pudo finalizar la partida');}
  }
  @Post(':gameId/rounds/:roundId/answers') @Header('Cache-Control','no-store') async answer(@Req() req:Request, @Param('gameId') gameId:string, @Param('roundId') roundId:string, @Body() body:unknown) {
    developmentRequest(req); if(!validId(gameId) || !validId(roundId)) throw new BadRequestException('Ronda inválida');
    const token=participantToken(req); try { return await submitAnswer(pool,gameId,roundId,token,body); } catch { throw new BadRequestException('No se pudo aceptar la respuesta'); }
  }
  @Get('session') @Header('Cache-Control','no-store') async session(@Req() req: Request) {
    const cookies=(req.headers.cookie ?? '').split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_acceso='));
    if(cookies.length!==1) throw new UnauthorizedException('Sesión no válida');
    let config;
    try { config=identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
    try { const principal=await authorizeTeacherOrAdmin(cookies[0].slice('cv_acceso='.length),'DOCENTE',config); return {user_id:principal.userId,roles:principal.roles}; }
    catch { throw new UnauthorizedException('Sesión no válida'); }
  }
}
@Controller('internal/v1/scoring')
class ScoringSourceController {
  @Get('pending') @Header('Cache-Control','no-store') async pending(@Req() req:Request) { internalRequest(req);return {batch:await nextScoringBatch(pool)}; }
  @Post(':roundId/ack') async ack(@Req() req:Request,@Param('roundId') roundId:string) {
    internalRequest(req);if(!validId(roundId) || !(await acknowledgeScoring(pool,roundId))) throw new BadRequestException('Ronda no disponible');
    return {acknowledged:true};
  }
}
@Controller('internal/v1/scoring')
class ScoringResultsController {
  @Get('games/:gameId') @Header('Cache-Control','no-store') async game(@Req() req:Request,@Param('gameId') gameId:string) {
    internalRequest(req);if(!validId(gameId)) throw new BadRequestException('Partida inválida');return resultsForGame(pool,gameId);
  }
}
@Module({ controllers: service==='m3' ? [HealthController,SessionController,ScoringSourceController] : service==='m4' ? [HealthController,ScoringResultsController] : [HealthController] })
class AppModule {}
async function main() {
 const app = await NestFactory.create(AppModule);
 app.enableShutdownHooks();
 await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
 if (service === 'm3' && process.env.NODE_ENV === 'development') {
  const stop = startRoundScheduler(pool);
  app.getHttpServer().once('close', stop);
 }
 if (service === 'm4' && process.env.NODE_ENV === 'development' && process.env.M3_INTERNAL_URL && (process.env.B_INTERNAL_TOKEN?.length ?? 0)>=32) {
  const stop=startScoringWorker(pool,process.env.M3_INTERNAL_URL,process.env.B_INTERNAL_TOKEN!);
  app.getHttpServer().once('close', stop);
 }
}
void main();
