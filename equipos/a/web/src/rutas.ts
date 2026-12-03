export type Seccion = 'cuentas' | 'cuestionarios';

export interface Ruta {
  seccion: Seccion;
  pagina: string;
}

export const RUTA_INICIAL = '/cuentas/ingresar';

const SECCIONES: readonly string[] = ['cuentas', 'cuestionarios'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Identificador del cuestionario si la ruta es /cuestionarios/<uuid>; si no, null. */
export const idCuestionario = (ruta: Ruta) => (ruta.seccion === 'cuestionarios' && UUID.test(ruta.pagina) ? ruta.pagina : null);

const BASE_PARTIDAS = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PARTIDAS_URL ?? '';

/**
 * Contrato v1: el panel enlaza a la creación de partidas de B. La base sale de `VITE_PARTIDAS_URL` al compilar;
 * vacía (o no http/https) usa el mismo origen, que es lo que hace el gateway integrado.
 */
export function enlacePartida(quizId: string, base = BASE_PARTIDAS) {
  const origen = /^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(base) ? base.replace(/\/+$/, '') : '';
  return `${origen}/partidas/nueva?quiz_id=${encodeURIComponent(quizId)}`;
}

export function navegar(destino: string) {
  window.history.pushState(null, '', destino);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Traduce la ruta del navegador a sección y página; null si no pertenece al equipo A. */
export function resolverRuta(pathname: string): Ruta | null {
  const partes = pathname.split('/').filter(Boolean);
  if (partes.length === 0 || partes.length > 2) return null;
  const [seccion, pagina = 'inicio'] = partes;
  if (!SECCIONES.includes(seccion) || !/^[a-z0-9-]+$/.test(pagina)) return null;
  return { seccion: seccion as Seccion, pagina };
}
