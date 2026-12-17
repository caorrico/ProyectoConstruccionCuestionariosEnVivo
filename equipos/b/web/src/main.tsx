import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { Teacher } from './teacher';
import { Ranking, ResultData } from './results';

type Item = { id: string; text: string };
type Question = { id:string; order:number; prompt:string; type:string; data:{options?:Item[];left?:Item[];right?:Item[]} };
type Round = { id:string; closesAt:string; answered:boolean; question:Question };
type View = { nickname:string; state:string; round?:Round; results?:ResultData };
type Session = { gameId:string; token:string };
type Selection = { answer:string; selected:string[]; pairs:Record<string,string> };
const emptySelection = ():Selection => ({answer:'',selected:[],pairs:{}});

function saved():Session|null {
 try {
  const s=JSON.parse(sessionStorage.getItem('juego-sesion') ?? 'null');
  return s && typeof s.gameId==='string' && typeof s.token==='string' ? s : null;
 } catch { return null; }
}
class ApiError extends Error {
 readonly status:number;
 constructor(status:number,message:string){ super(message); this.status=status; }
}
async function request(path:string,options:RequestInit={}) {
 const res=await fetch('/api/v1/games'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});
 if(!res.ok) throw new ApiError(res.status,res.status===401 ? 'La sesión terminó. Vuelve a ingresar.' : 'No pudimos completar la solicitud. Revisa los datos e inténtalo de nuevo.');
 return res.json();
}
function payload(q:Question,s:Selection) {
 switch(q.type) {
  case 'SINGLE_CHOICE': return {option_id:s.answer};
  case 'TRUE_FALSE': return {value:s.answer==='true'};
  case 'MULTIPLE_CHOICE': return {option_ids:s.selected};
  case 'MATCHING': return {pairs:(q.data.left ?? []).map(x=>({left_id:x.id,right_id:s.pairs[x.id]}))};
  default: return {text:s.answer};
 }
}
function isIncomplete(q:Question,s:Selection) {
 if(q.type==='MULTIPLE_CHOICE') return s.selected.length===0;
 if(q.type==='MATCHING') return (q.data.left ?? []).some(x=>!s.pairs[x.id]) || new Set(Object.values(s.pairs)).size!==Object.values(s.pairs).length;
 return !s.answer.trim();
}
function useParticipant(session:Session|null,onExpired:(message:string)=>void) {
 const [view,setView]=useState<View|null>(null),[connecting,setConnecting]=useState(false);
 useEffect(()=>{
  if(!session) { setView(null); return; }
  let active=true; let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{
   try {
    const result=await request(`/${session.gameId}/participant`,{headers:{Authorization:`Bearer ${session.token}`}}) as View;
    if(active){ setView(result); setConnecting(false); }
   } catch(e) {
    if(active && e instanceof ApiError && e.status===401) onExpired(e.message);
    else if(active) setConnecting(true);
   } finally { if(active) timer=setTimeout(poll,2000); }
  };
  void poll();
  return()=>{active=false;clearTimeout(timer);};
 },[session,onExpired]);
 return {view,connecting};
}
function Entry({onJoin,busy}:{onJoin:(pin:string,nick:string)=>void;busy:boolean}) {
 const [pin,setPin]=useState(''),[nickname,setNickname]=useState('');
 return <section className="card entry"><span className="badge">PARA ESTUDIANTES</span><div className="icon" aria-hidden="true">✦</div><h1>¡Aprender juntos es más divertido!</h1><p>Ingresa a la sala con el PIN que comparte tu docente. No necesitas una cuenta.</p><form onSubmit={e=>{e.preventDefault();onJoin(pin,nickname.trim());}}><label htmlFor="pin">PIN de la partida</label><input id="pin" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} placeholder="000000" required/><label htmlFor="nickname">Tu apodo</label><input id="nickname" value={nickname} onChange={e=>setNickname(e.target.value)} minLength={3} maxLength={15} placeholder="Elige un apodo" required/><p className="hint">De 3 a 15 caracteres. No necesitas usar tu nombre real.</p><button type="submit" disabled={busy}>{busy?'Conectando…':'Unirme a la partida'}</button></form></section>;
}
function AnswerFields({q,value,onChange}:{q:Question;value:Selection;onChange:(v:Selection)=>void}) {
 if(q.type==='SINGLE_CHOICE'||q.type==='TRUE_FALSE') {
  const options=q.type==='TRUE_FALSE'?[{id:'true',text:'Verdadero'},{id:'false',text:'Falso'}]:q.data.options ?? [];
  return <fieldset><legend>Selecciona una opción</legend>{options.map(o=><label className="choice" key={o.id}><input type="radio" name="answer" value={o.id} checked={value.answer===o.id} onChange={()=>onChange({...value,answer:o.id})}/><span>{o.text}</span></label>)}</fieldset>;
 }
 if(q.type==='MULTIPLE_CHOICE') return <fieldset><legend>Selecciona todas las opciones que correspondan</legend>{(q.data.options ?? []).map(o=><label className="choice" key={o.id}><input type="checkbox" checked={value.selected.includes(o.id)} onChange={e=>onChange({...value,selected:e.target.checked?[...value.selected,o.id]:value.selected.filter(x=>x!==o.id)})}/><span>{o.text}</span></label>)}</fieldset>;
 if(q.type==='MATCHING') return <fieldset><legend>Relaciona cada elemento</legend>{(q.data.left ?? []).map(o=><label key={o.id} className="match">{o.text}<select value={value.pairs[o.id] ?? ''} onChange={e=>onChange({...value,pairs:{...value.pairs,[o.id]:e.target.value}})}><option value="">Selecciona una opción</option>{(q.data.right ?? []).map(r=><option key={r.id} value={r.id}>{r.text}</option>)}</select></label>)}</fieldset>;
 return <><label htmlFor="short">Tu respuesta</label><input id="short" value={value.answer} onChange={e=>onChange({...value,answer:e.target.value})} maxLength={1000}/></>;
}
function QuestionPanel({round,session,onError}:{round:Round;session:Session;onError:(message:string)=>void}) {
 const [value,setValue]=useState<Selection>(emptySelection),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[now,setNow]=useState(Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(id);},[]);
 const q=round.question,seconds=Math.max(0,Math.ceil((Date.parse(round.closesAt)-now)/1000));
 async function submit(e:React.FormEvent){
  e.preventDefault();setBusy(true);onError('');
  try {await request(`/${session.gameId}/rounds/${round.id}/answers`,{method:'POST',headers:{Authorization:`Bearer ${session.token}`},body:JSON.stringify(payload(q,value))});setSent(true);}
  catch(e){onError((e as Error).message);} finally {setBusy(false);}
 }
 return <><div className="gamebar"><span>Pregunta {q.order}</span><strong className="timer" aria-label={`Tiempo restante aproximado: ${seconds} segundos`}>{seconds} s</strong></div><h1>{q.prompt}</h1>{(sent||round.answered) ? <output className="waiting">¡Respuesta registrada! Espera a la siguiente ronda.</output> : <form onSubmit={submit}><p>Elige tu respuesta antes de que termine el tiempo.</p><AnswerFields q={q} value={value} onChange={setValue}/><button type="submit" disabled={busy||isIncomplete(q,value)}>{busy?'Enviando…':'Enviar respuesta'}</button></form>}</>;
}
function RoomContent({view,session,onError}:{view:View|null;session:Session;onError:(message:string)=>void}) {
 if(!view) return <div className="center"><h1>Conectando con la sala…</h1></div>;
 if(view.state==='WAITING') return <div className="center"><div className="icon" aria-hidden="true">✦</div><h1>¡Ya estás dentro, {view.nickname}!</h1><p>Espera a que tu docente inicie la partida.</p><div className="waiting">Sala de espera <span aria-hidden="true">● ● ●</span></div></div>;
 if(view.round) return <QuestionPanel key={view.round.id} round={view.round} session={session} onError={onError}/>;
 if(view.state==='ROUND_RANKING'||view.state==='FINISHED') return <><div className="center"><div className="icon" aria-hidden="true">★</div><h1>{view.state==='FINISHED'?'¡Partida terminada!':'¡Ronda completada!'}</h1></div><Ranking results={view.results} final={view.state==='FINISHED'}/><p>Espera las indicaciones de tu docente.</p></>;
 let title='La ronda terminó';
 if(view.state==='INTERRUPTED') title='La partida fue interrumpida';
 return <div className="center"><div className="icon" aria-hidden="true">✦</div><h1>{title}</h1><p>Espera las indicaciones de tu docente.</p></div>;
}
function App(){
 const [session,setSession]=useState<Session|null>(saved),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const expire=React.useCallback((message:string)=>{sessionStorage.removeItem('juego-sesion');setSession(null);setError(message);},[]);
 const {view,connecting}=useParticipant(session,expire);
 async function join(pin:string,nickname:string){
  setBusy(true);setError('');
  try {const data=await request('/join',{method:'POST',body:JSON.stringify({pin,nickname})});const s={gameId:data.gameId,token:data.token};sessionStorage.setItem('juego-sesion',JSON.stringify(s));setSession(s);}
  catch(e){setError((e as Error).message);} finally {setBusy(false);}
 }
 function leave(){sessionStorage.removeItem('juego-sesion');setSession(null);}
 return <><header><a href="/jugar" className="brand">✦ Cuestionarios en Vivo</a><a href={import.meta.env.VITE_CUENTAS_URL || '/cuentas/ingresar'}>Soy docente</a></header><main>
 {session ? <section className="card game"><div className="gamebar"><span className="badge">{view?.state==='QUESTION_OPEN'?'PREGUNTA EN CURSO':'TU PARTIDA'}</span><button type="button" className="textbutton" onClick={leave}>Salir</button></div>{connecting && <output className="notice">Reconectando… Conservamos tu sesión en esta pestaña.</output>}<RoomContent view={view} session={session} onError={setError}/></section> : <Entry onJoin={join} busy={busy}/>}
 {error && <p className="error" role="alert">{error}</p>}</main><footer>Una experiencia para aprender juntos.</footer></>;
}
createRoot(document.getElementById('root')!).render(location.pathname.startsWith('/partidas') ? <Teacher/> : <App/>);
