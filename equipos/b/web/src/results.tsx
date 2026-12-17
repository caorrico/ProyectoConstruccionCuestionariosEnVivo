export type ResultData={status:string;ranking?:{position:number;participantId:string;nickname:string;points:number}[];questions?:{order:number;prompt:string;participants:number;correct:number;accuracy:number}[]};
export function Ranking({results,final=false}:{results?:ResultData;final?:boolean}) {
 if(!results || results.status!=='ready') return <p role="status">Calculando resultados…</p>;
 const players=final ? (results.ranking ?? []).slice(0,3) : results.ranking ?? [];
 return <section aria-label={final?'Podio':'Clasificación'}><h2>{final?'Podio final':'Clasificación'}</h2>{players.length ? <ol className="ranking">{players.map(p=><li key={p.participantId}><span><strong>{p.position}.</strong> {p.nickname}</span><strong>{p.points} puntos</strong></li>)}</ol> : <p>No hubo participantes en esta ronda.</p>}</section>;
}
function safeCsv(value:string|number):string {
 const text=String(value);
 const safe=/^[\s]*[=+\-@\t\r]/.test(text) ? "'"+text : text;
 return '"'+safe.replaceAll('"','""')+'"';
}
export function downloadReport(results:ResultData) {
 const lines=[['Pregunta','Enunciado','Participantes','Aciertos','Porcentaje de acierto'],...(results.questions ?? []).map(q=>[q.order,q.prompt,q.participants,q.correct,q.accuracy])];
 const csv='\ufeff'+lines.map(row=>row.map(safeCsv).join(';')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download='reporte-partida.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
