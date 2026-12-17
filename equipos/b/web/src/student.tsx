import React, { useCallback, useState } from 'react';
import { api, ApiError, useLiveView, useNow, useServerClock } from './api';
import { Aviso, Cargando, Marca } from './layout';
import { Podio, type PublicResults } from './results';

type Item = { id: string; text: string };
export type Question = { id: string; order: number; prompt: string; type: string; time_limit_seconds: number; data: { options?: Item[]; left?: Item[]; right?: Item[] } };
export type Reveal = { type: string; correctOptionIds?: string[]; correctValue?: boolean; correctPairs?: { left: string; right: string }[]; acceptedAnswers?: string[];
  distribution: { id: string; text: string; count: number; correct: boolean }[]; answered: number; correct: number; participants: number };
type Round = { id: string; opensAt: string; closesAt: string; answered: boolean; question: Question };
type View = { participantId: string; nickname: string; state: string; title?: string; totalQuestions?: number; players?: number; questionOrder?: number; serverTime: string;
  round?: Round; question?: Question; reveal?: Reveal; mine?: { answered: boolean; correct: boolean }; results?: PublicResults; interruptReason?: string | null };
type Session = { gameId: string; token: string; nickname: string };
const CLAVE = 'cv-partida-estudiante';

function guardada(): Session | null {
  try { const s = JSON.parse(localStorage.getItem(CLAVE) ?? 'null'); return s && typeof s.gameId === 'string' && typeof s.token === 'string' ? s : null; } catch { return null; }
}
export const LETRAS = ['A', 'B', 'C', 'D', 'E', 'F'];

function Ingreso({ onJoin }: { onJoin: (s: Session) => void }) {
  const inicial = new URLSearchParams(location.search).get('pin')?.replace(/\D/g, '').slice(0, 6) ?? '';
  const [paso, setPaso] = useState<1 | 2>(inicial.length === 6 ? 2 : 1);
  const [pin, setPin] = useState(inicial);
  const [apodo, setApodo] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function unirse(e: React.FormEvent) {
    e.preventDefault(); setError('');
    const nick = apodo.trim();
    if (nick.length < 3 || nick.length > 15) { setError('El apodo debe tener de 3 a 15 caracteres.'); return; }
    setOcupado(true);
    try {
      const r = await api<{ gameId: string; token: string }>('/api/v1/games/join', { method: 'POST', body: { pin, nickname: nick }, token: undefined });
      onJoin({ gameId: r.gameId, token: r.token, nickname: nick });
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      if (/PIN|comenzó|llena|cerrada/i.test(msg)) setPaso(1);
    } finally { setOcupado(false); }
  }
  return (
    <section className="panel-juego" aria-labelledby="titulo-ingreso">
      <div className="pasos" aria-hidden="true"><span className="activo" /><span className={paso === 2 ? 'activo' : ''} /></div>
      {paso === 1 ? (
        <form onSubmit={e => { e.preventDefault(); setError(''); if (/^\d{6}$/.test(pin)) setPaso(2); else setError('El PIN tiene 6 dígitos.'); }} noValidate>
          <div className="icono-circulo" aria-hidden="true">#</div>
          <h1 id="titulo-ingreso">Ingresa el PIN de la partida</h1>
          <p className="centro tenue">Lo ves en la pantalla del aula. No necesitas crear una cuenta.</p>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="campo">
            <label htmlFor="pin" className="oculto">PIN de 6 dígitos</label>
            <input id="pin" className="entrada-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} placeholder="000000" autoFocus
              aria-invalid={error ? true : undefined} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          </div>
          <button type="submit" className="boton boton-grande boton-bloque" disabled={pin.length !== 6}>Continuar</button>
        </form>
      ) : (
        <form onSubmit={unirse} noValidate>
          <div className="icono-circulo" aria-hidden="true">☺</div>
          <h1 id="titulo-ingreso">Elige tu apodo</h1>
          <p className="centro tenue">Así aparecerás en el ranking de la partida <strong>{pin}</strong>.</p>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="campo">
            <label htmlFor="apodo">Apodo</label>
            <input id="apodo" value={apodo} maxLength={15} autoComplete="nickname" autoFocus placeholder="Ej.: Sofi_23" aria-describedby="apodo-ayuda"
              aria-invalid={error ? true : undefined} onChange={e => setApodo(e.target.value)} />
            <small id="apodo-ayuda">De 3 a 15 letras o números. No uses palabras ofensivas.</small>
          </div>
          <button type="submit" className="boton boton-grande boton-bloque" disabled={ocupado || apodo.trim().length < 3}>{ocupado ? 'Entrando…' : '¡Entrar a la sala!'}</button>
          <p className="centro" style={{ marginTop: '.75rem' }}><button type="button" className="boton-texto" onClick={() => { setPaso(1); setError(''); }}>Cambiar PIN</button></p>
        </form>
      )}
    </section>
  );
}

