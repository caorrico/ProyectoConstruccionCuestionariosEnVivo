// Cliente para M1 y M2 por el proxy del mismo origen. La sesión viaja en la cookie HttpOnly;
// las escrituras envían el doble CSRF (cabecera X-CSRF-Token igual a la cookie cv_csrf).

export interface Respuesta<T> { ok: boolean; status: number; datos: T | null; mensaje: string; errores: Record<string, string> }

/** Convierte el cuerpo JSON de Nest en mensaje y errores por campo. */
export function interpretar<T>(status: number, cuerpo: unknown): Respuesta<T> {
  const ok = status >= 200 && status < 300;
  const obj = (cuerpo && typeof cuerpo === 'object' ? cuerpo : {}) as Record<string, unknown>;
  const mensaje = typeof obj.message === 'string' ? obj.message : ok ? '' : 'No pudimos completar la operación. Inténtalo de nuevo';
  const errores = Object.fromEntries(
    Object.entries(!ok && obj.errors && typeof obj.errors === 'object' ? obj.errors : {}).filter(([, v]) => typeof v === 'string'),
  ) as Record<string, string>;
  return { ok, status, datos: ok ? (obj as T) : null, mensaje, errores };
}

export function leerCookie(nombre: string, cookies: string): string | undefined {
  const par = cookies.split(';').map(p => p.trim()).find(p => p.startsWith(`${nombre}=`));
  return par?.slice(nombre.length + 1);
}

/** Token del enlace de verificación o recuperación (43 caracteres base64url). */
export function tokenDeEnlace(busqueda: string): string | null {
  const token = new URLSearchParams(busqueda).get('token');
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export async function consultar<T = Record<string, unknown>>(ruta: string): Promise<Respuesta<T>> {
  try {
    const res = await fetch(ruta, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    return interpretar<T>(res.status, await res.json().catch(() => null));
  } catch {
    return { ok: false, status: 0, datos: null, mensaje: 'No hay conexión con el servidor', errores: {} };
  }
}

async function escribir<T>(ruta: string, metodo: 'POST' | 'PUT', body: BodyInit, tipo?: string): Promise<Respuesta<T>> {
  const csrf = leerCookie('cv_csrf', document.cookie);
  try {
    const res = await fetch(ruta, {
      method: metodo,
      credentials: 'same-origin',
      headers: { ...(tipo ? { 'Content-Type': tipo } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
      body,
    });
    return interpretar<T>(res.status, await res.json().catch(() => null));
  } catch {
    return { ok: false, status: 0, datos: null, mensaje: 'No hay conexión con el servidor', errores: {} };
  }
}

export function enviar<T = Record<string, unknown>>(ruta: string, cuerpo: unknown, metodo: 'POST' | 'PUT' = 'POST'): Promise<Respuesta<T>> {
  return escribir<T>(ruta, metodo, JSON.stringify(cuerpo), 'application/json');
}

/** Sube un archivo en el campo «file»; el navegador arma el multipart con su separador. */
export function subir<T = Record<string, unknown>>(ruta: string, archivo: File): Promise<Respuesta<T>> {
  const formulario = new FormData();
  formulario.append('file', archivo, archivo.name);
  return escribir<T>(ruta, 'POST', formulario);
}
