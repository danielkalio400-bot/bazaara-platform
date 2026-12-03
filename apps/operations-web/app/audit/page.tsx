'use client';
import {useSyncEffect,useSyncReload} from '../../../../packages/platform-sync/src/react';
const SYNC_TOPICS=["account","access","notifications","drive.verification","drive.catalog","drive.rides","drive.location","drive.account","commerce.orders","commerce.catalog","commerce.account","food.orders","food.catalog","wallet","logistics","business","support","pharmacy","platform"];
function useResource<T>(resourcePath:string){const resource=useBaseResource<T>(resourcePath);useSyncReload(()=>resource.refresh(),SYNC_TOPICS,{onAccessLost:()=>resource.refresh()});return resource;}

import {useEffect,useState} from 'react';
import {useResource as useBaseResource} from '../../../../packages/management-console/src/client';
import {OpsShell} from '../components/OpsShell';
type Log={id:string;action:string;resourceType:string;resourceId:string|null;requestId:string|null;ipAddress:string|null;metadata:unknown;createdAt:string;actor:{id:string;displayName:string|null;email:string|null}|null};
const time=(value:string)=>new Date(value).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})+' WAT';
export default function AuditPage(){
 const [query,setQuery]=useState('');const [action,setAction]=useState('');const [filters,setFilters]=useState({query:'',action:''});const [selectedId,setSelectedId]=useState('');
 useEffect(()=>{const value=new URLSearchParams(window.location.search).get('action');if(value)setAction(value.slice(0,200));},[]);
 useEffect(()=>{const timer=setTimeout(()=>setFilters({query:query.trim(),action:action.trim()}),250);return()=>clearTimeout(timer);},[query,action]);
 const params=new URLSearchParams({limit:'200',q:filters.query,action:filters.action});
 const resource=useResource<{logs:Log[]}>('audit?'+params);
 const malformed=!!resource.data&&!Array.isArray(resource.data.logs);
 const logs=Array.isArray(resource.data?.logs)?resource.data.logs:[];
 const selected=logs.find(log=>log.id===selectedId)||logs[0]||null;
 const searching=query.trim()!==filters.query||action.trim()!==filters.action;
 return <OpsShell active="/audit"><main className="ops-v31-main ops-mgmt-main"><section className="ops-v33-domain-hero"><div><span className="ops-v31-kicker">AUDIT & GOVERNANCE</span><h1>Audit trail</h1><p>Review employee actions, platform changes and recorded decisions.</p></div><div className="ops-v33-hero-stat"><span>EVENTS</span><strong>{resource.data&&!malformed?logs.length:'—'}</strong><small>current result set · up to 200</small></div></section>
 {resource.error||malformed?<div className="ops-v31-alert" role="alert">{resource.error||'The audit service returned an incomplete response.'} <button type="button" onClick={resource.refresh}>Retry audit history</button></div>:null}
 <div className="ops-mgmt-toolbar"><input aria-label="Search audit records" type="search" maxLength={200} value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search action, resource or ID"/><input aria-label="Filter audit action" maxLength={200} value={action} onChange={event=>setAction(event.target.value)} placeholder="Filter action"/><button type="button" disabled={resource.loading} onClick={resource.refresh}>{resource.loading?'Refreshing…':'Refresh'}</button></div>
 {resource.loading||searching?<p role="status">Loading audit history…</p>:null}
 <div className="ops-mgmt-grid audit"><section className="ops-v31-panel ops-audit-list">{!searching?logs.map(log=><button type="button" key={log.id} className={selected?.id===log.id?'selected':''} onClick={()=>setSelectedId(log.id)}><div><strong>{log.action}</strong><small>{log.resourceType}{log.resourceId?` · ${log.resourceId}`:''}</small></div><span><b>{log.actor?.displayName??log.actor?.email??'System'}</b><small>{time(log.createdAt)}</small></span></button>):null}
 {resource.data&&!resource.loading&&!resource.error&&!malformed&&!searching&&!logs.length?<div className="ops-v31-empty">No audit events match.</div>:null}</section><aside className="ops-v31-panel ops-audit-detail">{selected&&!searching?<><div className="ops-v31-section-head"><div><span className="ops-v31-kicker">EVENT</span><h2>{selected.action}</h2></div></div><dl><div><dt>Actor</dt><dd>{selected.actor?.displayName??selected.actor?.email??'System'}</dd></div><div><dt>Resource</dt><dd>{selected.resourceType} · {selected.resourceId??'—'}</dd></div><div><dt>Request ID</dt><dd>{selected.requestId??'—'}</dd></div><div><dt>IP</dt><dd>{selected.ipAddress??'—'}</dd></div><div><dt>Created</dt><dd>{time(selected.createdAt)}</dd></div></dl><h3>Metadata</h3><pre>{JSON.stringify(selected.metadata,null,2)}</pre></>:<div className="ops-v31-empty">Select an audit event.</div>}</aside></div></main></OpsShell>;
}
