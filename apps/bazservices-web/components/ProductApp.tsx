
'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../packages/platform-sync/src/react";


type Item={id:string;title:string;body:string;createdAt:string};
const PRODUCT="BazServices"; const ITEM="Service";
export default function ProductApp(){
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>load(),["records"],{...({baseUrl:'',key:'file-records'}),onAccessLost:()=>{__bzSyncGuard0();setItems([]);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');}});

 const [items,setItems]=useState<Item[]>([]);const [title,setTitle]=useState('');const [body,setBody]=useState('');const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 async function load(){
const __bzSyncCurrent0=__bzSyncGuard0();
((value:Parameters<typeof setLoading>[0])=>__bzSyncCurrent0()?setLoading(value):undefined)(true);try{const r=await fetch('/api/items',{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Request failed');((value:Parameters<typeof setItems>[0])=>__bzSyncCurrent0()?setItems(value):undefined)(d.items||[]);((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)('')}catch(e){((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)(e instanceof Error?e.message:'Request failed')}finally{((value:Parameters<typeof setLoading>[0])=>__bzSyncCurrent0()?setLoading(value):undefined)(false)}}
 useEffect(()=>{load()},[]);
 const latest=useMemo(()=>items.slice(0,6),[items]);
 async function create(e:FormEvent){e.preventDefault();if(!title.trim())return;const r=await fetch('/api/items',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:title.trim(),body:body.trim()})});const d=await r.json();if(!r.ok){setError(d.error||'Create failed');return}setTitle('');setBody('');await load()}
 async function remove(id:string){await fetch('/api/items/'+encodeURIComponent(id),{method:'DELETE'});await load()}
 return <div className="shell"><aside className="side"><div className="brand"><span className="mark"/>BAZAARA</div><p>Shared application service layer and capability status.</p><div className="nav"><span>Overview</span><span>Services</span><span>Settings</span></div></aside><main className="main"><div className="top"><div><div className="eyebrow">Platform & Infrastructure</div><h1>BazServices</h1><p className="lead">Shared application service layer and capability status.</p></div><div className="badge">BazID connected · Alpha</div></div><section className="hero"><div className="panel"><h2>Create service</h2><form className="create" onSubmit={create}><input value={title} onChange={e=>setTitle(e.target.value)} placeholder={ITEM+' title'} maxLength={120}/><textarea value={body} onChange={e=>setBody(e.target.value)} placeholder="Add context, details or notes" maxLength={4000}/><button className="primary">Add {ITEM}</button></form>{error&&<p className="status">{error}</p>}</div><div className="panel"><div className="eyebrow">System status</div><div className="stats"><div className="stat"><strong>{items.length}</strong><span className="status">Saved services</span></div><div className="stat"><strong>3053</strong><span className="status">Local web port</span></div></div><p className="status" style={{marginTop:16,lineHeight:1.55}}>This is an operator dashboard for shared service capabilities; it is not intended as a normal end-user app.</p></div></section><section className="panel" style={{marginTop:18}}><div className="top"><div><div className="eyebrow">Recent</div><h2 style={{margin:'6px 0 0'}}>Your services</h2></div><button className="badge" onClick={load}>Refresh</button></div><div className="list">{loading?<div className="empty">Loading…</div>:latest.length===0?<div className="empty">No services yet.</div>:latest.map(item=><div className="row" key={item.id}><div style={{display:'flex',gap:12}}><span className="dot"/><div><h3>{item.title}</h3><p>{item.body||'No additional details'}</p><p className="status">{new Date(item.createdAt).toLocaleString()}</p></div></div><button className="danger" onClick={()=>remove(item.id)}>Delete</button></div>)}</div></section></main></div>
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
