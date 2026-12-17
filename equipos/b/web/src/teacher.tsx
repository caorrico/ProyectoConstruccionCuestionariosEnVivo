import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError, useLiveView, useNow, useServerClock, usePerfil } from './api';
import { Aviso, Cabecera, Cargando, Confirmar, EstadoChip, fecha } from './layout';
import { Clasificacion, descargarReporte, Podio, promedio, TablaReporte, Vacio, type RankingEntry, type ResultData } from './results';
import { LETRAS, opcionesDe, Solucion, type Question, type Reveal } from './student';

type Player = { id: string; nickname: string; online: boolean; answered: boolean };
type Room = { gameId: string; pin: string | null; state: string; locked: boolean; title: string; totalQuestions: number; questionOrder: number; opensAt?: string; closesAt?: string;
  serverTime: string; createdAt: string; endedAt?: string | null; interruptReason?: string | null; participants: Player[]; answeredCount: number; question?: Question; reveal?: Reveal;
  results?: ResultData & { ranking?: RankingEntry[] } };
type Quiz = { quiz_id: string; title: string };

const irA = (url: string) => { location.href = url; };
function useConfig() {
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  useEffect(() => { api<{ joinUrl: string | null }>('/api/v1/games/config').then(c => setJoinUrl(c.joinUrl)).catch(() => undefined); }, []);
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  return (!local ? `${location.origin}/jugar` : joinUrl) ?? `${location.origin}/jugar`;
}

/** PRT-09 → PRT-15: elegir un cuestionario publicado y abrir la sala. */
function NuevaPartida() {
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null);
  const [elegido, setElegido] = useState(() => new URLSearchParams(location.search).get('quiz_id') ?? '');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { api<{ items: Quiz[] }>('/api/v1/quizzes?status=PUBLICADO').then(r => setQuizzes(r.items)).catch(e => { setQuizzes([]); setError((e as Error).message); }); }, []);
  async function crear(e: React.FormEvent) {
    e.preventDefault(); setOcupado(true); setError('');
    try { const r = await api<{ gameId: string }>('/api/v1/games', { method: 'POST', body: { quiz_id: elegido } }); irA(`/partidas/sala?id=${r.gameId}`); }
    catch (err) { setError((err as Error).message); setOcupado(false); }
  }
  const titulo = quizzes?.find(q => q.quiz_id === elegido)?.title;
  return (
    <div className="contenido-estrecho" style={{ margin: '0 auto' }}>
      <div className="encabezado"><div><span className="etiqueta">Nueva partida</span><h1>Prepara tu sala</h1><p>Elige un cuestionario publicado. Se generará un PIN para que tus estudiantes entren.</p></div></div>
      <form className="tarjeta" onSubmit={crear}>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {quizzes === null ? <Cargando texto="Cargando cuestionarios" /> : quizzes.length === 0 ? (
          <Vacio icono="📄"><p>No tienes cuestionarios publicados.</p><a className="boton" href="/cuestionarios">Ir a mis cuestionarios</a></Vacio>
        ) : <>
          <div className="campo"><label htmlFor="quiz">Cuestionario</label>
            <select id="quiz" required value={elegido} onChange={e => setElegido(e.target.value)}>
              <option value="">Selecciona un cuestionario</option>{quizzes.map(q => <option key={q.quiz_id} value={q.quiz_id}>{q.title}</option>)}</select></div>
          <ul className="tenue" style={{ paddingLeft: '1.2rem' }}><li>Hasta 30 jugadores por partida.</li><li>Puedes bloquear la sala y expulsar jugadores antes de empezar.</li></ul>
          <button type="submit" className="boton boton-grande boton-bloque" disabled={ocupado || !elegido}>{ocupado ? 'Creando sala…' : titulo ? `Abrir sala de «${titulo}»` : 'Abrir sala'}</button>
        </>}
      </form>
    </div>
  );
}

function Anillo({ room, ahora }: { room: Room; ahora: number }) {
  const total = Math.max(1, Date.parse(room.closesAt!) - Date.parse(room.opensAt!));
  const resta = Math.max(0, Date.parse(room.closesAt!) - ahora);
  const s = Math.ceil(resta / 1000);
  return <div className={`anillo ${s <= 5 ? 'urgente' : ''}`} style={{ ['--p' as string]: (100 * resta) / total }} role="timer" aria-label={`${s} segundos restantes`}><span>{s}</span></div>;
}

