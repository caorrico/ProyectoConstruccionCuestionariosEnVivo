// Cliente HTTP de la aplicación de partidas. El docente y el administrador usan la cookie HttpOnly de A
// (mismo origen detrás del gateway) con doble envío CSRF; el estudiante usa su token de sesión de partida.
import { useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function csrf(): string {
  return document.cookie.split(';').map(x => x.trim()).find(x => x.startsWith('cv_csrf='))?.slice('cv_csrf='.length) ?? '';
}

const GENERICO: Record<number, string> = {
  401: 'Tu sesión terminó. Vuelve a ingresar.',
  403: 'No tienes permiso para esta acción. Recarga la página e inténtalo de nuevo.',
  429: 'Demasiadas solicitudes seguidas. Espera unos segundos.',
  503: 'El servicio no está disponible en este momento. Inténtalo de nuevo en unos segundos.',
};

export async function api<T = unknown>(path: string, options: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  else if (options.method && options.method !== 'GET') headers['X-CSRF-Token'] = csrf();
  let res: Response;
  try {
    res = await fetch(path, { method: options.method ?? 'GET', credentials: 'same-origin', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  } catch {
    throw new ApiError(0, 'Sin conexión con el servidor. Revisa tu red Wi-Fi.');
  }
  const data = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!res.ok) {
    const message = data && typeof data.message === 'string' && res.status === 400 ? data.message : GENERICO[res.status] ?? 'No pudimos completar la solicitud. Inténtalo de nuevo.';
    throw new ApiError(res.status, message);
  }
  return data as T;
}

/** Diferencia entre el reloj del servidor y el del dispositivo, para que el contador no dependa de la hora del celular. */
export function useServerClock(serverTime: string | undefined) {
  const offset = useRef(0);
  if (serverTime) { const t = Date.parse(serverTime); if (Number.isFinite(t)) offset.current = t - Date.now(); }
  return () => Date.now() + offset.current;
}

export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(id); }, [intervalMs]);
  return now;
}

/**
 * Vista en vivo: se suscribe a los eventos del servidor (SSE leído con fetch para poder enviar la cabecera
 * Authorization) y vuelve a pedir la vista ante cada cambio. Si el flujo falla, sigue con consultas periódicas.
 */
export function useLiveView<T>(viewPath: string | null, eventsPath: string | null, token: string | undefined, onAuthError: (e: ApiError) => void) {
  const [view, setView] = useState<T | null>(null);
  const [connected, setConnected] = useState(true);
  const authRef = useRef(onAuthError); authRef.current = onAuthError;
  useEffect(() => {
    if (!viewPath) { setView(null); return; }
    let active = true, inFlight = false, again = false, streaming = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const refresh = async () => {
      if (inFlight) { again = true; return; }
      inFlight = true;
      try {
        const value = await api<T>(viewPath, { token });
        if (active) { setView(value); setConnected(true); }
      } catch (e) {
        if (!active) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 400)) { authRef.current(e); active = false; controller.abort(); return; }
        setConnected(false);
      } finally {
        inFlight = false;
        if (again && active) { again = false; void refresh(); }
      }
    };
    const poll = () => {
      if (!active) return;
      void refresh();
      timer = setTimeout(poll, streaming ? 8000 : 1500);
    };
    const stream = async () => {
      while (active && eventsPath) {
        try {
          const res = await fetch(eventsPath, { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'same-origin', signal: controller.signal, cache: 'no-store' });
          if (!res.ok || !res.body) throw new Error('sin flujo');
          streaming = true; setConnected(true);
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            let index;
            while ((index = buffer.indexOf('\n\n')) >= 0) {
              const block = buffer.slice(0, index); buffer = buffer.slice(index + 2);
              if (/^event: (change|ready)/m.test(block)) void refresh();
            }
          }
        } catch { /* se reintenta */ }
        streaming = false;
        if (active) await new Promise(r => setTimeout(r, 2000));
      }
    };
    poll();
    void stream();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; controller.abort(); if (timer) clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [viewPath, eventsPath, token]);
  return { view, connected, setView };
}

export type Perfil = { user_id: string; correo: string; nombres: string; apellidos: string; roles: string[] };
export function usePerfil() {
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  useEffect(() => {
    api<Perfil>('/api/v1/auth/me').then(setPerfil).catch(() => setPerfil(null));
    // /me renueva la sesión deslizante: mantiene vivo el panel del docente durante toda la clase.
    const id = setInterval(() => { api<Perfil>('/api/v1/auth/me').catch(() => undefined); }, 240000);
    return () => clearInterval(id);
  }, []);
  return perfil;
}
export async function salir() {
  await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
  location.href = '/cuentas/ingresar';
}