function payload(q: Question, sel: Sel) {
  switch (q.type) {
    case 'SINGLE_CHOICE': return { option_id: sel.uno };
    case 'TRUE_FALSE': return { value: sel.uno === 'true' };
    case 'MULTIPLE_CHOICE': return { option_ids: sel.varios };
    case 'MATCHING': return { pairs: (q.data.left ?? []).map(x => ({ left_id: x.id, right_id: sel.pares[x.id] })) };
    default: return { text: sel.texto.trim() };
  }
}
type Sel = { uno: string; varios: string[]; pares: Record<string, string>; texto: string };
const vacia = (): Sel => ({ uno: '', varios: [], pares: {}, texto: '' });

export function opcionesDe(q: Question): Item[] {
  return q.type === 'TRUE_FALSE' ? [{ id: 'true', text: 'Verdadero' }, { id: 'false', text: 'Falso' }] : q.data.options ?? [];
}

function Pregunta({ view, session, ahora }: { view: View; session: Session; ahora: number }) {
  const round = view.round!; const q = round.question;
  const [sel, setSel] = useState<Sel>(vacia);
  const [estado, setEstado] = useState<'libre' | 'enviando' | 'enviada'>(round.answered ? 'enviada' : 'libre');
  const [error, setError] = useState('');
  const enviada = estado === 'enviada' || round.answered;
  const cerrada = Date.parse(round.closesAt) <= ahora;
  async function enviar(s: Sel) {
    if (estado !== 'libre') return;
    setEstado('enviando'); setError('');
    try { await api(`/api/v1/games/${session.gameId}/rounds/${round.id}/answers`, { method: 'POST', body: payload(q, s), token: session.token }); setEstado('enviada'); }
    catch (e) { setError((e as Error).message); setEstado('libre'); }
  }
  const total = Math.max(1, Date.parse(round.closesAt) - Date.parse(round.opensAt));
  const resta = Math.max(0, Date.parse(round.closesAt) - ahora);
  const segundos = Math.ceil(resta / 1000);
  const cabecera = (
    <>
      <div className="barra-juego"><span>Pregunta {q.order} de {view.totalQuestions}</span>
        <span className={`contador ${segundos <= 5 ? 'urgente' : ''}`} role="timer" aria-label={`${segundos} segundos restantes`}>{segundos} s</span></div>
      <div className={`tiempo-barra ${segundos <= 5 ? 'urgente' : ''}`} aria-hidden="true"><span style={{ width: `${(100 * resta) / total}%` }} /></div>
      <h1 className="enunciado">{q.prompt}</h1>
    </>
  );
  if (enviada) return <>{cabecera}<div className="centro" role="status"><div className="icono-circulo exito" aria-hidden="true">✓</div><h2>¡Respuesta enviada!</h2><p className="tenue">Espera a que termine el tiempo para ver si acertaste.</p></div></>;
  if (cerrada) return <>{cabecera}<div className="centro" role="status"><div className="icono-circulo" aria-hidden="true">⌛</div><h2>Se acabó el tiempo</h2><p className="tenue">Calculando resultados…</p></div></>;
  const opciones = opcionesDe(q);
  return (
    <>
      {cabecera}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {(q.type === 'SINGLE_CHOICE' || q.type === 'TRUE_FALSE') && <>
        <p className="centro tenue">Toca tu respuesta</p>
        <div className="opciones-juego" role="group" aria-label="Opciones de respuesta">
          {opciones.map((o, i) => <button key={o.id} type="button" className={`opcion op-${i + 1}`} disabled={estado !== 'libre'} onClick={() => { const s = { ...sel, uno: o.id }; setSel(s); void enviar(s); }}>
            <span className="letra" aria-hidden="true"><span>{LETRAS[i]}</span></span><span><span className="oculto">Opción {LETRAS[i]}: </span>{o.text}</span></button>)}
        </div></>}
      {q.type === 'MULTIPLE_CHOICE' && <>
        <p className="centro tenue">Marca todas las opciones correctas y envía</p>
        <div className="opciones-juego" role="group" aria-label="Opciones de respuesta">
          {opciones.map((o, i) => { const on = sel.varios.includes(o.id); return <button key={o.id} type="button" aria-pressed={on} className={`opcion op-${i + 1}`}
            onClick={() => setSel({ ...sel, varios: on ? sel.varios.filter(x => x !== o.id) : [...sel.varios, o.id] })}>
            <span className="letra" aria-hidden="true"><span>{LETRAS[i]}</span></span><span>{o.text}</span></button>; })}
        </div>
        <button type="button" className="boton boton-grande boton-bloque" style={{ marginTop: '1rem' }} disabled={!sel.varios.length || estado !== 'libre'} onClick={() => void enviar(sel)}>Enviar respuesta</button></>}
      {q.type === 'MATCHING' && <>
        <p className="centro tenue">Relaciona cada elemento con su pareja</p>
        <div className="emparejar">
          {(q.data.left ?? []).map(l => <label key={l.id}>{l.text}
            <select className="control" value={sel.pares[l.id] ?? ''} onChange={e => setSel({ ...sel, pares: { ...sel.pares, [l.id]: e.target.value } })}>
              <option value="">Selecciona…</option>{(q.data.right ?? []).map(r => <option key={r.id} value={r.id}>{r.text}</option>)}</select></label>)}
        </div>
        <button type="button" className="boton boton-grande boton-bloque" style={{ marginTop: '1rem' }}
          disabled={estado !== 'libre' || (q.data.left ?? []).some(l => !sel.pares[l.id]) || new Set(Object.values(sel.pares)).size !== Object.values(sel.pares).length}
          onClick={() => void enviar(sel)}>Enviar respuesta</button></>}
      {q.type === 'SHORT_ANSWER' && <form onSubmit={e => { e.preventDefault(); void enviar(sel); }}>
        <div className="campo"><label htmlFor="corta">Tu respuesta</label><input id="corta" value={sel.texto} maxLength={200} autoFocus onChange={e => setSel({ ...sel, texto: e.target.value })} /></div>
        <button type="submit" className="boton boton-grande boton-bloque" disabled={!sel.texto.trim() || estado !== 'libre'}>Enviar respuesta</button></form>}
    </>
  );
}

