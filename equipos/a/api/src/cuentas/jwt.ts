import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, KeyObject, randomUUID, sign, verify } from 'node:crypto';

// Firma de JWT RS256 para el contrato v1 (JWKS en GET /api/v1/auth/jwks).
// La llave privada llega por JWT_PRIVATE_KEY (PEM); en desarrollo se genera una efímera.
export const FIRMADOR = Symbol('FIRMADOR');
// sv = version_sesion: al incrementarse, las sesiones anteriores dejan de valer.
export type ClaimsAcceso = { sub: string; roles: string[]; sv: number };

const b64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url');

// Comprueba firma, kid, emisor, audiencia y vencimiento; cualquier fallo devuelve null.
// M2 la usa con las llaves públicas que M1 publica en el JWKS.
export function verificarJwt(token: string, llaves: Map<string, KeyObject>, emisor: string, audiencia: string[], ahora = Date.now()): ClaimsAcceso | null {
  const [cabecera, cuerpo, firma, sobra] = token.split('.');
  if (!firma || sobra !== undefined) return null;
  try {
    const { alg, kid } = JSON.parse(Buffer.from(cabecera, 'base64url').toString());
    const publica = llaves.get(kid);
    if (alg !== 'RS256' || !publica) return null;
    if (!verify('RSA-SHA256', Buffer.from(`${cabecera}.${cuerpo}`), publica, Buffer.from(firma, 'base64url'))) return null;
    const c = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
    if (c.iss !== emisor || ![c.aud].flat().some(a => audiencia.includes(a))) return null;
    if (typeof c.exp !== 'number' || c.exp * 1000 <= ahora || typeof c.sub !== 'string') return null;
    return { sub: c.sub, roles: c.roles, sv: c.sv };
  } catch {
    return null; // base64 o JSON mal formados
  }
}

export class FirmadorJwt {
  readonly jwk: Record<string, string>;
  private readonly publica: KeyObject;

  constructor(
    private readonly llave: KeyObject,
    readonly emisor: string,
    readonly audiencia: string[],
    readonly vidaSegundos: number,
  ) {
    this.publica = createPublicKey(llave);
    const { kty, n, e } = this.publica.export({ format: 'jwk' }) as Record<string, string>;
    // kid = huella RFC 7638 de la llave pública: estable mientras la llave no cambie.
    const kid = createHash('sha256').update(JSON.stringify({ e, kty, n })).digest('base64url');
    this.jwk = { kty, n, e, kid, use: 'sig', alg: 'RS256' };
  }

  firmar(claims: ClaimsAcceso, ahora = Date.now()): string {
    const iat = Math.floor(ahora / 1000);
    const aud = this.audiencia.length === 1 ? this.audiencia[0] : this.audiencia;
    const payload = { iss: this.emisor, aud, ...claims, iat, exp: iat + this.vidaSegundos, jti: randomUUID() };
    const cuerpo = `${b64({ alg: 'RS256', typ: 'JWT', kid: this.jwk.kid })}.${b64(payload)}`;
    return `${cuerpo}.${sign('RSA-SHA256', Buffer.from(cuerpo), this.llave).toString('base64url')}`;
  }

  verificar(token: string, ahora = Date.now()): ClaimsAcceso | null {
    return verificarJwt(token, new Map([[this.jwk.kid, this.publica]]), this.emisor, this.audiencia, ahora);
  }

  jwks = () => ({ keys: [this.jwk] });
}

export function firmadorDesdeEntorno(env: NodeJS.ProcessEnv = process.env): FirmadorJwt {
  const pem = env.JWT_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  let llave: KeyObject;
  if (pem) {
    llave = createPrivateKey(pem);
    if (llave.asymmetricKeyType !== 'rsa') throw new Error('JWT_PRIVATE_KEY debe ser una llave RSA');
  } else if (env.NODE_ENV === 'production') {
    throw new Error('Defina JWT_PRIVATE_KEY en producción');
  } else {
    llave = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  }
  const audiencia = (env.JWT_AUDIENCE ?? 'cuestionarios-a,cuestionarios-b').split(',').map(a => a.trim()).filter(Boolean);
  const vida = Number(env.JWT_TTL_SECONDS ?? 900);
  if (!Number.isInteger(vida) || vida < 60 || vida > 3600) throw new Error('JWT_TTL_SECONDS debe estar entre 60 y 3600');
  return new FirmadorJwt(llave, env.JWT_ISSUER ?? 'http://localhost:3001', audiencia, vida);
}
