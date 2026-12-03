'use client';

import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {useResource,consoleRequest} from '../../../../packages/management-console/src/client';
import {supportApps} from '../../../../packages/contracts/src/support';

const statuses=['OPEN','WAITING_CUSTOMER','WAITING_STAFF','ESCALATED','RESOLVED','CLOSED'];
const priorities=['LOW','NORMAL','HIGH','URGENT'];
const caption=(value:string)=>value.toLowerCase().replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase());

type QueueCase={
  id:string;reference?:string;subject:string;description:string;category:string;priority:string;status:string;
  assignedToUserId?:string|null;supportApp?:string;slaDueAt?:string|null;
  messages?:Array<{id:string;body:string;kind:string;createdAt:string;author?:{displayName:string|null}}>;
};
type Agent={userId:string;displayName:string|null;email:string|null};

export default function WorkQueue(){
  const params=useSearchParams();
  const initial=params.get('app')||'';
  const [app,setApp]=useState(Object.hasOwn(supportApps,initial)?initial:'');
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('');
  const [unassigned,setUnassigned]=useState(false);
  const [selected,setSelected]=useState<QueueCase|null>(null);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState('');
  const revision=useRef(0);
  const path=new URLSearchParams({limit:'150',...(app?{appId:app}:{}),...(status?{status}:{}),
    ...(query.trim()?{q:query.trim()}:{}),...(unassigned?{unassigned:'1'}:{})});
  const queue=useResource<{cases:QueueCase[]}>('cases?'+path);
  const agents=useResource<{agents:Agent[]}>('agents');

  function reset(){
    revision.current++;
    setSelected(null);setNote('');setNotice('');setError('');
  }
  useEffect(()=>{reset();},[app,query,status,unassigned]);

  async function open(id:string){
    const version=++revision.current;
    setSelected(null);setNote('');setError('');setNotice('');
    try{
      const result=await consoleRequest<{case:QueueCase}>('cases/'+encodeURIComponent(id));
      if(version===revision.current)setSelected(result.case);
    }catch(problem){
      if(version===revision.current)setError(problem instanceof Error?problem.message:'Case unavailable.');
    }
  }

  async function change(data:Record<string,unknown>){
    if(!selected)return;
    const version=++revision.current;
    setBusy(true);setNotice('');setError('');
    try{
      const result=await consoleRequest<{case:QueueCase}>('cases/'+encodeURIComponent(selected.id),{method:'PATCH',body:JSON.stringify(data)});
      if(version===revision.current){setSelected(result.case);setNotice('Case updated.');queue.refresh();}
    }catch(problem){
      if(version===revision.current)setError(problem instanceof Error?problem.message:'Could not update the case.');
    }finally{setBusy(false);}
  }

  async function addNote(){
    if(!selected||!note.trim())return;
    const version=++revision.current;
    const id=selected.id;
    setBusy(true);setNotice('');setError('');
    try{
      await consoleRequest('cases/'+encodeURIComponent(id)+'/messages',{method:'POST',body:JSON.stringify({body:note.trim(),internal:true})});
      if(version===revision.current){await open(id);setNotice('Internal note saved.');queue.refresh();}
    }catch(problem){
      if(version===revision.current)setError(problem instanceof Error?problem.message:'Could not save the note.');
    }finally{setBusy(false);}
  }

  return <main className="ops-reset-main ops-work-desk">
    <header className="ops-desk-standard-heading">
      <div><h1>Work queue</h1><p>Assign, prioritize and resolve cases across Bazaara.</p></div>
      <button className="ops-button secondary" type="button" onClick={()=>{queue.refresh();agents.refresh();}} disabled={busy||queue.loading}>Refresh</button>
    </header>
    <div className="ops-support-counts" aria-label="Queue views">
      <button type="button" aria-pressed={!status&&!unassigned} onClick={()=>{setStatus('');setUnassigned(false);}} disabled={busy}>All cases</button>
      <button type="button" aria-pressed={unassigned} onClick={()=>{setStatus('');setUnassigned(true);}} disabled={busy}>Unassigned</button>
      <button type="button" aria-pressed={status==='ESCALATED'} onClick={()=>{setStatus('ESCALATED');setUnassigned(false);}} disabled={busy}>Escalated</button>
    </div>
    <section className="ops-panel">
      <div className="work-filters">
        <label>Search cases<input type="search" maxLength={200} value={query} onChange={event=>setQuery(event.target.value)} disabled={busy}/></label>
        <label>Application<select value={app} onChange={event=>setApp(event.target.value)} disabled={busy}>
          <option value="">All applications</option>{Object.entries(supportApps).map(([key,[,label]])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Status<select aria-label="Queue status" value={status} onChange={event=>setStatus(event.target.value)} disabled={busy}>
          <option value="">All statuses</option>{statuses.map(value=><option key={value} value={value}>{caption(value)}</option>)}
        </select></label>
      </div>
    </section>
    {queue.error&&<p role="alert">{queue.error}</p>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <div className="work-layout ops-desk-split">
      <section className="ops-panel">
        <h2>Cases {queue.data&&<small>{queue.data.cases.length} shown</small>}</h2>
        {queue.loading&&<p role="status">Loading cases…</p>}
        {queue.data?.cases.length===0&&<p>No cases match these filters.</p>}
        {queue.data?.cases.map(item=><button type="button" className={'case-row '+(selected?.id===item.id?'selected':'')} key={item.id}
          aria-pressed={selected?.id===item.id} disabled={busy} onClick={()=>void open(item.id)}>
          <span><small>{item.reference??item.category}</small><strong>{item.subject}</strong><small>{caption(item.priority)} · {caption(item.status)}</small></span><span aria-hidden>→</span>
        </button>)}
      </section>
      <section className="ops-panel">
        <h2>{selected?'Case details':'Select a case'}</h2>
        {selected&&<>
          <p>{selected.reference}</p><h3>{selected.subject}</h3><p>{selected.description}</p>
          <Link className="ops-desk-panel-link" href={'/support?caseId='+encodeURIComponent(selected.id)}>Open customer conversation →</Link>
          <div className="work-filters">
            <label>Status<select aria-label="Case status" value={selected.status} disabled={busy} onChange={event=>void change({status:event.target.value})}>
              {statuses.map(value=><option key={value} value={value}>{caption(value)}</option>)}
            </select></label>
            <label>Priority<select value={selected.priority} disabled={busy} onChange={event=>void change({priority:event.target.value})}>
              {priorities.map(value=><option key={value} value={value}>{caption(value)}</option>)}
            </select></label>
            <label>Assigned employee<select value={selected.assignedToUserId||''} disabled={busy||!agents.data} onChange={event=>void change({assignedToUserId:event.target.value||null})}>
              <option value="">Unassigned</option>{agents.data?.agents.map(agent=><option key={agent.userId} value={agent.userId}>{agent.displayName||agent.email||agent.userId}</option>)}
            </select></label>
          </div>
          {agents.error&&<p role="alert">Could not load assignment options.</p>}
          <details className="ops-support-details">
            <summary>Case activity and notes</summary>
            <div className="case-messages">{selected.messages?.map(message=><article key={message.id}>
              <small>{message.author?.displayName||caption(message.kind)} · {caption(message.kind)}</small><p>{message.body}</p>
            </article>)}</div>
            <label className="ops-desk-note">Internal employee note<textarea maxLength={4000} value={note} onChange={event=>setNote(event.target.value)}/></label>
            <button type="button" className="ops-button" disabled={busy||!note.trim()} onClick={()=>void addNote()}>Save internal note</button>
          </details>
        </>}
      </section>
    </div>
  </main>;
}
