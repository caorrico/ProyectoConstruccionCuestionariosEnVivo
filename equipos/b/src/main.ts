import 'reflect-metadata';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpException, Module, Post, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request } from 'express';
import { Pool } from 'pg';
import { authorizeTeacherOrAdmin } from './identity';
import { identityConfigFromEnv } from './identity-config';
import { validCsrf } from './csrf';
import { createRoomFromProvider } from './snapshot-provider';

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
  if(current && current.count>=30) throw new HttpException('Demasiadas solicitudes',429);
  if(current) current.count++; else attempts.set(key,{count:1,expires:now+60000});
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
  @Get('session') @Header('Cache-Control','no-store') async session(@Req() req: Request) {
    const cookies=(req.headers.cookie ?? '').split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_acceso='));
    if(cookies.length!==1) throw new UnauthorizedException('Sesión no válida');
    let config;
    try { config=identityConfigFromEnv(process.env); } catch { throw new ServiceUnavailableException('Proveedor de identidad no configurado'); }
    try { const principal=await authorizeTeacherOrAdmin(cookies[0].slice('cv_acceso='.length),'DOCENTE',config); return {user_id:principal.userId,roles:principal.roles}; }
    catch { throw new UnauthorizedException('Sesión no válida'); }
  }
}
@Module({ controllers: service==='m3' ? [HealthController,SessionController] : [HealthController] })
class AppModule {}
async function main() { const app = await NestFactory.create(AppModule); app.enableShutdownHooks(); await app.listen(Number(process.env.PORT || 3000), '0.0.0.0'); }
void main();
