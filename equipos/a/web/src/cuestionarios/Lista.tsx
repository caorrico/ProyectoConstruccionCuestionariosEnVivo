import { useEffect, useState, type FormEvent } from 'react';
import { consultar, enviar } from '../api';
import { enlacePartida, navegar } from '../rutas';
import { Mensaje, type Aviso } from '../cuentas/Pantallas';
import { ESTADOS } from './modelo';

type Resumen = { quiz_id: string; title: string; status: string; updated_at: string };

// RF-04: el docente ve solo sus cuestionarios (M2 filtra por propietario) y crea borradores nuevos.
export function ListaCuestionarios() {
  const [items, setItems] = useState<Resumen[] | null>(null);
  const [titulo, setTitulo] = useState('');
  const [aviso, setAviso] = useState<Aviso>(null);
  useEffect(() => {
    void consultar<{ items: Resumen[] }>('/api/v1/quizzes').then(r =>
      r.datos ? setItems(r.datos.items) : setAviso({ tipo: 'error', texto: r.mensaje }));
  }, []);

  async function crear(e: FormEvent) {
    e.preventDefault();
    const r = await enviar<Resumen>('/api/v1/quizzes', { title: titulo });
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.errores.title ?? r.mensaje });
    navegar(`/cuestionarios/${r.datos!.quiz_id}`);
  }

  return (
    <section className="tarjeta tarjeta-menta" aria-labelledby="titulo">
      <h1 id="titulo">Mis cuestionarios</h1>
      <Mensaje aviso={aviso} />
      <form className="acciones" onSubmit={crear} noValidate>
        <div className="campo"><label htmlFor="nuevo-titulo">Título del nuevo cuestionario</label>
          <input id="nuevo-titulo" value={titulo} maxLength={120} onChange={e => setTitulo(e.target.value)} /></div>
        <button type="submit" className="boton">Crear borrador</button>
      </form>
      <p><a href="/cuestionarios/importar" onClick={e => { e.preventDefault(); navegar('/cuestionarios/importar'); }}>
        Importar preguntas desde un archivo TXT, DOCX o PDF</a></p>
      {items === null && !aviso && <p role="status">Cargando cuestionarios…</p>}
      {items?.length === 0 && <p>Todavía no tienes cuestionarios.</p>}
      {items && <Catalogo items={items.filter(c => c.status === 'PUBLICADO')} />}
      <h2>Todos mis cuestionarios</h2>
      <ul className="lista-cuentas">
        {items?.map(c => (
          <li key={c.quiz_id} className="cuenta">
            <p><a href={`/cuestionarios/${c.quiz_id}`} onClick={e => { e.preventDefault(); navegar(`/cuestionarios/${c.quiz_id}`); }}>{c.title}</a></p>
            <p>Estado: <strong>{ESTADOS[c.status] ?? c.status}</strong> · actualizado {new Date(c.updated_at).toLocaleString('es-EC')}</p>
          </li>
        ))}
      </ul>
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
        ? <p>Publica un cuestionario para poder usarlo en una partida.</p>
        : <ul className="lista-cuentas">
          {items.map(c => (
            <li key={c.quiz_id} className="cuenta">
              <p><strong>{c.title}</strong> · Estado: Publicado</p>
              <a className="boton" href={enlacePartida(c.quiz_id)} aria-label={`Crear partida con «${c.title}»`}>Crear partida</a>
            </li>
          ))}
        </ul>}
    </section>
  );
}
