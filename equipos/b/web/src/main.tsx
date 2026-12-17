import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Item={id:string;text:string};
type Question={id:string;order:number;prompt:string;type:string;data:{options?:Item[];left?:Item[];right?:Item[]}};
type View={nickname:string;state:string;round?:{id:string;closesAt:string;answered:boolean;question:Question}};
type Session={gameId:string;token:string};
const saved=():Session|null=>{try {const s=JSON.parse(sessionStorage.getItem('juego-sesion') ?? 'null'); return s && typeof s.gameId==='string' && typeof s.token==='string' ? s : null;} catch {return null;}};
class ApiError extends Error { readonly status:number; constructor(status:number,message:string){ super(message); this.status=status; } }
async function request(path:string, options:RequestInit={}) {
 const res=await fetch('/api/v1/games'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});
 if(!res.ok) throw new ApiError(res.status,res.status===401 ? 'La sesión terminó. Vuelve a ingresar.' : 'No pudimos completar la solicitud. Revisa los datos e inténtalo de nuevo.');
 return res.json();
}
function App(){
 const [session,setSession]=useState<Session|null>(saved),[pin,setPin]=useState(''),[nickname,setNickname]=useState(''),[view,setView]=useState<View|null>(null);
 const [error,setError]=useState(''),[connecting,setConnecting]=useState(false),[busy,setBusy]=useState(false),[answer,setAnswer]=useState(''),[selected,setSelected]=useState<string[]>([]),[pairs,setPairs]=useState<Record<string,string>>({}),[sent,setSent]=useState(''),[now,setNow]=useState(Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(id);},[]);
 useEffect(()=>{if(!session)return; let active=true; let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{try {const result=await request(`/${session.gameId}/participant`,{headers:{Authorization:`Bearer ${session.token}`}}) as View; if(active){setView(result);setConnecting(false);}} catch(e) {if(active){if(e instanceof ApiError && e.status===401){sessionStorage.removeItem('juego-sesion');setSession(null);setView(null);setError(e.message);} else setConnecting(true);}} finally {if(active)timer=setTimeout(poll,2000);}};
  void poll(); return()=>{active=false;clearTimeout(timer);};
 },[session]);
 const round=view?.round;
 useEffect(()=>{setAnswer('');setSelected([]);setPairs({});setError('');},[round?.id]);
 async function join(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try {const data=await request('/join',{method:'POST',body:JSON.stringify({pin,nickname:nickname.trim()})}); const s={gameId:data.gameId,token:data.token};sessionStorage.setItem('juego-sesion',JSON.stringify(s));setSession(s);} catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function submit(e:React.FormEvent){e.preventDefault();if(!session||!round)return; const type=round.question.type; let payload:unknown;
  if(type==='SINGLE_CHOICE')payload={option_id:answer}; else if(type==='TRUE_FALSE')payload={value:answer==='true'}; else if(type==='MULTIPLE_CHOICE')payload={option_ids:selected}; else if(type==='MATCHING')payload={pairs:(round.question.data.left ?? []).map(x=>({left_id:x.id,right_id:pairs[x.id]}))}; else payload={text:answer};
  setBusy(true);setError('');try{await request(`/${session.gameId}/rounds/${round.id}/answers`,{method:'POST',headers:{Authorization:`Bearer ${session.token}`},body:JSON.stringify(payload)});setSent(round.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function leave(){sessionStorage.removeItem('juego-sesion');setSession(null);setView(null);setSent('');}
 const q=round?.question; const seconds=round?Math.max(0,Math.ceil((Date.parse(round.closesAt)-now)/1000)):0;
 const invalid=!q || (q.type==='MULTIPLE_CHOICE'? selected.length===0 : q.type==='MATCHING'? (q.data.left ?? []).some(x=>!pairs[x.id]) || new Set(Object.values(pairs)).size!==Object.values(pairs).length : !answer.trim());
 return <><header><a href="/jugar" className="brand">✦ Cuestionarios en Vivo</a><a href={import.meta.env.VITE_CUENTAS_URL || "/cuentas/ingresar"}>Soy docente</a></header><main>
 {!session ? <section className="card entry"><span className="badge">PARA ESTUDIANTES</span><div className="icon" aria-hidden="true">✦</div><h1>¡Aprender juntos es más divertido!</h1><p>Ingresa a la sala con el PIN que comparte tu docente. No necesitas una cuenta.</p><form onSubmit={join}><label htmlFor="pin">PIN de la partida</label><input id="pin" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} placeholder="000000" required/><label htmlFor="nickname">Tu apodo</label><input id="nickname" value={nickname} onChange={e=>setNickname(e.target.value)} minLength={3} maxLength={15} placeholder="Elige un apodo" required/><p className="hint">De 3 a 15 caracteres. No necesitas usar tu nombre real.</p><button disabled={busy}>{busy?'Conectando…':'Unirme a la partida'}</button></form></section> : <section className="card game">
 <div className="gamebar"><span className="badge">{view?.state==='QUESTION_OPEN'?'PREGUNTA EN CURSO':'TU PARTIDA'}</span><button className="textbutton" onClick={leave}>Salir</button></div>
 {connecting && <p role="status" className="notice">Reconectando… Conservamos tu sesión en esta pestaña.</p>}
 {!view ? <div className="center"><h1>Conectando con la sala…</h1></div> : view.state==='WAITING' ? <div className="center"><div className="icon" aria-hidden="true">✦</div><h1>¡Ya estás dentro, {view.nickname}!</h1><p>Espera a que tu docente inicie la partida.</p><div className="waiting">Sala de espera <span aria-hidden="true">● ● ●</span></div></div> : q && round ? <><div className="gamebar"><span>Pregunta {q.order}</span><strong className="timer" aria-label={`Tiempo restante aproximado: ${seconds} segundos`}>{seconds} s</strong></div><h1>{q.prompt}</h1>{(sent===round.id || round.answered) ? <div className="waiting" role="status">¡Respuesta registrada! Espera a la siguiente ronda.</div> : <form onSubmit={submit}><p>Elige tu respuesta antes de que termine el tiempo.</p>
 {(q.type==='SINGLE_CHOICE'||q.type==='TRUE_FALSE') && <fieldset><legend>Selecciona una opción</legend>{(q.type==='TRUE_FALSE'?[{id:'true',text:'Verdadero'},{id:'false',text:'Falso'}]:q.data.options ?? []).map(o=><label className="choice" key={o.id}><input type="radio" name="answer" value={o.id} checked={answer===o.id} onChange={()=>setAnswer(o.id)}/><span>{o.text}</span></label>)}</fieldset>}
 {q.type==='MULTIPLE_CHOICE' && <fieldset><legend>Selecciona todas las opciones que correspondan</legend>{(q.data.options ?? []).map(o=><label className="choice" key={o.id}><input type="checkbox" checked={selected.includes(o.id)} onChange={e=>setSelected(e.target.checked?[...selected,o.id]:selected.filter(x=>x!==o.id))}/><span>{o.text}</span></label>)}</fieldset>}
 {q.type==='MATCHING' && <fieldset><legend>Relaciona cada elemento</legend>{(q.data.left ?? []).map(o=><label key={o.id} className="match">{o.text}<select value={pairs[o.id] ?? ''} onChange={e=>setPairs({...pairs,[o.id]:e.target.value})}><option value="">Selecciona una opción</option>{(q.data.right ?? []).map(r=><option key={r.id} value={r.id}>{r.text}</option>)}</select></label>)}</fieldset>}
 {q.type==='SHORT_ANSWER' && <><label htmlFor="short">Tu respuesta</label><input id="short" value={answer} onChange={e=>setAnswer(e.target.value)} maxLength={1000}/></>}
 <button disabled={busy||invalid}>{busy?'Enviando…':'Enviar respuesta'}</button></form>}</> : <div className="center"><div className="icon" aria-hidden="true">✦</div><h1>{view.state==='INTERRUPTED'?'La partida fue interrumpida':view.state==='FINISHED'?'La partida ha terminado':'La ronda terminó'}</h1><p>Espera las indicaciones de tu docente.</p></div>}
 </section>}
 {error && <p className="error" role="alert">{error}</p>}
 </main><footer>Una experiencia para aprender juntos.</footer></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
