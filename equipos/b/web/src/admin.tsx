import React, { useCallback, useEffect, useState } from 'react';
import { api, usePerfil } from './api';
import { Aviso, Cabecera, Cargando, Confirmar, EstadoChip, fecha } from './layout';
import { Vacio } from './results';

type Juego = { gameId: string; pin: string | null; state: string; locked: boolean; ownerName: string | null; ownerEmail: string | null; title: string; createdAt: string;
  totalQuestions: number; questionOrder: number; players: number; online: number };
type Monitor = { serverTime: string; summary: { active: number; players: number; finishedToday: number; interruptedToday: number }; items: Juego[] };
type Registro = { id: string; gameId: string; role: string; action: string; detail: string | null; createdAt: string; title: string | null; ownerName: string | null };
const ACCIONES: Record<string, string> = { CREATE: 'Creó la partida', LOCK: 'Bloqueó la sala', UNLOCK: 'Desbloqueó la sala', EXPEL: 'Expulsó a un jugador', CLOSE_ROUND: 'Cerró una pregunta antes de tiempo',
  FINISH: 'Finalizó la partida', INTERRUPT: 'Interrumpió la partida', PURGE: 'Depuró datos' };
const ROLES: Record<string, string> = { DOCENTE: 'Docente', ADMINISTRADOR: 'Administrador', SISTEMA: 'Sistema' };

