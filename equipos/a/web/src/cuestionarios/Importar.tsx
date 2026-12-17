import { useState, type FormEvent } from 'react';
import { enviar, subir } from '../api';
import { Mensaje, type Aviso } from '../cuentas/Pantallas';
import { navegar } from '../rutas';
import { EditorPregunta } from './Editor';
import { erroresGenerales, filasDe, LIMITE_MB, motivoVistaPrevia, moverFila, revisarArchivo, tituloDe } from './importacion';
import type { Fila, ResultadoImportacion } from './importacion';
import { nuevaPregunta, paraGuardar, type Pregunta } from './modelo';
import { descargarPlantilla, PLANTILLA_TXT } from './plantilla';

// RF-06: vista previa editable. Cada pregunta muestra la línea de origen y sus errores; Publicar
// queda deshabilitado, con el motivo en texto, mientras haya errores o cambios sin revisar por M2.
export function VistaPrevia({ resultado, descartar }: { resultado: ResultadoImportacion; descartar: () => void }) {
  const [titulo, setTitulo] = useState(() => tituloDe(resultado));
  const [filas, setFilas] = useState<Fila[]>(() => filasDe(resultado));
  const [aviso, setAviso] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState(false);
  const generales = erroresGenerales(titulo, filas);
  const motivo = motivoVistaPrevia(titulo, filas);
  const con = filas.filter(f => f.errores.length > 0).length;
  const cambiar = (i: number, p: Pregunta) => setFilas(filas.map((f, j) => (j === i ? { ...f, p, editada: true } : f)));

  // Crea el borrador con las preguntas y, si se pide, lo publica; el editor muestra el resultado final.
  async function guardar(publicar: boolean) {
    setOcupado(true);
    const creado = await enviar<{ quiz_id: string }>('/api/v1/quizzes', { title: titulo.trim() });
    if (!creado.ok) {
      setOcupado(false);
      return setAviso({ tipo: 'error', texto: creado.errores.title ?? creado.mensaje });
    }
    const id = creado.datos!.quiz_id;
    const guardado = await enviar<{ validation: { valid: boolean } }>(`/api/v1/quizzes/${id}`,
      { title: titulo.trim(), questions: filas.map(f => paraGuardar(f.p)) }, 'PUT');
    if (publicar && guardado.datos?.validation.valid) await enviar(`/api/v1/quizzes/${id}/publish`, {});
    navegar(`/cuestionarios/${id}`);
  }

  return (
    <form className="tarjeta tarjeta-lavanda editor" aria-labelledby="titulo" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void guardar(false); }}>
      <h1 id="titulo">Vista previa de la importación</h1>
      <p role="status">
        {resultado.file_name} ({resultado.file_type}): {filas.length} {filas.length === 1 ? 'pregunta' : 'preguntas'}
        {con > 0 ? `, ${con} con errores` : ', sin errores por pregunta'}. Todavía no se ha guardado nada.
      </p>
      <Mensaje aviso={aviso} />
      <div className="campo"><label htmlFor="titulo-cuestionario">Título</label>
        <input id="titulo-cuestionario" value={titulo} maxLength={120} onChange={e => setTitulo(e.target.value)} /></div>
      {generales.map(m => <p key={m} className="error-campo">Error: {m}</p>)}
      {filas.map((f, i) => (
        <div key={i}>
          <p>{f.linea ? `Pregunta ${i + 1}: viene de la línea ${f.linea} del archivo.` : `Pregunta ${i + 1}: agregada en la vista previa.`}
            {f.editada && f.errores.length > 0 ? ' La editaste; sus errores se revisarán de nuevo al guardar.' : ''}</p>
          <EditorPregunta p={f.p} n={i + 1} errores={f.errores.length ? Object.fromEntries(f.errores.map((m, k) => [k, m])) : undefined} cambiar={p => cambiar(i, p)}
            mover={paso => setFilas(moverFila(filas, i, paso))} quitar={() => setFilas(filas.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="acciones">
        <button type="button" className="boton boton-secundario" disabled={filas.length >= 50}
          onClick={() => setFilas([...filas, { p: nuevaPregunta('SINGLE_CHOICE'), linea: null, errores: [], editada: true }])}>
          Agregar pregunta ({filas.length} de 50)
        </button>
        <button type="submit" className="boton boton-secundario" disabled={ocupado || generales.length > 0}>Guardar como borrador</button>
        <button type="button" className="boton" disabled={ocupado || motivo !== null} aria-describedby={motivo ? 'motivo-publicar' : undefined}
          onClick={() => void guardar(true)}>Publicar</button>
        <button type="button" className="boton boton-secundario" onClick={descartar}>Descartar e importar otro archivo</button>
      </div>
      {motivo && <p id="motivo-publicar">Publicar no está disponible: {motivo}</p>}
    </form>
  );
}

// RF-05: TXT, DOCX o PDF con texto de hasta 5 MB. M2 valida el tipo real y borra el archivo al terminar.
export function ImportarCuestionario() {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [subiendo, setSubiendo] = useState(false);
  if (resultado) return <VistaPrevia resultado={resultado} descartar={() => { setResultado(null); setArchivo(null); setAviso(null); }} />;

  async function importar(e: FormEvent) {
    e.preventDefault();
    const problema = archivo ? revisarArchivo(archivo.name, archivo.size) : 'Elige un archivo para importar.';
    if (problema) return setAviso({ tipo: 'error', texto: problema });
    setSubiendo(true);
    const r = await subir<ResultadoImportacion>('/api/v1/quizzes/import', archivo!);
    setSubiendo(false);
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.mensaje });
    setResultado(r.datos);
  }

  return (
    <form className="tarjeta tarjeta-lavanda" aria-labelledby="titulo" onSubmit={importar} noValidate>
      <h1 id="titulo">Importar preguntas desde un archivo</h1>
      <p id="ayuda-archivo">TXT, DOCX o PDF con texto, de hasta {LIMITE_MB} MB y de 1 a 50 preguntas. Marca la respuesta con «*»,
        con negrita (solo DOCX) o con una línea «Respuesta: B».</p>
      <Mensaje aviso={aviso} />
      <div className="campo"><label htmlFor="archivo">Archivo</label>
        <input id="archivo" type="file" accept=".txt,.docx,.pdf" aria-describedby="ayuda-archivo"
          onChange={e => { setArchivo(e.target.files?.[0] ?? null); setAviso(null); }} /></div>
      <div className="acciones">
        <button type="submit" className="boton" disabled={subiendo}>{subiendo ? 'Analizando el archivo…' : 'Ver vista previa'}</button>
        <button type="button" className="boton boton-secundario" onClick={descargarPlantilla}>Descargar plantilla TXT</button>
      </div>
      <details className="plantilla">
        <summary>Ver el formato de la plantilla</summary>
        <p>Numera cada pregunta («1.», «2.», …), escribe las opciones con «A)» a «F)» y marca la correcta con «*» o con una
          línea «Respuesta:». Sin opciones, «Respuesta: Verdadero» o «Falso» crea una pregunta de verdadero o falso y cualquier
          otro texto, una de respuesta corta. «Tiempo: 30» es opcional (de 5 a 120 segundos; 20 por defecto).</p>
        <pre tabIndex={0} aria-label="Ejemplo de plantilla">{PLANTILLA_TXT}</pre>
      </details>
    </form>
  );
}
