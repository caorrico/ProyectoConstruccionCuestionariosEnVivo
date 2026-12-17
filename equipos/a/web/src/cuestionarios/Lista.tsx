import { useEffect, useState, type FormEvent } from 'react';
import { consultar, enviar } from '../api';
import { enlacePartida, navegar } from '../rutas';
import { Mensaje, type Aviso } from '../cuentas/Pantallas';
import { ESTADOS } from './modelo';

type Resumen = { quiz_id: string; title: string; status: string; updated_at: string };
type Partida = { gameId: string; title: string; state: string; createdAt: string; players: number; rounds: number; totalQuestions: number };

const ir = (destino: string) => (e: { preventDefault(): void }) => { e.preventDefault(); navegar(destino); };
const fecha = (v: string) => new Date(v).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' });

// PRT-09 · RF-04: el docente ve solo sus cuestionarios (M2 filtra por propietario), crea borradores e importa.
export function ListaCuestionarios() {
  const [items, setItems] = useState<Resumen[] | null>(null);
  const [partidas, setPartidas] = useState<Partida[] | null>(null);
  const [titulo, setTitulo] = useState('');
  const [aviso, setAviso] = useState<Aviso>(null);
  useEffect(() => {
    void consultar<{ items: Resumen[] }>('/api/v1/quizzes').then(r =>
      r.datos ? setItems(r.datos.items) : setAviso({ tipo: 'error', texto: r.mensaje }));
    void consultar<{ items: Partida[] }>('/api/v1/games/history').then(r => setPartidas(r.datos?.items.slice(0, 5) ?? []));
  }, []);

  async function crear(e: FormEvent) {
    e.preventDefault();
    const r = await enviar<Resumen>('/api/v1/quizzes', { title: titulo });
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.errores.title ?? r.mensaje });
    navegar(`/cuestionarios/${r.datos!.quiz_id}`);
  }

  return (
    <section aria-labelledby="titulo">
      <div className="encabezado">
        <div><span className="etiqueta">Docente</span><h1 id="titulo">Mis cuestionarios</h1><p>Crea un cuestionario a mano o impórtalo desde tu archivo de preguntas.</p></div>
        <a className="boton" href="/cuestionarios/importar" onClick={ir('/cuestionarios/importar')}>+ Importar archivo TXT, DOCX o PDF</a>
      </div>
      <Mensaje aviso={aviso} />
      <form className="tarjeta acciones" onSubmit={crear} noValidate style={{ marginTop: 0 }}>
        <div className="campo"><label htmlFor="nuevo-titulo">Título del nuevo cuestionario</label>
          <input id="nuevo-titulo" value={titulo} maxLength={120} placeholder="Ej.: Repaso del parcial 1" onChange={e => setTitulo(e.target.value)} /></div>
        <button type="submit" className="boton boton-secundario">Crear manualmente</button>
      </form>
      {items === null && !aviso && <p role="status">Cargando cuestionarios…</p>}
      {items?.length === 0 && <div className="tarjeta vacio" style={{ marginTop: '1rem' }}><div className="icono-grande" aria-hidden="true">📄</div><p>Todavía no tienes cuestionarios. Importa tu archivo de preguntas o crea uno manualmente.</p></div>}
      {items && items.length > 0 && <Catalogo items={items.filter(c => c.status === 'PUBLICADO')} />}
      {items && items.length > 0 && <>
        <h2 style={{ marginTop: '1.5rem' }}>Todos mis cuestionarios</h2>
        <ul className="rejilla" style={{ listStyle: 'none', padding: 0 }}>
          {items.map(c => (
            <li key={c.quiz_id} className="tarjeta-cuestionario">
              <h3><a href={`/cuestionarios/${c.quiz_id}`} onClick={ir(`/cuestionarios/${c.quiz_id}`)}>{c.title}</a></h3>
              <p className="ayuda" style={{ margin: 0 }}>Actualizado {fecha(c.updated_at)}</p>
              <span><span className={`chip estado-${c.status}`}>Estado: {ESTADOS[c.status] ?? c.status}</span></span>
              <div className="acciones">
                {c.status === 'PUBLICADO' && <a className="boton" href={enlacePartida(c.quiz_id)} aria-label={`Iniciar partida con «${c.title}»`}>Iniciar partida</a>}
                <a className="boton boton-suave" href={`/cuestionarios/${c.quiz_id}`} onClick={ir(`/cuestionarios/${c.quiz_id}`)} aria-label={`${c.status === 'BORRADOR' ? 'Editar' : 'Abrir'} «${c.title}»`}>{c.status === 'BORRADOR' ? 'Editar' : 'Abrir'}</a>
              </div>
            </li>
          ))}
        </ul>
      </>}
      {partidas && partidas.length > 0 && (
        <div className="tarjeta" style={{ marginTop: '1.5rem' }}>
          <div className="fila-entre" style={{ marginBottom: '.75rem' }}><h2 style={{ margin: 0 }}>Últimas partidas</h2><a href="/partidas/historial">Ver historial</a></div>
          <div className="tabla-contenedor"><table className="tabla-tarjetas">
            <thead><tr><th scope="col">Cuestionario</th><th scope="col">Fecha</th><th scope="col" className="num">Participantes</th><th scope="col"><span className="oculto">Acción</span></th></tr></thead>
            <tbody>{partidas.map(p => <tr key={p.gameId}><td data-titulo="Cuestionario">{p.title}</td><td data-titulo="Fecha">{fecha(p.createdAt)}</td>
              <td data-titulo="Participantes" className="num">{p.players}/30</td><td><a href={`/partidas/sala?id=${p.gameId}`}>{['FINISHED', 'INTERRUPTED'].includes(p.state) ? 'Ver reporte' : 'Continuar'}</a></td></tr>)}</tbody>
          </table></div>
        </div>
      )}
    </section>
  );
}

// Contrato v1: solo los publicados propios pueden iniciar una partida; el enlace lleva a /partidas/nueva de B.
// Es un enlace normal (sin navegar()): la página de partidas no pertenece a esta aplicación.
export function Catalogo({ items }: { items: Pick<Resumen, 'quiz_id' | 'title'>[] }) {
  return (
    <section className="tarjeta tarjeta-celeste" aria-labelledby="titulo-catalogo">
      <h2 id="titulo-catalogo">Listos para una partida</h2>
      {items.length === 0
        ? <p className="tenue">Publica un cuestionario para poder usarlo en una partida.</p>
        : <ul className="rejilla" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {items.map(c => (
            <li key={c.quiz_id} className="tarjeta-cuestionario">
              <h3>{c.title}</h3>
              <span><span className="chip estado-PUBLICADO">Estado: Publicado</span></span>
              <div className="acciones"><a className="boton" href={enlacePartida(c.quiz_id)} aria-label={`Crear partida con «${c.title}»`}>▶ Crear partida</a></div>
            </li>
          ))}
        </ul>}
    </section>
  );
}