function Jugadores({ room, onExpulsar, modo }: { room: Room; onExpulsar?: (p: Player) => void; modo: 'sala' | 'pregunta' }) {
  if (!room.participants.length) return <Vacio icono="👥"><p>Aún no hay jugadores. Comparte el PIN para que entren.</p></Vacio>;
  return <div className="jugadores">{room.participants.map(p => (
    <button key={p.id} type="button" className={`jugador ${modo === 'pregunta' && p.answered ? 'respondio' : ''}`} onClick={() => onExpulsar?.(p)}
      aria-label={`${p.nickname}${p.online ? ', conectado' : ', sin conexión'}${modo === 'pregunta' ? (p.answered ? ', ya respondió' : ', sin responder') : ''}. Expulsar`}>
      <span className={`estado-conexion ${p.online ? '' : 'fuera'}`} aria-hidden="true" />{p.nickname}{modo === 'pregunta' && p.answered ? ' ✓' : ''}</button>))}</div>;
}

function Opciones({ q, reveal }: { q: Question; reveal?: Reveal }) {
  const opciones = opcionesDe(q);
  if (q.type === 'MATCHING' || q.type === 'SHORT_ANSWER') {
    return reveal ? <div className="tarjeta"><Solucion reveal={reveal} question={q} /></div> :
      <p className="centro tenue">{q.type === 'MATCHING' ? 'Los estudiantes relacionan los elementos en su dispositivo.' : 'Los estudiantes escriben su respuesta en su dispositivo.'}</p>;
  }
  return <div className={`opciones-juego ${opciones.length > 2 ? 'dos-columnas' : 'dos-columnas'}`}>{opciones.map((o, i) => {
    const d = reveal?.distribution.find(x => x.id === o.id);
    return <div key={o.id} className={`opcion op-${i + 1} ${reveal && !d?.correct ? 'atenuada' : ''} ${d?.correct ? 'correcta' : ''}`} style={{ cursor: 'default' }}>
      <span className="letra" aria-hidden="true"><span>{LETRAS[i]}</span></span><span>{o.text}{d?.correct ? <span className="oculto"> (correcta)</span> : null}</span>
      {d && <span className="conteo" aria-label={`${d.count} respuestas`}>{d.count}</span>}</div>;
  })}</div>;
}

