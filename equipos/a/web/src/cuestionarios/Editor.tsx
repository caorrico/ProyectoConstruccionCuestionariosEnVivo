import { useEffect, useState, type FormEvent } from 'react';
import { consultar, enviar } from '../api';
import { Mensaje, type Aviso } from '../cuentas/Pantallas';
import { navegar } from '../rutas';
import { agregarOpcion, ESTADOS, LIMITE_OPCIONES, motivoSinPublicar, NOMBRES, nuevaPregunta, paraGuardar, quitarFila } from './modelo';
import type { Lista, Pregunta, Tipo } from './modelo';

type Validacion = { valid: boolean; errors: Record<string, string>; questions: { order: number; errors: Record<string, string> }[] };
type Detalle = { quiz_id: string; title: string; status: string; questions: Pregunta[]; validation: Validacion };

// RF-04: editor de 1 a 50 preguntas de los cinco tipos. Todo se maneja con controles nativos
// (radio, casillas, campos y botones), así que funciona con teclado y en pantallas táctiles.
// Los radios de una pregunta comparten `name`: forman un grupo que se recorre con las flechas.
function Opciones({ p, grupo, cambiar }: { p: Pregunta; grupo: string; cambiar: (p: Pregunta) => void }) {
  const [min, max] = LIMITE_OPCIONES[p.type]!;
  const emparejar = p.type === 'MATCHING';
  const filas = (emparejar ? p.data.left : p.data.options) ?? [];
  const editar = (lista: Lista, i: number, text: string) =>
    cambiar({ ...p, data: { ...p.data, [lista]: p.data[lista]!.map((o, j) => (j === i ? { ...o, text } : o)) } });
  const marcadas = p.correct_answer.option_ids ?? [];
  return (
    <fieldset className="opciones">
      <legend>{emparejar ? 'Parejas (cada fila es un par correcto)' : 'Opciones; marca la correcta'}</legend>
      {filas.map((o, i) => (
        <div key={o.id} className="fila-opcion">
          {p.type === 'SINGLE_CHOICE' && <input type="radio" name={grupo} aria-label={`Opción ${i + 1} es la correcta`} checked={p.correct_answer.option_id === o.id}
            onChange={() => cambiar({ ...p, correct_answer: { option_id: o.id } })} />}
          {p.type === 'MULTIPLE_CHOICE' && <input type="checkbox" aria-label={`Opción ${i + 1} es correcta`} checked={marcadas.includes(o.id)}
            onChange={e => cambiar({ ...p, correct_answer: { option_ids: e.target.checked ? [...marcadas, o.id] : marcadas.filter(x => x !== o.id) } })} />}
          <input aria-label={emparejar ? `Elemento ${i + 1}` : `Texto de la opción ${i + 1}`} value={o.text} maxLength={200}
            onChange={e => editar(emparejar ? 'left' : 'options', i, e.target.value)} />
          {emparejar && <input aria-label={`Pareja del elemento ${i + 1}`} value={p.data.right?.[i]?.text ?? ''} maxLength={200}
            onChange={e => editar('right', i, e.target.value)} />}
          <button type="button" className="boton boton-secundario" disabled={filas.length <= min} onClick={() => cambiar(quitarFila(p, i))}
            aria-label={`Quitar fila ${i + 1}`}>Quitar</button>
        </div>
      ))}
      <button type="button" className="boton boton-secundario" disabled={filas.length >= max} onClick={() => cambiar(agregarOpcion(p))}>
        Agregar {emparejar ? 'par' : 'opción'} ({filas.length} de {max})
      </button>
    </fieldset>
  );
}

