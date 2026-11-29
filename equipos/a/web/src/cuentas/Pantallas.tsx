import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { enviar, tokenDeEnlace, type Respuesta } from '../api';

// Las reglas de RN-01/RN-02 se validan solo en M1, que responde un error por campo; así no se duplican.
// En el navegador queda únicamente la confirmación de la contraseña, que el servidor no recibe.
type Errores = Record<string, string>;
export type Aviso = { tipo: 'exito' | 'error'; texto: string } | null;

// El estado se anuncia también con texto («Error:», «Listo:»), no solo con color; el foco pasa al aviso.
export function Mensaje({ aviso }: { aviso: Aviso }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [aviso]);
  if (!aviso) return null;
  return (
    <div ref={ref} tabIndex={-1} role={aviso.tipo === 'error' ? 'alert' : 'status'} className={`aviso aviso-${aviso.tipo}`}>
      <strong>{aviso.tipo === 'error' ? 'Error: ' : 'Listo: '}</strong>{aviso.texto}
    </div>
  );
}

type CampoProps = { id: string; etiqueta: string; valor: string; alCambiar: (v: string) => void; tipo?: string; error?: string; ayuda?: string; auto?: string };

function Campo({ id, etiqueta, valor, alCambiar, tipo = 'text', error, ayuda, auto }: CampoProps) {
  const descrita = [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input id={id} type={tipo} value={valor} autoComplete={auto} aria-invalid={error ? true : undefined}
        aria-describedby={descrita} onChange={e => alCambiar(e.target.value)} />
      {ayuda && <small id={`${id}-ayuda`}>{ayuda}</small>}
      {error && <span id={`${id}-error`} className="error-campo">{error}</span>}
    </div>
  );
}

const Tarjeta = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="tarjeta tarjeta-lavanda formulario" aria-labelledby="titulo">
    <h1 id="titulo">{titulo}</h1>
    {children}
  </section>
);

// Estado común de los formularios: valores, errores por campo (locales o de M1), aviso y envío único.
function useFormulario<K extends string>(inicial: Record<K, string>) {
  const [d, setD] = useState(inicial);
  const [errores, setErrores] = useState<Errores>({});
  const [aviso, setAviso] = useState<Aviso>(null);
  const [enviando, setEnviando] = useState(false);
  const campo = (id: K) => ({ id, valor: d[id], error: errores[id], alCambiar: (v: string) => setD(x => ({ ...x, [id]: v })) });

  async function enviarCon<T>(locales: Errores, ruta: string, cuerpo: unknown): Promise<Respuesta<T> | null> {
    setErrores(locales);
    if (Object.keys(locales).length) {
      setAviso({ tipo: 'error', texto: 'Revisa los campos marcados' });
      return null;
    }
    setEnviando(true);
    const r = await enviar<T>(ruta, cuerpo);
    setEnviando(false);
    setErrores(r.errores);
    setAviso(r.ok ? null : { tipo: 'error', texto: r.mensaje }); // 400, 401, 403 (estado), 409 o 429 (RN-04)
    return r;
  }
  return { d, aviso, setAviso, enviando, campo, enviarCon };
}