/** PRT-34 a PRT-36: monitoreo de partidas activas (cada 5 s), cierre con motivo y registro de acciones. */
export function Administracion() {
  const perfil = usePerfil();
  const [pestana, setPestana] = useState<'monitor' | 'registro'>('monitor');
  const [monitor, setMonitor] = useState<Monitor | null>(null);
  const [registro, setRegistro] = useState<Registro[] | null>(null);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [cerrar, setCerrar] = useState<Juego | null>(null);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [actualizado, setActualizado] = useState<Date | null>(null);
  const cargar = useCallback(async () => {
    try {
      if (pestana === 'monitor') setMonitor(await api<Monitor>('/api/v1/games/admin/monitor'));
      else setRegistro((await api<{ items: Registro[] }>('/api/v1/games/admin/audit')).items);
      setActualizado(new Date()); setError('');
    } catch (e) { setError((e as Error).message); }
  }, [pestana]);
  useEffect(() => {
    if (!perfil?.roles.includes('ADMINISTRADOR')) return;
    void cargar();
    const id = setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 5000);
    return () => clearInterval(id);
  }, [cargar, perfil]);
  useEffect(() => { if (perfil === null) location.href = '/cuentas/ingresar'; }, [perfil]);

  async function finalizar() {
    if (!cerrar) return;
    setOcupado(true); setError('');
    try {
      await api(`/api/v1/games/admin/${cerrar.gameId}/interrupt`, { method: 'POST', body: { reason: motivo.trim() } });
      setExito(`Se finalizó «${cerrar.title}». El docente y los jugadores ven el motivo.`); setCerrar(null); setMotivo(''); await cargar();
    } catch (e) { setError((e as Error).message); } finally { setOcupado(false); }
  }

  let cuerpo: React.ReactNode;
  if (perfil === undefined) cuerpo = <Cargando />;
  else if (!perfil?.roles.includes('ADMINISTRADOR')) cuerpo = <Aviso tipo="error">Esta sección es solo para administradores.</Aviso>;
  else cuerpo = <>
    <div className="encabezado"><div><span className="etiqueta">Administrador</span><h1>{pestana === 'monitor' ? 'Monitoreo de partidas' : 'Registro de acciones'}</h1>
      <p>{pestana === 'monitor' ? 'Partidas activas en este momento. Se actualiza cada 5 segundos.' : 'Acciones de docentes y administradores sobre las partidas.'}</p></div>
      <span className="chip" role="status">{actualizado ? `Actualizado ${actualizado.toLocaleTimeString('es-EC')}` : 'Cargando…'}</span></div>
    <div className="fila" role="tablist" aria-label="Secciones de monitoreo" style={{ marginBottom: '1rem' }}>
      <button type="button" role="tab" aria-selected={pestana === 'monitor'} className={`boton ${pestana === 'monitor' ? '' : 'boton-suave'}`} onClick={() => setPestana('monitor')}>Partidas activas</button>
      <button type="button" role="tab" aria-selected={pestana === 'registro'} className={`boton ${pestana === 'registro' ? '' : 'boton-suave'}`} onClick={() => setPestana('registro')}>Registro de acciones</button>
    </div>
    {error && <Aviso tipo="error">{error}</Aviso>}
    {exito && <Aviso tipo="exito">{exito}</Aviso>}
    {pestana === 'monitor' ? (monitor === null ? <Cargando /> : <div className="pila">
      <div className="metricas">
        <div className="metrica"><span>Partidas activas</span><strong>{monitor.summary.active}</strong></div>
        <div className="metrica"><span>Jugadores en partidas</span><strong>{monitor.summary.players}</strong></div>
        <div className="metrica"><span>Finalizadas hoy</span><strong>{monitor.summary.finishedToday}</strong></div>
        <div className="metrica"><span>Interrumpidas hoy</span><strong>{monitor.summary.interruptedToday}</strong></div>
      </div>
      {monitor.items.length === 0 ? <div className="tarjeta"><Vacio icono="🟢"><p>No hay partidas activas en este momento.</p></Vacio></div> : (
        <div className="tabla-contenedor"><table className="tabla-tarjetas">
          <thead><tr><th scope="col">PIN</th><th scope="col">Docente</th><th scope="col">Cuestionario</th><th scope="col" className="num">Jugadores</th><th scope="col">Estado</th><th scope="col" className="num">Pregunta</th><th scope="col"><span className="oculto">Acción</span></th></tr></thead>
          <tbody>{monitor.items.map(g => <tr key={g.gameId}>
            <td data-titulo="PIN"><strong style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '.08em' }}>{g.pin ?? '—'}</strong>{g.locked && <span className="oculto"> (sala bloqueada)</span>}{g.locked ? ' 🔒' : ''}</td>
            <td data-titulo="Docente">{g.ownerName ?? 'Docente'}<br /><small className="tenue">{g.ownerEmail}</small></td>
            <td data-titulo="Cuestionario">{g.title}<br /><small className="tenue">Desde {fecha(g.createdAt)}</small></td>
            <td data-titulo="Jugadores" className="num">{g.players}/30<br /><small className="tenue">{g.online} en línea</small></td>
            <td data-titulo="Estado"><EstadoChip estado={g.state} /></td>
            <td data-titulo="Pregunta" className="num">{g.questionOrder}/{g.totalQuestions}</td>
            <td><button type="button" className="boton boton-peligro" onClick={() => { setExito(''); setMotivo(''); setCerrar(g); }}>Finalizar</button></td></tr>)}</tbody>
        </table></div>)}
    </div>) : (registro === null ? <Cargando /> : registro.length === 0 ? <div className="tarjeta"><Vacio icono="📝"><p>Aún no hay acciones registradas.</p></Vacio></div> : (
      <div className="tabla-contenedor"><table className="tabla-tarjetas">
        <thead><tr><th scope="col">Fecha</th><th scope="col">Rol</th><th scope="col">Acción</th><th scope="col">Partida</th><th scope="col">Detalle</th></tr></thead>
        <tbody>{registro.map(r => <tr key={r.id}><td data-titulo="Fecha">{fecha(r.createdAt)}</td><td data-titulo="Rol"><span className={`chip ${r.role === 'ADMINISTRADOR' ? 'chip-peligro' : 'chip-primario'}`}>{ROLES[r.role] ?? r.role}</span></td>
          <td data-titulo="Acción">{ACCIONES[r.action] ?? r.action}</td><td data-titulo="Partida">{r.title ?? '—'}{r.ownerName ? <><br /><small className="tenue">{r.ownerName}</small></> : null}</td>
          <td data-titulo="Detalle" style={{ overflowWrap: 'anywhere' }}>{r.detail ?? '—'}</td></tr>)}</tbody>
      </table></div>))}
    {cerrar && <Confirmar titulo="Finalizar partida" confirmar="Finalizar partida" peligro ocupado={ocupado} deshabilitado={motivo.trim().length < 5} onCancelar={() => setCerrar(null)} onConfirmar={() => void finalizar()}>
      <p>Vas a cerrar <strong>{cerrar.title}</strong> (PIN {cerrar.pin}) de {cerrar.ownerName ?? 'un docente'} con {cerrar.players} jugadores. El docente y los jugadores verán el motivo y la acción quedará registrada.</p>
      <div className="campo"><label htmlFor="motivo">Motivo (obligatorio)</label><textarea id="motivo" value={motivo} maxLength={300} autoFocus onChange={e => setMotivo(e.target.value)} aria-describedby="motivo-ayuda" />
        <small id="motivo-ayuda">Entre 5 y 300 caracteres. Ej.: apodos ofensivos en la sala.</small></div>
    </Confirmar>}
  </>;
  return <>
    <a className="saltar" href="#contenido">Saltar al contenido</a>
    <Cabecera perfil={perfil} actual="/admin/partidas" />
    <main id="contenido" className="contenido">{cuerpo}</main>
    <footer className="pie">Universidad de las Fuerzas Armadas ESPE · Cuestionarios en Vivo</footer>
  </>;
}