export function EditorPregunta({ p, n, errores, cambiar, mover, quitar }: {
  p: Pregunta; n: number; errores?: Record<string, string>; cambiar: (p: Pregunta) => void; mover: (d: -1 | 1) => void; quitar: () => void;
}) {
  const id = `p${n}`;
  return (
    <fieldset className="pregunta" aria-describedby={errores ? `${id}-errores` : undefined}>
      <legend>Pregunta {n}: {NOMBRES[p.type]}{errores ? ' — con errores' : ''}</legend>
      <div className="campo"><label htmlFor={`${id}-tipo`}>Tipo</label>
        <select id={`${id}-tipo`} value={p.type} onChange={e => cambiar(nuevaPregunta(e.target.value as Tipo, p))}>
          {Object.entries(NOMBRES).map(([t, nombre]) => <option key={t} value={t}>{nombre}</option>)}
        </select></div>
      <div className="campo"><label htmlFor={`${id}-enunciado`}>Enunciado</label>
        <textarea id={`${id}-enunciado`} value={p.prompt} maxLength={500} rows={2} onChange={e => cambiar({ ...p, prompt: e.target.value })} /></div>
      <div className="campo"><label htmlFor={`${id}-tiempo`}>Tiempo en segundos (5 a 120)</label>
        <input id={`${id}-tiempo`} type="number" min={5} max={120} value={p.time_limit_seconds}
          onChange={e => cambiar({ ...p, time_limit_seconds: Number(e.target.value) })} /></div>
      {p.type in LIMITE_OPCIONES && <Opciones p={p} grupo={`${id}-correcta`} cambiar={cambiar} />}
      {p.type === 'TRUE_FALSE' && (
        <fieldset className="opciones"><legend>La afirmación es</legend>
          {[true, false].map(v => (
            <label key={String(v)}><input type="radio" name={`${id}-vf`} checked={p.correct_answer.value === v}
              onChange={() => cambiar({ ...p, correct_answer: { value: v } })} /> {v ? 'Verdadera' : 'Falsa'}</label>
          ))}
        </fieldset>
      )}
      {p.type === 'SHORT_ANSWER' && (
        <div className="campo"><label htmlFor={`${id}-aceptadas`}>Respuestas aceptadas, una por línea (no cuentan mayúsculas ni tildes)</label>
          <textarea id={`${id}-aceptadas`} rows={3} value={(p.correct_answer.accepted_answers ?? []).join('\n')}
            onChange={e => cambiar({ ...p, correct_answer: { accepted_answers: e.target.value.split('\n') } })} /></div>
      )}
      {errores && <ul id={`${id}-errores`} className="errores">{Object.values(errores).map(m => <li key={m} className="error-campo">{m}</li>)}</ul>}
      <div className="acciones">
        <button type="button" className="boton boton-secundario" onClick={() => mover(-1)} aria-label={`Subir la pregunta ${n}`}>Subir</button>
        <button type="button" className="boton boton-secundario" onClick={() => mover(1)} aria-label={`Bajar la pregunta ${n}`}>Bajar</button>
        <button type="button" className="boton boton-secundario" onClick={quitar} aria-label={`Eliminar la pregunta ${n}`}>Eliminar</button>
      </div>
    </fieldset>
  );
}