export function Solucion({ reveal, question }: { reveal: Reveal; question: Question }) {
  if (reveal.correctPairs) return <ul className="clasificacion">{reveal.correctPairs.map((p, i) => <li key={i} style={{ gridTemplateColumns: '1fr' }}><span><strong>{p.left}</strong> → {p.right}</span></li>)}</ul>;
  if (reveal.acceptedAnswers) return <p>Respuesta aceptada: <strong>{reveal.acceptedAnswers.join(' · ')}</strong></p>;
  const opciones = opcionesDe(question);
  const correctas = reveal.distribution.filter(d => d.correct).map(d => `${LETRAS[opciones.findIndex(o => o.id === d.id)] ?? ''}. ${d.text}`);
  return <p>Respuesta correcta: <strong>{correctas.join(' · ')}</strong></p>;
}

function Resultado({ view }: { view: View }) {
  const me = view.results?.status === 'ready' ? view.results.me : null;
  const bien = view.mine?.correct;
  const respondio = view.mine?.answered;
  return (
    <>
      <div className="barra-juego"><span>Pregunta {view.questionOrder} de {view.totalQuestions}</span><span>{view.nickname}</span></div>
      <div className={`resultado ${bien ? 'bien' : 'mal'}`} role="status">
        <span aria-hidden="true" style={{ fontSize: '2.4rem' }}>{bien ? '✓' : respondio ? '✗' : '⌛'}</span>
        <span className="grande">{bien ? '¡Correcto!' : respondio ? 'Incorrecto' : 'Sin respuesta'}</span>
        {me ? <span className="puntos">+{me.lastPoints} puntos</span> : <span className="puntos">Calculando puntos…</span>}
      </div>
      {view.reveal && view.question && <div className="tarjeta" style={{ boxShadow: 'none' }}><Solucion reveal={view.reveal} question={view.question} /></div>}
      {me && <div className="posicion"><div><span className="tenue">Tu posición</span><strong>{me.position}°</strong></div><div><span className="tenue">Puntaje total</span><strong>{me.points}</strong></div></div>}
      <p className="centro tenue">Espera a que tu docente abra la siguiente pregunta.</p>
    </>
  );
}

