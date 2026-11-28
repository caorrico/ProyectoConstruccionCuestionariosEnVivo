export type Seccion = 'cuentas' | 'cuestionarios';

export interface Ruta {
  seccion: Seccion;
  pagina: string;
}

export const RUTA_INICIAL = '/cuentas/ingresar';

const SECCIONES: readonly string[] = ['cuentas', 'cuestionarios'];

/** Traduce la ruta del navegador a sección y página; null si no pertenece al equipo A. */
export function resolverRuta(pathname: string): Ruta | null {
  const partes = pathname.split('/').filter(Boolean);
  if (partes.length === 0 || partes.length > 2) return null;
  const [seccion, pagina = 'inicio'] = partes;
  if (!SECCIONES.includes(seccion) || !/^[a-z0-9-]+$/.test(pagina)) return null;
  return { seccion: seccion as Seccion, pagina };
}
