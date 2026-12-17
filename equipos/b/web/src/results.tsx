import React from 'react';

export type RankingEntry = { position: number; participantId: string; nickname: string; points: number; correct?: number };
export type PublicResults = { status: string; players?: number; ranking: RankingEntry[]; me: { position: number; points: number; correct: number; lastPoints: number; lastCorrect: boolean } | null };
export type QuestionStat = { order: number; prompt: string; participants: number; correct: number; accuracy: number };
export type ResultData = { status: string; ranking?: RankingEntry[]; questions?: QuestionStat[] };

const MEDALLAS = ['🥇', '🥈', '🥉'];

/** PRT-18 / PRT-30: podio de los tres primeros. El orden visual es 2-1-3; el de lectura, 1-2-3. */
export function Podio({ ranking, yo }: { ranking: RankingEntry[]; yo?: string }) {
  const top = ranking.slice(0, 3);
  if (!top.length) return <p className="vacio">No hubo participantes con puntaje.</p>;
  const orden = [top[1], top[0], top[2]];
  return (
    <section aria-labelledby="titulo-podio">
      <h2 id="titulo-podio" className="centro">Podio</h2>
      <ol className="oculto">{top.map(p => <li key={p.participantId}>{p.position}. {p.nickname}, {p.points} puntos</li>)}</ol>
      <div className="podio" aria-hidden="true">
        {orden.map((p, i) => p ? (
          <div key={p.participantId} className={`escalon p${p.position}`}>
            <div className="medalla">{MEDALLAS[p.position - 1]}</div>
            <div className="nombre">{p.nickname}{p.participantId === yo ? ' (tú)' : ''}</div>
            <div className="puntaje">{p.points} pts</div>
            <div className="bloque">{p.position}</div>
          </div>) : <div key={`vacio-${i}`} />)}
      </div>
    </section>
  );
}

export function Clasificacion({ ranking, yo, limite = 10, titulo = 'Clasificación' }: { ranking: RankingEntry[]; yo?: string; limite?: number; titulo?: string }) {
  if (!ranking.length) return <p className="vacio">Aún no hay puntajes.</p>;
  return (
    <section aria-label={titulo}>
      <h2>{titulo}</h2>
      <ol className="clasificacion">
        {ranking.slice(0, limite).map(p => (
          <li key={p.participantId} className={p.participantId === yo ? 'yo' : undefined}>
            <span className="lugar">{p.position}</span><span>{p.nickname}</span><span className="pts">{p.points} pts</span>
          </li>))}
      </ol>
    </section>
  );
}

export function nivel(porcentaje: number) { return porcentaje >= 70 ? 'bien' : porcentaje >= 40 ? 'medio' : 'bajo'; }

/** PRT-19: acierto por pregunta. El denominador son todos los participantes, incluidos quienes no respondieron. */
export function TablaReporte({ preguntas }: { preguntas: QuestionStat[] }) {
  return (
    <div className="tabla-contenedor">
      <table className="tabla-tarjetas">
        <caption className="oculto">Porcentaje de acierto por pregunta</caption>
        <thead><tr><th scope="col">N.º</th><th scope="col">Pregunta</th><th scope="col" className="num">Aciertos</th><th scope="col" style={{ minWidth: '10rem' }}>Acierto</th></tr></thead>
        <tbody>
          {preguntas.map(q => (
            <tr key={q.order}>
              <td data-titulo="N.º">{q.order}</td>
              <td data-titulo="Pregunta" style={{ overflowWrap: 'anywhere' }}>{q.prompt}</td>
              <td data-titulo="Aciertos" className="num">{q.correct}/{q.participants}</td>
              <td data-titulo="Acierto"><div className="fila" style={{ flexWrap: 'nowrap' }}>
                <div className={`barra-progreso ${nivel(q.accuracy)}`} style={{ flex: 1, minWidth: '4rem' }} aria-hidden="true"><span style={{ width: `${q.accuracy}%` }} /></div>
                <strong style={{ minWidth: '3.5rem', textAlign: 'right' }}>{q.accuracy} %</strong></div></td>
            </tr>))}
        </tbody>
      </table>
    </div>
  );
}

function celda(value: string | number): string {
  const text = String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text; // evita fórmulas en Excel (inyección CSV)
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function descargarReporte(titulo: string, results: ResultData, fechaPartida?: string) {
  const preguntas = results.questions ?? [];
  const lineas: (string | number)[][] = [
    ['Reporte de partida', titulo], ['Fecha', fechaPartida ? new Date(fechaPartida).toLocaleString('es-EC') : ''], [],
    ['Pregunta', 'Enunciado', 'Participantes', 'Aciertos', 'Porcentaje de acierto'],
    ...preguntas.map(q => [q.order, q.prompt, q.participants, q.correct, q.accuracy]), [],
    ['Posición', 'Apodo', 'Puntaje', 'Aciertos'],
    ...(results.ranking ?? []).map(r => [r.position, r.nickname, r.points, r.correct ?? '']),
  ];
  const csv = '\ufeff' + lineas.map(f => f.map(celda).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `reporte-${titulo.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase().slice(0, 40)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function promedio(preguntas: QuestionStat[]) {
  return preguntas.length ? Math.round(preguntas.reduce((s, q) => s + q.accuracy, 0) / preguntas.length) : 0;
}
export const Vacio = ({ icono, children }: { icono: string; children: React.ReactNode }) => <div className="vacio"><div className="icono-grande" aria-hidden="true">{icono}</div>{children}</div>;
