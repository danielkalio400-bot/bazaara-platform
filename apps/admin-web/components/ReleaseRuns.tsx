"use client";

import {useState} from "react";
import {consoleRequest,useResource} from "../../../packages/management-console/src/client";

type Run={id:string; revision:number; action:string; status:string; providerRunId:string|null};
const actions:Record<string,string>={verify:"Run verification",deploy:"Deploy approved release",rollback:"Roll back release"};
export function ReleaseRuns({record}:{record:{id:string;kind:string;status:string;version:number}}) {
  const path="workspace/records/"+record.id+"/release-runs";
  const state=useResource<{configured:boolean;runs:Run[]}>(path);
  const [note,setNote]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const runs=state.data?.runs ?? [];
  const relevant=runs.filter(run=>run.revision===record.version);
  const approved=["APPROVED","RECORDED"].includes(record.status);
  const choices=record.kind==="development"?["verify"]:["deploy",...(relevant.some(run=>run.action==="deploy"&&run.status==="SUCCEEDED")?["rollback"]:[])];
  async function submit(action:string) {
    setBusy(true);setMessage("");
    try {
      await consoleRequest(path,{method:"POST",body:JSON.stringify({action,note,version:record.version})});
      setNote("");state.refresh();
    }catch(cause){setMessage(cause instanceof Error?cause.message:"Release runner request failed.");state.refresh();}
    finally{setBusy(false);}
  }
  async function refresh(runId:string) {
    setBusy(true);setMessage("");
    try {await consoleRequest(path+"/"+runId+"/refresh",{method:"POST",body:"{}"});state.refresh();}
    catch(cause){setMessage(cause instanceof Error?cause.message:"Unable to refresh the run.");}
    finally{setBusy(false);}
  }
  return <section className="admin-record-preview">
    <h3>Release automation</h3>
    {state.loading && <p role="status">Loading run history…</p>}
    {state.error && <p role="alert">{state.error} <button type="button" onClick={state.refresh}>Retry</button></p>}
    {message && <p role="alert">{message}</p>}
    {state.data && !state.data.configured && <p>Release runner connection required.</p>}
    {state.data?.configured && approved && <div className="admin-record-form">
      <label>Reason for run <input value={note} maxLength={500} onChange={event=>setNote(event.target.value)}/></label>
      <div className="admin-record-actions">{choices.map(action=>{
        const existing=relevant.find(run=>run.action===action);
        return (!existing || !existing.providerRunId) && <button key={action} disabled={busy || note.trim().length<3} type="button" onClick={()=>void submit(action)}>{existing?"Retry delivery":actions[action]}</button>;
      })}</div>
    </div>}
    {runs.length>0 && <ul className="admin-record-history">{runs.map(run=><li key={run.id}>
      <strong>{actions[run.action]} · v{run.revision} · {run.status.toLowerCase()}</strong>
      {run.providerRunId && ["QUEUED","RUNNING"].includes(run.status) && <button disabled={busy} type="button" onClick={()=>void refresh(run.id)}>Check run status</button>}
    </li>)}</ul>}
  </section>;
}