function Registro() {
  const f = useFormulario({ nombres: '', apellidos: '', correo: '', contrasena: '', confirmacion: '' });

  async function alEnviar(e: FormEvent) {
    e.preventDefault();
    const { confirmacion, ...cuerpo } = f.d;
    const locales: Errores = confirmacion === cuerpo.contrasena ? {} : { confirmacion: 'Las contraseñas no coinciden' };
    const r = await f.enviarCon(locales, '/api/v1/auth/register', cuerpo);
    if (r?.ok) f.setAviso({ tipo: 'exito', texto: `Te enviamos un enlace de verificación a ${f.d.correo.trim()}; vence en 24 horas.` });
  }

  return (
    <Tarjeta titulo="Crear cuenta de docente">
      <Mensaje aviso={f.aviso} />
      <form onSubmit={alEnviar} noValidate>
        <Campo {...f.campo('nombres')} etiqueta="Nombres" auto="given-name" />
        <Campo {...f.campo('apellidos')} etiqueta="Apellidos" auto="family-name" />
        <Campo {...f.campo('correo')} etiqueta="Correo institucional" tipo="email" ayuda="Debe terminar en @espe.edu.ec" auto="email" />
        <Campo {...f.campo('contrasena')} etiqueta="Contraseña" tipo="password" ayuda="Mínimo 8 caracteres, con una mayúscula y un número" auto="new-password" />
        <Campo {...f.campo('confirmacion')} etiqueta="Repite la contraseña" tipo="password" auto="new-password" />
        <button type="submit" className="boton" disabled={f.enviando}>{f.enviando ? 'Registrando…' : 'Registrarme'}</button>
      </form>
      <p>¿Ya tienes cuenta? <a href="/cuentas/ingresar">Inicia sesión</a></p>
    </Tarjeta>
  );
}

function Verificacion() {
  const f = useFormulario({ correo: '' });
  const [token] = useState(() => tokenDeEnlace(window.location.search));
  const [verificando, setVerificando] = useState(!!token);
  const intentado = useRef(false);
  const { setAviso } = f;

  useEffect(() => {
    if (!token) return setAviso({ tipo: 'error', texto: 'El enlace no es válido. Solicita uno nuevo.' });
    if (intentado.current) return;
    intentado.current = true; // el enlace es de un solo uso: no se reintenta
    void enviar('/api/v1/auth/verify', { token }).then(r => {
      setVerificando(false);
      setAviso(r.ok ? { tipo: 'exito', texto: 'Correo verificado. Un administrador revisará tu cuenta y te avisaremos por correo.' } : { tipo: 'error', texto: r.mensaje });
    });
  }, [token, setAviso]);

  async function reenviar(e: FormEvent) {
    e.preventDefault();
    const r = await f.enviarCon({}, '/api/v1/auth/verification/resend', f.d);
    if (r?.ok) f.setAviso({ tipo: 'exito', texto: r.mensaje });
  }

  return (
    <Tarjeta titulo="Verificar correo">
      {verificando && <p role="status">Verificando tu enlace…</p>}
      <Mensaje aviso={f.aviso} />
      <form onSubmit={reenviar} noValidate>
        <h2>¿Necesitas otro enlace?</h2>
        <Campo {...f.campo('correo')} etiqueta="Correo institucional" tipo="email" auto="email" />
        <button type="submit" className="boton boton-secundario" disabled={f.enviando}>Reenviar enlace</button>
      </form>
    </Tarjeta>
  );
}

function Ingreso() {
  const f = useFormulario({ correo: '', contrasena: '' });

  async function alEnviar(e: FormEvent) {
    e.preventDefault();
    const r = await f.enviarCon<{ roles: string[] }>({}, '/api/v1/auth/login', f.d);
    if (r?.ok) window.location.assign(r.datos?.roles.includes('ADMINISTRADOR') ? '/cuentas/administracion' : '/cuestionarios');
  }

  return (
    <Tarjeta titulo="Iniciar sesión">
      <Mensaje aviso={f.aviso} />
      <form onSubmit={alEnviar} noValidate>
        <Campo {...f.campo('correo')} etiqueta="Correo institucional" tipo="email" auto="username" />
        <Campo {...f.campo('contrasena')} etiqueta="Contraseña" tipo="password" auto="current-password" />
        <button type="submit" className="boton" disabled={f.enviando}>{f.enviando ? 'Ingresando…' : 'Ingresar'}</button>
      </form>
      <p>¿Aún no tienes cuenta? <a href="/cuentas/registro">Regístrate</a></p>
    </Tarjeta>
  );
}

export function PaginaCuentas({ pagina }: { pagina: string }) {
  if (pagina === 'registro') return <Registro />;
  if (pagina === 'verificar') return <Verificacion />;
  return <Ingreso />;
}