function Sala() {
  const id = new URLSearchParams(location.search).get('id') ?? '';
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [expulsar, setExpulsar] = useState<Player | null>(null);
  const [fatal, setFatal] = useState('');
  const joinUrl = useConfig();
  const onAuth = useCallback((e: ApiError) => setFatal(e.status === 401 ? 'Tu sesión terminó. Inicia sesión de nuevo para controlar la partida.' : 'Esta partida no existe o no te pertenece.'), []);
  const valido = /^[0-9a-f-]{36}$/i.test(id);
  const { view: room, connected, setView } = useLiveView<Room>(valido ? `/api/v1/games/${id}/teacher` : null, valido ? `/api/v1/games/${id}/events` : null, undefined, onAuth);
  const reloj = useServerClock(room?.serverTime);
  useNow(250);
  const ahora = reloj();
  async function accion(path: string, body?: unknown) {
    setOcupado(true); setError('');
    try { await api(`/api/v1/games/${id}/${path}`, { method: 'POST', body }); setView(await api<Room>(`/api/v1/games/${id}/teacher`)); }
    catch (e) { setError((e as Error).message); } finally { setOcupado(false); }
  }
  if (!valido || fatal) return <Aviso tipo="error">{fatal || 'Partida no válida.'} <a href="/partidas/historial">Ver mis partidas</a></Aviso>;
  if (!room) return <Cargando texto="Abriendo la sala" />;
  const resultados = room.results?.status === 'ready' ? room.results : null;
  const ultima = room.questionOrder >= room.totalQuestions;
  const pinBonito = room.pin ? `${room.pin.slice(0, 3)} ${room.pin.slice(3)}` : '';
  const conectados = room.participants.filter(p => p.online).length;
  let cuerpo: React.ReactNode;

  if (room.state === 'WAITING') {
    cuerpo = <>
      <div className="sala-cabecera">
        <div><p>Entra desde tu celular o computador a</p><p className="url">{joinUrl}</p><p>e ingresa el PIN · <strong>{room.title}</strong> · {room.totalQuestions} preguntas</p></div>
        <div className="pin-caja"><small>PIN de la partida</small><span className="pin" aria-label={`PIN ${room.pin?.split('').join(' ')}`}>{pinBonito}</span></div>
      </div>
      <div className="tarjeta" style={{ marginTop: '1rem' }}>
        <div className="fila-entre" style={{ marginBottom: '1rem' }}>
          <h2 style={{ margin: 0 }} aria-live="polite">{room.participants.length} / 30 participantes <span className="tenue" style={{ fontSize: '.9rem', fontWeight: 600 }}>· {conectados} conectados</span></h2>
          <div className="fila">
            <button type="button" className="boton boton-suave" disabled={ocupado} onClick={() => void accion('lock', { locked: !room.locked })} aria-pressed={room.locked}>{room.locked ? '🔒 Sala bloqueada · Desbloquear' : '🔓 Bloquear sala'}</button>
            <button type="button" className="boton" disabled={ocupado || room.participants.length === 0} onClick={() => void accion('rounds')}>Iniciar partida ▶</button>
          </div>
        </div>
        <Jugadores room={room} modo="sala" onExpulsar={setExpulsar} />
        {room.participants.length > 0 && <p className="ayuda" style={{ marginTop: '.75rem' }}>Toca un nombre para expulsarlo. El punto verde indica que el dispositivo está conectado.</p>}
      </div>
    </>;
  } else if (room.state === 'QUESTION_OPEN' && room.question && room.closesAt && Date.parse(room.closesAt) > ahora - 1500) {
    cuerpo = <div className="tarjeta">
      <div className="fila-entre tenue" style={{ marginBottom: '.5rem' }}><span>Pregunta {room.questionOrder} de {room.totalQuestions}</span>
        <span>PIN {pinBonito} · <button type="button" className="boton-texto" disabled={ocupado} onClick={() => void accion('rounds/close')}>Cerrar pregunta</button></span></div>
      <h1 className="enunciado">{room.question.prompt}</h1>
      <div className="marcador"><Anillo room={room} ahora={ahora} /><div className="respuestas-contador" aria-live="polite"><strong>{room.answeredCount} / {room.participants.length}</strong><span className="tenue">respuestas</span></div></div>
      <Opciones q={room.question} />
      <details style={{ marginTop: '1rem' }}><summary className="tenue" style={{ cursor: 'pointer' }}>Ver quién respondió</summary><div style={{ marginTop: '.75rem' }}><Jugadores room={room} modo="pregunta" onExpulsar={setExpulsar} /></div></details>
    </div>;
  } else if (room.state === 'ROUND_RANKING' || room.state === 'QUESTION_OPEN') {
    const rv = room.reveal;
    cuerpo = <div className="pila">
      <div className="tarjeta">
        <div className="fila-entre tenue" style={{ marginBottom: '.5rem' }}><span>Resultado de la pregunta {room.questionOrder} de {room.totalQuestions}</span>
          {rv && <span className="chip chip-exito">{rv.correct} de {rv.participants} acertaron</span>}</div>
        {room.question && <h1 className="enunciado">{room.question.prompt}</h1>}
        {room.question && <Opciones q={room.question} reveal={rv} />}
      </div>
      <div className="tarjeta">
        {resultados?.ranking ? <Clasificacion ranking={resultados.ranking} limite={5} titulo="Top 5" /> : <Cargando texto="Calculando puntajes" />}
        <div className="fila" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
          {ultima ? <button type="button" className="boton boton-grande" disabled={ocupado || !resultados} onClick={() => void accion('finish')}>Mostrar podio y generar reporte 🏆</button>
            : <button type="button" className="boton boton-grande" disabled={ocupado || !resultados} onClick={() => void accion('rounds')}>Siguiente pregunta ▶</button>}
        </div>
      </div>
    </div>;
  } else {
    const preguntas = resultados?.questions ?? [];
    cuerpo = <div className="pila">
      {room.state === 'INTERRUPTED' && <Aviso tipo="alerta">El administrador finalizó esta partida{room.interruptReason ? `. Motivo: ${room.interruptReason}` : ''}. Los resultados registrados hasta ese momento se conservan.</Aviso>}
      {room.state === 'FINISHED' && <div className="tarjeta">{resultados?.ranking ? <Podio ranking={resultados.ranking} /> : <Cargando texto="Preparando el podio" />}</div>}
      <div className="metricas">
        <div className="metrica"><span>Participantes</span><strong>{room.participants.length}</strong></div>
        <div className="metrica"><span>Preguntas jugadas</span><strong>{preguntas.length}/{room.totalQuestions}</strong></div>
        <div className="metrica"><span>Acierto promedio</span><strong>{promedio(preguntas)} %</strong></div>
        <div className="metrica"><span>Fecha</span><strong style={{ fontSize: '1rem' }}>{fecha(room.endedAt ?? room.createdAt)}</strong></div>
      </div>
      <div className="tarjeta">
        <div className="fila-entre" style={{ marginBottom: '1rem' }}><div><h2 style={{ margin: 0 }}>Reporte por pregunta</h2><p className="ayuda" style={{ margin: 0 }}>El porcentaje considera a todos los participantes, incluidos quienes no respondieron.</p></div>
          <button type="button" className="boton boton-secundario" disabled={!resultados} onClick={() => resultados && descargarReporte(room.title, resultados, room.endedAt ?? room.createdAt)}>⬇ Descargar CSV</button></div>
        {preguntas.length ? <TablaReporte preguntas={preguntas} /> : <Vacio icono="📊"><p>No hay respuestas registradas en esta partida.</p></Vacio>}
      </div>
      {resultados?.ranking && resultados.ranking.length > 0 && <div className="tarjeta"><Clasificacion ranking={resultados.ranking} limite={30} titulo="Clasificación completa" /></div>}
      <div className="fila"><a className="boton" href="/cuestionarios">Volver a mis cuestionarios</a><a className="boton boton-secundario" href="/partidas/historial">Historial de partidas</a></div>
    </div>;
  }
  return <>
    <div className="encabezado"><div><span className="etiqueta">Partida en vivo</span><h1 style={{ marginBottom: '.25rem' }}>{room.title}</h1></div><EstadoChip estado={room.state} /></div>
    {error && <Aviso tipo="error">{error}</Aviso>}
    {cuerpo}
    {!connected && <div className="conexion"><span className="chip chip-aviso" role="status">Reconectando…</span></div>}
    {expulsar && <Confirmar titulo={`¿Expulsar a ${expulsar.nickname}?`} confirmar="Expulsar" peligro ocupado={ocupado} onCancelar={() => setExpulsar(null)}
      onConfirmar={() => { const p = expulsar; setExpulsar(null); void accion(`participants/${p.id}/expel`); }}>
      <p>El jugador saldrá de la sala y verá un aviso en su dispositivo. Esta acción queda registrada.</p></Confirmar>}
  </>;
}

