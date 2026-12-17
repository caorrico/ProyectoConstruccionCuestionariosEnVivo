import type { Page, Route } from '@playwright/test';

// M1 y M2 simulados en memoria con page.route, con los formatos de la API: navegador real sin Docker.
type Cuenta = { user_id: string; nombres: string; apellidos: string; correo: string; status: string; created_at: string };
// Datos simulados de prueba: el contenido de cada pregunta varía según el tipo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cuestionario = { quiz_id: string; title: string; status: string; updated_at: string; questions: Record<string, any>[] };

export const ID_CUESTIONARIO = '7d0e8a52-3f4b-4c1e-9a6d-2b5c8e1f0a11';
const ahora = '2026-12-01T15:00:00.000Z';

export function cuentaPendiente(): Cuenta {
  return { user_id: '0b6f3c1e-8a4d-4f2b-9c7e-5d1a2e3f4b60', nombres: 'Lucía', apellidos: 'Pérez', correo: 'lperez@espe.edu.ec', status: 'PENDIENTE', created_at: ahora };
}

/** Errores mínimos por pregunta, como los devuelve validarCuestionario de M2. */
function validar(q: Cuestionario) {
  const questions = q.questions.flatMap((p, i) => {
    const errors: Record<string, string> = {};
    if (!String(p.prompt ?? '').trim()) errors.prompt = 'Escribe el enunciado';
    if (p.type === 'SINGLE_CHOICE' && !p.correct_answer?.option_id) errors.correct_answer = 'Marca la opción correcta';
    if (p.type === 'SINGLE_CHOICE' && p.data.options.some((o: { text: string }) => !o.text.trim())) errors.data = 'Todas las opciones necesitan texto';
    return Object.keys(errors).length ? [{ order: i + 1, errors }] : [];
  });
  const errors: Record<string, string> = q.questions.length ? {} : { questions: 'Agrega al menos una pregunta' };
  return { valid: !questions.length && !Object.keys(errors).length, errors, questions };
}

const responder = (route: Route, status: number, cuerpo: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) });

export async function simularServicios(page: Page, inicial: { cuentas?: Cuenta[]; roles?: string[] } = {}) {
  const cuentas = inicial.cuentas ?? [];
  const cuestionarios: Cuestionario[] = [];
  const escrituras: { ruta: string; csrf: string | null; cuerpo: unknown }[] = [];
  const detalle = (q: Cuestionario) => ({ ...q, validation: validar(q) });

  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const { pathname, searchParams } = new URL(req.url());
    const metodo = req.method();
    const cuerpo = req.postDataJSON?.() ?? null;
    if (metodo !== 'GET') escrituras.push({ ruta: `${metodo} ${pathname}`, csrf: req.headers()['x-csrf-token'] ?? null, cuerpo });

    if (pathname === '/api/v1/auth/login') {
      if (cuerpo.contrasena !== 'Clave2026') return responder(route, 401, { message: 'Correo o contraseña incorrectos' });
      await page.context().addCookies([{ name: 'cv_csrf', value: 'csrf-prueba', url: new URL(req.url()).origin }]);
      return responder(route, 200, { roles: inicial.roles ?? ['DOCENTE'] });
    }
    if (pathname === '/api/v1/accounts' && metodo === 'GET')
      return responder(route, 200, { items: cuentas.filter(c => c.status === (searchParams.get('status') ?? 'PENDIENTE')) });
    const resolucion = pathname.match(/^\/api\/v1\/accounts\/([\w-]+)\/(approve|reject|suspend|reactivate)$/);
    if (resolucion) {
      const c = cuentas.find(x => x.user_id === resolucion[1])!;
      if (['reject', 'suspend'].includes(resolucion[2]) && !cuerpo.motivo?.trim()) return responder(route, 400, { errors: { motivo: 'El motivo es obligatorio' } });
      c.status = { approve: 'ACTIVA', reject: 'RECHAZADA', suspend: 'SUSPENDIDA', reactivate: 'ACTIVA' }[resolucion[2]]!;
      return responder(route, 200, { user_id: c.user_id, status: c.status });
    }

    if (pathname === '/api/v1/quizzes') {
      if (metodo === 'POST') {
        const q = { quiz_id: ID_CUESTIONARIO, title: cuerpo.title, status: 'BORRADOR', updated_at: ahora, questions: [] };
        cuestionarios.push(q);
        return responder(route, 201, detalle(q));
      }
      if (searchParams.get('status') === 'PUBLICADO')
        return responder(route, 200, { items: cuestionarios.filter(q => q.status === 'PUBLICADO').map(({ quiz_id, title }) => ({ quiz_id, title })) });
      return responder(route, 200, { items: cuestionarios.map(({ questions: _preguntas, ...resumen }) => resumen) });
    }
    const quiz = pathname.match(/^\/api\/v1\/quizzes\/([\w-]+)(?:\/(publish|archive|copy))?$/);
    const q = quiz && cuestionarios.find(x => x.quiz_id === quiz[1]);
    if (!q) return responder(route, 404, { message: 'Cuestionario no encontrado' });
    if (metodo === 'PUT') Object.assign(q, { title: cuerpo.title, questions: cuerpo.questions });
    if (quiz![2] === 'publish') {
      if (!validar(q).valid) return responder(route, 422, { message: 'El cuestionario tiene errores', validation: validar(q) });
      q.status = 'PUBLICADO';
    }
    return responder(route, 200, detalle(q));
  });
  return { cuentas, cuestionarios, escrituras };
}