function Final({ view }: { view: View }) {
  const r = view.results;
  if (!r || r.status !== 'ready') return <Cargando texto="Calculando el podio" />;
  const me = r.me;
  return (
    <>
      <div className="resultado neutro" role="status"><span className="grande">¡Partida terminada!</span>
        {me && <span className="puntos">Quedaste en el puesto {me.position} de {r.players}</span>}</div>
      <Podio ranking={r.ranking} yo={view.participantId} />
      {me && <div className="posicion"><div><span className="tenue">Puntaje final</span><strong>{me.points}</strong></div><div><span className="tenue">Aciertos</span><strong>{me.correct}/{view.totalQuestions}</strong></div></div>}
      <p className="centro tenue">¡Gracias por participar, {view.nickname}!</p>
    </>
  );
}

function Sala({ view }: { view: View }) {
  return (
    <div className="centro">
      <div className="icono-circulo exito" aria-hidden="true">✓</div>
      <h1>¡Ya estás dentro, {view.nickname}!</h1>
      <p className="tenue">{view.title}</p>
      <div className="posicion"><div><span className="tenue">Jugadores en la sala</span><strong>{view.players}</strong></div><div><span className="tenue">Preguntas</span><strong>{view.totalQuestions}</strong></div></div>
      <p role="status" className="tenue"><span className="cargando" aria-hidden="true"><span /><span /><span /></span> Esperando a que el docente inicie la partida</p>
    </div>
  );
}

export function Estudiante() {
  const [session, setSession] = useState<Session | null>(guardada);
  const [error, setError] = useState('');
  const expirar = useCallback((e: ApiError) => { localStorage.removeItem(CLAVE); setSession(null); setError(e.message); }, []);
  const { view, connected } = useLiveView<View>(session ? `/api/v1/games/${session.gameId}/participant` : null, session ? `/api/v1/games/${session.gameId}/events` : null, session?.token, expirar);
  const reloj = useServerClock(view?.serverTime);
  useNow(250);
  const ahora = reloj();
  function unirse(s: Session) { localStorage.setItem(CLAVE, JSON.stringify(s)); setError(''); setSession(s); }
  function salir() { localStorage.removeItem(CLAVE); setSession(null); }
  let cuerpo: React.ReactNode;
  if (!session) cuerpo = <>{error && <Aviso tipo="alerta">{error}</Aviso>}<Ingreso onJoin={unirse} /></>;
  else if (!view) cuerpo = <section className="panel-juego"><Cargando texto="Conectando con la sala" /></section>;
  else {
    let contenido: React.ReactNode;
    if (view.state === 'EXPELLED') contenido = <div className="centro"><div className="icono-circulo error" aria-hidden="true">✗</div><h1>Saliste de la partida</h1><p className="tenue">El docente te retiró de la sala.</p></div>;
    else if (view.state === 'INTERRUPTED') contenido = <div className="centro"><div className="icono-circulo error" aria-hidden="true">■</div><h1>La partida fue finalizada</h1><p className="tenue">{view.interruptReason ? `Motivo: ${view.interruptReason}` : 'La partida terminó antes de lo previsto.'}</p></div>;
    else if (view.state === 'WAITING') contenido = <Sala view={view} />;
    else if (view.round) contenido = <Pregunta key={view.round.id} view={view} session={session} ahora={ahora} />;
    else if (view.state === 'FINISHED') contenido = <Final view={view} />;
    else contenido = <Resultado view={view} />;
    const terminado = ['EXPELLED', 'INTERRUPTED', 'FINISHED'].includes(view.state);
    cuerpo = <section className="panel-juego" aria-live="polite">{contenido}
      {terminado && <button type="button" className="boton boton-secundario boton-bloque" style={{ marginTop: '1rem' }} onClick={salir}>Unirme a otra partida</button>}</section>;
  }
  return (
    <div className="estudiante" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <header className="barra"><div className="barra-interior"><Marca href="/jugar" />
        <nav className="navegacion" aria-label="Accesos">
          {session && !['EXPELLED', 'INTERRUPTED', 'FINISHED'].includes(view?.state ?? '') ? <button type="button" className="enlace-nav" style={{ color: '#e6e2ff' }} onClick={salir}>Salir</button> : <a href="/cuentas/ingresar">Soy docente</a>}
        </nav></div></header>
      <main id="contenido" className="contenido contenido-estrecho">{cuerpo}</main>
      {session && !connected && <div className="conexion"><span className="chip chip-aviso" role="status">Reconectando…</span></div>}
      <footer className="pie">Universidad de las Fuerzas Armadas ESPE · Cuestionarios en Vivo</footer>
    </div>
  );
}