type Historia = { gameId: string; state: string; title: string; createdAt: string; endedAt: string | null; players: number; rounds: number; totalQuestions: number; interruptReason: string | null };
/** PRT-20: historial de partidas con acceso al reporte. */
function Historial() {
  const [items, setItems] = useState<Historia[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<{ items: Historia[] }>('/api/v1/games/history').then(r => setItems(r.items)).catch(e => { setItems([]); setError((e as Error).message); }); }, []);
  return <>
    <div className="encabezado"><div><span className="etiqueta">Docente</span><h1>Historial y reportes</h1><p>Tus partidas recientes. Abre una partida terminada para ver y descargar su reporte.</p></div>
      <a className="boton" href="/partidas/nueva">+ Nueva partida</a></div>
    {error && <Aviso tipo="error">{error}</Aviso>}
    {items === null ? <Cargando /> : items.length === 0 ? <div className="tarjeta"><Vacio icono="🎮"><p>Todavía no has dirigido partidas.</p><a className="boton" href="/cuestionarios">Elegir un cuestionario</a></Vacio></div> : (
      <div className="tabla-contenedor"><table className="tabla-tarjetas">
        <thead><tr><th scope="col">Cuestionario</th><th scope="col">Fecha</th><th scope="col">Estado</th><th scope="col" className="num">Participantes</th><th scope="col" className="num">Preguntas</th><th scope="col"><span className="oculto">Acción</span></th></tr></thead>
        <tbody>{items.map(g => <tr key={g.gameId}>
          <td data-titulo="Cuestionario"><strong>{g.title}</strong></td><td data-titulo="Fecha">{fecha(g.createdAt)}</td>
          <td data-titulo="Estado"><EstadoChip estado={g.state} /></td><td data-titulo="Participantes" className="num">{g.players}/30</td>
          <td data-titulo="Preguntas" className="num">{g.rounds}/{g.totalQuestions}</td>
          <td><a className="boton boton-suave" href={`/partidas/sala?id=${g.gameId}`}>{['FINISHED', 'INTERRUPTED'].includes(g.state) ? 'Ver reporte' : 'Continuar'}</a></td></tr>)}</tbody>
      </table></div>)}
  </>;
}

export function Docente() {
  const perfil = usePerfil();
  const ruta = location.pathname.replace(/\/+$/, '');
  const pagina = ruta === '/partidas/historial' ? <Historial /> : ruta === '/partidas/sala' ? <Sala /> : <NuevaPartida />;
  useEffect(() => { if (perfil === null) location.href = '/cuentas/ingresar'; }, [perfil]);
  return <>
    <a className="saltar" href="#contenido">Saltar al contenido</a>
    <Cabecera perfil={perfil} actual={ruta === '/partidas/historial' ? '/partidas/historial' : ''} />
    <main id="contenido" className="contenido">{perfil === undefined ? <Cargando /> : pagina}</main>
    <footer className="pie">Universidad de las Fuerzas Armadas ESPE · Cuestionarios en Vivo</footer>
  </>;
}