export function EditorCuestionario({ id }: { id: string }) {
  const [d, setD] = useState<Detalle | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [guardando, setGuardando] = useState(false);
  const [sinGuardar, setSinGuardar] = useState(false);
  const cargar = () => consultar<Detalle>(`/api/v1/quizzes/${id}`).then(r => (r.datos ? setD(r.datos) : setAviso({ tipo: 'error', texto: r.mensaje })));
  useEffect(() => {
    void cargar();
    // cargar depende solo de id; incluirla repetiría la carga en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!d) return <section className="tarjeta tarjeta-menta"><Mensaje aviso={aviso} />{!aviso && <p role="status">Cargando cuestionario…</p>}</section>;

  const editable = d.status === 'BORRADOR';
  const editar = (nuevo: Detalle) => { setD(nuevo); setSinGuardar(true); };
  const cambiarEn = (i: number, p: Pregunta) => editar({ ...d, questions: d.questions.map((q, j) => (j === i ? p : q)) });
  const mover = (i: number, paso: number) => {
    const j = i + paso;
    if (j < 0 || j >= d.questions.length) return;
    const qs = [...d.questions];
    [qs[i], qs[j]] = [qs[j], qs[i]];
    editar({ ...d, questions: qs });
  };
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    const r = await enviar<Detalle>(`/api/v1/quizzes/${id}`, { title: d!.title, questions: d!.questions.map(paraGuardar) }, 'PUT');
    setGuardando(false);
    if (!r.ok) return setAviso({ tipo: 'error', texto: [r.mensaje, ...Object.values(r.errores)].join('. ') });
    setD(r.datos);
    setSinGuardar(false);
    setAviso({ tipo: 'exito', texto: r.datos!.validation.valid ? 'Borrador guardado; no tiene errores.' : 'Borrador guardado; revisa las preguntas marcadas con errores.' });
  }
  // Publicar y archivar responden con el detalle actualizado; copiar abre el borrador nuevo.
  async function accion(nombre: 'publish' | 'archive' | 'copy', exito: string) {
    const r = await enviar<Detalle>(`/api/v1/quizzes/${id}/${nombre}`, {});
    if (!r.ok) {
      setAviso({ tipo: 'error', texto: r.mensaje });
      return void cargar(); // 422: vuelve a traer los errores por pregunta del servidor
    }
    if (nombre === 'copy') return navegar(`/cuestionarios/${r.datos!.quiz_id}`);
    setD(r.datos);
    setAviso({ tipo: 'exito', texto: exito });
  }
  const errores = (n: number) => d.validation.questions.find(q => q.order === n)?.errors;
  const motivo = motivoSinPublicar(d.status, d.validation.valid, sinGuardar);

  return (
    <form className="tarjeta tarjeta-menta editor" onSubmit={guardar} noValidate aria-labelledby="titulo">
      <h1 id="titulo">Editar cuestionario</h1>
      <p>Estado: <strong>{ESTADOS[d.status] ?? d.status}</strong>{editable ? '' : ' (solo se editan borradores)'}</p>
      <Mensaje aviso={aviso} />
      <div className="acciones">
        {editable && <button type="button" className="boton" disabled={motivo !== null} aria-describedby={motivo ? 'motivo-publicar' : undefined}
          onClick={() => void accion('publish', 'Cuestionario publicado; ya puedes usarlo en una partida.')}>Publicar</button>}
        {d.status === 'PUBLICADO' && <button type="button" className="boton boton-secundario"
          onClick={() => void accion('archive', 'Cuestionario archivado; las partidas anteriores lo conservan.')}>Archivar</button>}
        <button type="button" className="boton boton-secundario" onClick={() => void accion('copy', '')}>Copiar a un borrador nuevo</button>
      </div>
      {editable && motivo && <p id="motivo-publicar">Publicar no está disponible: {motivo}</p>}
      <fieldset disabled={!editable} className="sin-borde">
        <div className="campo"><label htmlFor="titulo-cuestionario">Título</label>
          <input id="titulo-cuestionario" value={d.title} maxLength={120} onChange={e => editar({ ...d, title: e.target.value })} /></div>
        {Object.values(d.validation.errors).map(m => <p key={m} className="error-campo">{m}</p>)}
        {d.questions.map((p, i) => (
          <EditorPregunta key={i} p={p} n={i + 1} errores={errores(i + 1)} cambiar={q => cambiarEn(i, q)} mover={paso => mover(i, paso)}
            quitar={() => editar({ ...d, questions: d.questions.filter((_, j) => j !== i) })} />
        ))}
        <div className="acciones">
          <button type="button" className="boton boton-secundario" disabled={d.questions.length >= 50}
            onClick={() => editar({ ...d, questions: [...d.questions, nuevaPregunta('SINGLE_CHOICE')] })}>
            Agregar pregunta ({d.questions.length} de 50)
          </button>
          <button type="submit" className="boton" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar borrador'}</button>
        </div>
      </fieldset>
    </form>
  );
}
