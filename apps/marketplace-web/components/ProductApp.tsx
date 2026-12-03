
'use client';
import {FormEvent,useEffect,useMemo,useState} from 'react';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../packages/platform-sync/src/react";


type Item={id:string;title:string;body:string;createdAt:string};
const PRODUCT="Marketplace"; const ITEM="Extension";
export default function ProductApp({ endpoint = "/api/items", embedded = false }: { endpoint?: string; embedded?: boolean }){
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>load(),["records"],{...({baseUrl:'',key:'file-records'}),onAccessLost:()=>{__bzSyncGuard0();setItems([]);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');}});

 const [pending, setPending] = useState(false);
 const [items,setItems]=useState<Item[]>([]);const [title,setTitle]=useState('');const [body,setBody]=useState('');const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 async function load() {
   const isCurrent = __bzSyncGuard0();
   setLoading(true);
   try {
     const response = await fetch(endpoint, { cache: 'no-store' });
     const data = await response.json();
     if (!isCurrent()) return;
     if (!response.ok) {
       if (response.status === 401 || response.status === 403) setItems([]);
       throw new Error(data.error || 'Could not load extensions.');
     }
     setItems(data.items || []);
     setError('');
   } catch (error) {
     if (isCurrent()) setError(error instanceof Error ? error.message : 'Could not load extensions.');
   } finally {
     if (isCurrent()) setLoading(false);
   }
 }
 useEffect(()=>{void load()},[endpoint]);
 const latest=useMemo(()=>items.slice(0,6),[items]);
 async function create(event: FormEvent) {
   event.preventDefault();
   if (pending || !title.trim()) return;
   setPending(true);
   setError('');
   try {
     const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' },
       body: JSON.stringify({ title: title.trim(), body: body.trim() }) });
     const result = await response.json();
     if (!response.ok) throw new Error(result.error || 'Could not save the extension.');
     setTitle('');
     setBody('');
     await load();
   } catch (error) {
     setError(error instanceof Error ? error.message : 'Could not save the extension.');
   } finally {
     setPending(false);
   }
 }
 async function remove(id: string) {
   if (pending) return;
   setPending(true);
   try {
     const response = await fetch(endpoint + '/' + encodeURIComponent(id), { method: 'DELETE' });
     if (!response.ok) throw new Error('Could not remove the extension. Refresh and try again.');
     await load();
   } catch (error) {
     setError(error instanceof Error ? error.message : 'Could not remove the extension.');
   } finally {
     setPending(false);
   }
 }
 const editor = <div className="panel">
   <h2>Create extension</h2>
   <form className="create" onSubmit={create}>
     <label>Title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required /></label>
     <label>Details<textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={4000} /></label>
     <button className="primary" disabled={pending}>Add {ITEM}</button>
   </form>
   {error && <p className="status" role="alert">{error}</p>}
 </div>;
 const entries = <section className="panel" style={{marginTop:18}}>
   <div className="top"><h2>Your extensions</h2><button className="badge" type="button" disabled={pending} onClick={load}>Refresh</button></div>
   <div className="list">{loading ? <p role="status">Loading…</p> : latest.length === 0 && !error ? <p>No extensions yet.</p> :
     (embedded ? items : latest).map(item => <div className="row" key={item.id}>
       <div><h3>{item.title}</h3>{item.body && <p>{item.body}</p>}<p className="status">{new Date(item.createdAt).toLocaleString()}</p></div>
       <button className="danger" type="button" disabled={pending} onClick={() => void remove(item.id)}>Delete</button>
     </div>)}</div>
 </section>;
 if (embedded) return <section aria-label="Workspace extensions">{editor}{entries}</section>;
 return <div className="shell"><aside className="side"><div className="brand"><span className="mark"/>BAZAARA</div><p>Workspace integrations and extensions.</p><div className="nav"><span>Overview</span><span>Extensions</span><span>Settings</span></div></aside><main className="main"><div className="top"><div><div className="eyebrow">Platform & Infrastructure</div><h1>Marketplace</h1><p className="lead">Workspace integrations and extensions.</p></div><div className="badge">BazID connected · Alpha</div></div><section className="hero">{editor}<div className="panel"><div className="eyebrow">System status</div><div className="stats"><div className="stat"><strong>{items.length}</strong><span className="status">Saved extensions</span></div><div className="stat"><strong>3047</strong><span className="status">Local web port</span></div></div><p className="status" style={{marginTop:16,lineHeight:1.55}}>Local alpha with persistent per-user records and BAZAARA Spectrum styling.</p></div></section>{entries}</main></div>
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
