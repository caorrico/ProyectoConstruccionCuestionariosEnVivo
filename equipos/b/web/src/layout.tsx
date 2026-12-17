import React from 'react';
import { salir, type Perfil } from './api';

export function Marca({ href }: { href: string }) {
  return <a className="marca" href={href}><span className="marca-logo" aria-hidden="true">?</span>Cuestionarios en Vivo</a>;
}

const iniciales = (p: Perfil) => `${p.nombres[0] ?? ''}${p.apellidos[0] ?? ''}`.toUpperCase();

/** Cabecera común del docente y del administrador (prototipo PRT-09 y PRT-34). */
export function Cabecera({ perfil, actual }: { perfil: Perfil | null | undefined; actual: string }) {
  const admin = perfil?.roles.includes('ADMINISTRADOR');
  const docente = perfil?.roles.includes('DOCENTE');
  const enlaces: [string, string][] = [];
  if (docente) enlaces.push(['/cuestionarios', 'Mis cuestionarios'], ['/partidas/historial', 'Historial y reportes']);
  if (admin) enlaces.push(['/cuentas/administracion', 'Cuentas docentes'], ['/admin/partidas', 'Monitoreo de partidas']);
  return (
    <header className="barra">
      <div className="barra-interior">
        <Marca href={docente ? '/cuestionarios' : admin ? '/admin/partidas' : '/jugar'} />
        <nav className="navegacion" aria-label="Secciones">
          {enlaces.map(([href, texto]) => <a key={href} href={href} aria-current={actual === href ? 'page' : undefined}>{texto}</a>)}
          {perfil && <span className="usuario"><span className="avatar" aria-hidden="true">{iniciales(perfil)}</span><span className="usuario-nombre">{perfil.nombres} {perfil.apellidos}</span>
            <button type="button" className="enlace-nav" onClick={() => void salir()}>Salir</button></span>}
          {perfil === null && <a href="/cuentas/ingresar">Iniciar sesión</a>}
        </nav>
      </div>
    </header>
  );
}

export function Aviso({ tipo, children }: { tipo: 'error' | 'exito' | 'info' | 'alerta'; children: React.ReactNode }) {
  const prefijo = tipo === 'error' ? 'Error: ' : tipo === 'exito' ? 'Listo: ' : tipo === 'alerta' ? 'Atención: ' : '';
  return <div className={`aviso aviso-${tipo}`} role={tipo === 'error' || tipo === 'alerta' ? 'alert' : 'status'}><div>{prefijo && <strong>{prefijo}</strong>}{children}</div></div>;
}

export function Cargando({ texto = 'Cargando' }: { texto?: string }) {
  return <p role="status" className="tenue centro" style={{ padding: '2rem 0' }}><span className="cargando" aria-hidden="true"><span /><span /><span /></span> {texto}…</p>;
}

export function Confirmar({ titulo, children, confirmar, peligro, onConfirmar, onCancelar, ocupado, deshabilitado }:
  { titulo: string; children: React.ReactNode; confirmar: string; peligro?: boolean; onConfirmar: () => void; onCancelar: () => void; ocupado?: boolean; deshabilitado?: boolean }) {
  React.useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancelar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCancelar]);
  return (
    <div className="fondo-dialogo" onClick={e => { if (e.target === e.currentTarget) onCancelar(); }}>
      <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="dialogo-titulo">
        <h2 id="dialogo-titulo">{titulo}</h2>
        {children}
        <div className="fila" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
          <button type="button" className="boton boton-suave" onClick={onCancelar}>Cancelar</button>
          <button type="button" className={`boton ${peligro ? 'boton-peligro' : ''}`} disabled={ocupado || deshabilitado} onClick={onConfirmar} autoFocus={!deshabilitado}>{ocupado ? 'Procesando…' : confirmar}</button>
        </div>
      </div>
    </div>
  );
}

export const ESTADOS: Record<string, { texto: string; clase: string }> = {
  WAITING: { texto: 'Sala de espera', clase: 'chip-primario' },
  QUESTION_OPEN: { texto: 'Pregunta en curso', clase: 'chip-aviso' },
  ROUND_RANKING: { texto: 'Mostrando resultados', clase: 'chip-primario' },
  FINISHED: { texto: 'Finalizada', clase: 'chip-exito' },
  INTERRUPTED: { texto: 'Interrumpida', clase: 'chip-peligro' },
};
export function EstadoChip({ estado }: { estado: string }) {
  const e = ESTADOS[estado] ?? { texto: estado, clase: '' };
  return <span className={`chip ${e.clase}`}><span className="punto" aria-hidden="true" />{e.texto}</span>;
}
export const fecha = (v: string | null | undefined) => v ? new Date(v).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
