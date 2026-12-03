import { createPublicKey, KeyObject } from 'node:crypto';
import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { COOKIE_ACCESO, COOKIE_CSRF, iguales, leerCookies, SolicitudAutenticada } from '../cuentas/autenticacion';
import { ClaimsAcceso, verificarJwt } from '../cuentas/jwt';
import { RELOJ, Reloj } from '../reloj';

export const IDENTIDAD = Symbol('IDENTIDAD');
type Jwk = { kid: string; alg?: string; kty: string; n: string; e: string };

// M2 no accede a la base de M1: valida la firma con el JWKS de M1 (caché de 5 min) y confirma el estado
// de la cuenta en la consulta interna, igual que el equipo B (docs/integracion.md).
export class IdentidadM1 {
  private llaves = new Map<string, KeyObject>();
  private cargadoEn = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly url: string,
    private readonly tokenServicio: string,
    private readonly emisor: string,
    private readonly audiencia: string[],
    private readonly http: typeof fetch = fetch,
  ) {}

  private async cargarLlaves(ahora: number) {
    const res = await this.http(`${this.url}/api/v1/auth/jwks`);
    if (!res.ok) throw new Error(`El JWKS de M1 respondió ${res.status}`);
    const { keys } = (await res.json()) as { keys: Jwk[] };
    this.llaves = new Map(keys.filter(k => k.alg === 'RS256').map(k => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
    this.cargadoEn = ahora;
  }

  // Si la firma no cuadra se recarga el JWKS (rotación de llaves), como mucho una vez cada 30 s.
  async verificar(token: string, ahora: number): Promise<ClaimsAcceso | null> {
    if (ahora - this.cargadoEn > 300_000) await this.cargarLlaves(ahora);
    const claims = verificarJwt(token, this.llaves, this.emisor, this.audiencia, ahora);
    if (claims || ahora - this.cargadoEn < 30_000) return claims;
    await this.cargarLlaves(ahora);
    return verificarJwt(token, this.llaves, this.emisor, this.audiencia, ahora);
  }

  async cuenta(userId: string): Promise<{ status: string; roles: string[] } | null> {
    const res = await this.http(`${this.url}/internal/v1/accounts/${encodeURIComponent(userId)}/access`, {
      headers: { authorization: `Bearer ${this.tokenServicio}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`La consulta de acceso de M1 respondió ${res.status}`);
    return res.json();
  }
}

export const identidadDesdeEntorno = (env: NodeJS.ProcessEnv = process.env) => new IdentidadM1(
  env.M1_URL ?? 'http://localhost:3001', env.SERVICE_TOKEN ?? '', env.JWT_ISSUER ?? 'http://localhost:3001',
  (env.JWT_AUDIENCE ?? 'cuestionarios-a').split(',').map(a => a.trim()).filter(Boolean));

// Si M1 no responde se falla cerrado con 503: sin confirmar la cuenta no se actúa.
const confirmar = <T>(consulta: Promise<T>) => consulta.catch(() => {
  throw new ServiceUnavailableException('No se pudo confirmar tu sesión; inténtalo de nuevo en unos minutos');
});

// RF-04: solo un DOCENTE con cuenta ACTIVA gestiona cuestionarios (una suspensión se nota de inmediato).
// El JWT llega en la cookie de acceso o, para el equipo B (catálogo del contrato v1), en `Authorization: Bearer`.
// Solo las escrituras con cookie exigen el doble envío CSRF: la cabecera no la agrega el navegador por su cuenta.
@Injectable()
export class DocenteGuard implements CanActivate {
  constructor(@Inject(IDENTIDAD) private readonly identidad: IdentidadM1, @Inject(RELOJ) private readonly reloj: Reloj) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest<SolicitudAutenticada>();
    const cookies = leerCookies(req.headers.cookie);
    const portador = /^Bearer (\S+)$/.exec(req.header('authorization') ?? '')?.[1];
    const token = portador ?? cookies[COOKIE_ACCESO];
    const claims = token ? await confirmar(this.identidad.verificar(token, this.reloj().getTime())) : null;
    if (!claims) throw new UnauthorizedException('Inicia sesión para continuar');
    if (!portador && !['GET', 'HEAD'].includes(req.method) && !iguales(req.header('x-csrf-token'), cookies[COOKIE_CSRF])) {
      throw new ForbiddenException('Falta la protección CSRF; recarga la página e inténtalo de nuevo');
    }
    const cuenta = await confirmar(this.identidad.cuenta(claims.sub));
    if (cuenta?.status !== 'ACTIVA') throw new UnauthorizedException('Tu sesión ya no es válida; inicia sesión de nuevo');
    if (!cuenta.roles.includes('DOCENTE')) throw new ForbiddenException('Solo los docentes gestionan cuestionarios');
    req.actorId = claims.sub;
    return true;
  }
}
