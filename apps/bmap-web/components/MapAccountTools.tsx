'use client';
import AppSection from '../../../packages/internet-ui/src/expanded/AppSection';
import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../packages/platform-sync/src/react";


export type PublishedLayer = {id:string; name:string; kind:string; available:boolean; url?:string; attribution?:string; license?:string; reason?:string; tileSize?:number; encoding?:string; updatedAt?:string};
type Place = {id:string; name:string; lat:number; lon:number; provenance?:{attribution:string}};
type Collection = {id:string; title:string; places:{placeId:string; note:string; place:Place}[]};
type MapKey = {id:string; name:string; scopes:string[]; dailyQuota:number; revokedAt?:string; usage:{day:string; scope:string; requests:number}[]};
type Pack = {id:string; payload:string; sha256:string; records:number; excludedRecords:number; basemapTiles:false; routingGraph:false};
async function call(path:string, signal:AbortSignal, method='GET', value?:unknown) {
  const response = await fetch('/api/map'+path, {method, signal, credentials:'same-origin', cache:'no-store', headers:value ? {'content-type':'application/json'} : undefined, body:value ? JSON.stringify(value) : undefined});
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Map tools are temporarily unavailable.');
  return data;
}
const checksum = async (value:string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2,'0')).join('');
export default function MapAccountTools({selected, bounds, onPlace, onLayer}:{selected:Place|null; bounds:()=>number[]|null; onPlace:(place:Place)=>void; onLayer:(layer:PublishedLayer, signal:AbortSignal)=>Promise<void>}) {
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>load(),["account"],{...({}),onAccessLost:()=>{__bzSyncGuard0();setLayers([]);setCollections([]);setKeys([]);setToken('');setMessage('');setOffline([]);setOfflineAt('');}});

  const [open,setOpen]=useState(false), [tab,setTab]=useState('Layers'), [layers,setLayers]=useState<PublishedLayer[]>([]), [collections,setCollections]=useState<Collection[]>([]), [keys,setKeys]=useState<MapKey[]>([]), [title,setTitle]=useState(''), [name,setName]=useState(''), [token,setToken]=useState(''), [message,setMessage]=useState(''), [busy,setBusy]=useState(false), [offline,setOffline]=useState<Place[]>([]), [offlineAt,setOfflineAt]=useState('');
  const ref=useRef<HTMLElement>(null), backdrop=useRef<HTMLDivElement>(null), trigger=useRef<HTMLButtonElement>(null), generation=useRef(0), active=useRef(false), mounted=useRef(true), request=useRef<AbortController|null>(null);
  const close=useCallback(() => {
    active.current=false;
    generation.current++;
    request.current?.abort();
    request.current=null;
    setOpen(false);
    setToken('');
    setMessage('');
    setBusy(false);
  }, []);
  useEffect(() => {
    mounted.current=true;
    return () => {mounted.current=false; active.current=false; generation.current++; request.current?.abort();};
  }, []);
  useEffect(() => {
    if (!open || !backdrop.current) return;
    const previous=document.activeElement as HTMLElement|null;
    const background=Array.from(document.body.children).filter(node=>node!==backdrop.current).map(node=>({node:node as HTMLElement, inert:(node as HTMLElement).inert}));
    background.forEach(({node})=>{node.inert=true;});
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const focusable=()=>Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href], select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')||[]).filter(node=>node.getClientRects().length>0);
    focusable()[0]?.focus();
    const keyboard=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();close();return;}
      if(event.key!=='Tab')return;
      const nodes=focusable(), first=nodes[0], last=nodes.at(-1);
      if(!first){event.preventDefault();ref.current?.focus();}
      else if(event.shiftKey && (document.activeElement===first || !ref.current?.contains(document.activeElement))){event.preventDefault();last?.focus();}
      else if(!event.shiftKey && (document.activeElement===last || !ref.current?.contains(document.activeElement))){event.preventDefault();first.focus();}
    };
    const keepFocus=(event:FocusEvent)=>{if(!ref.current?.contains(event.target as Node))focusable()[0]?.focus();};
    document.addEventListener('keydown',keyboard);
    document.addEventListener('focusin',keepFocus);
    return()=>{
      document.removeEventListener('keydown',keyboard);
      document.removeEventListener('focusin',keepFocus);
      background.forEach(({node,inert})=>{node.inert=inert;});
      document.body.style.overflow=overflow;
      if(mounted.current)(trigger.current || previous)?.focus();
    };
  }, [open, close]);
  function start() {
    request.current?.abort();
    const controller=new AbortController(), stamp=++generation.current;
    request.current=controller;
    setBusy(true);
    setMessage('');
    return {stamp, controller};
  }
  const current=(stamp:number)=>mounted.current && active.current && stamp===generation.current;
  const failed=(stamp:number, controller:AbortController, caught:unknown)=>{if(current(stamp) && !controller.signal.aborted)setMessage(caught instanceof Error ? caught.message : 'Request failed.');};
  const finish=(stamp:number)=>{if(current(stamp)){request.current=null;setBusy(false);}};
  async function refresh(next:string, stamp:number, signal:AbortSignal) {
    if(next==='Layers'){const data=await call('/layers',signal);if(current(stamp))setLayers(data.layers);}
    if(next==='Collections'){const data=await call('/collections',signal);if(current(stamp))setCollections(data.collections);}
    if(next==='Developer'){const data=await call('/developer-keys',signal);if(current(stamp))setKeys(data.keys);}
  }
  async function load(next=tab) {
const __bzSyncCurrent0=__bzSyncGuard0();

    const {stamp,controller}=start();
    ((value:Parameters<typeof setTab>[0])=>__bzSyncCurrent0()?setTab(value):undefined)(next);((value:Parameters<typeof setToken>[0])=>__bzSyncCurrent0()?setToken(value):undefined)('');
    try{await refresh(next,stamp,controller.signal);}catch(caught){failed(stamp,controller,caught);}finally{finish(stamp);}
  }
  async function mutate(path:string, method:string, value?:unknown) {
    const {stamp,controller}=start(), section=tab;
    try{await call(path,controller.signal,method,value);if(current(stamp))await refresh(section,stamp,controller.signal);}catch(caught){failed(stamp,controller,caught);}finally{finish(stamp);}
  }
  async function createKey() {
    const {stamp,controller}=start();setToken('');
    try{
      const data=await call('/developer-keys',controller.signal,'POST',{name,scopes:['places:read'],dailyQuota:1000});
      if(!current(stamp))return;
      setToken(data.key.token);setName('');
      // Keep the one-time token visible even if refreshing the key list fails.
      await refresh('Developer',stamp,controller.signal);
    }catch(caught){failed(stamp,controller,caught);}finally{finish(stamp);}
  }
  async function applyLayer(layer:PublishedLayer) {
    const {stamp,controller}=start();
    try{await onLayer(layer,controller.signal);if(current(stamp))setMessage(`${layer.name} loaded for this view.`);}catch(caught){failed(stamp,controller,caught);}finally{finish(stamp);}
  }
  async function snapshot() {
    const {stamp,controller}=start();
    try{
      const box=bounds();if(!box)throw Error('Wait for the map, then choose the region you want to download.');
      const data:Pack=await call('/offline/places?bbox='+box.join(','),controller.signal);
      if(!current(stamp))return;
      if(!data.records)throw Error('This region has no canonical places licensed for offline use.');
      if(await checksum(data.payload)!==data.sha256)throw Error('The download checksum could not be verified.');
      if(!current(stamp))return;
      const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})), link=document.createElement('a');
      link.href=url;link.download='bmap-places-'+data.id+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage(`Downloaded ${data.records} licensed places; ${data.excludedRecords} restricted records excluded.`);
    }catch(caught){failed(stamp,controller,caught);}finally{finish(stamp);}
  }
  async function importPack(file?:File) {
    if(!file)return;
    const {stamp,controller}=start();
    try{
      if(file.size>6_000_000)throw Error('Choose a BMap snapshot smaller than 6 MB.');
      const pack:Pack=JSON.parse(await file.text());
      if(!current(stamp))return;
      if(typeof pack.payload!=='string'||!/^[a-f0-9]{64}$/.test(pack.sha256))throw Error('This is not a BMap place snapshot.');
      if(await checksum(pack.payload)!==pack.sha256)throw Error('Snapshot checksum mismatch.');
      if(!current(stamp))return;
      const data=JSON.parse(pack.payload);
      if(data.schema!=='bmap-offline-places/1'||!Number.isFinite(Date.parse(data.expiresAt))||Date.parse(data.expiresAt)<Date.now()||!Array.isArray(data.places)||data.places.length>2000)throw Error('This snapshot is invalid or has expired. Download a fresh copy.');
      for(const place of data.places)if(!place||typeof place.id!=='string'||typeof place.name!=='string'||!Number.isFinite(place.lat)||Math.abs(place.lat)>90||!Number.isFinite(place.lon)||Math.abs(place.lon)>180||place.offlineAllowed!==true)throw Error('Invalid snapshot place.');
      setOffline(data.places);setOfflineAt(data.expiresAt);setMessage('Checksum verified. Offline places are loaded for this session.');
    }catch(caught){failed(stamp,controller,caught);}finally{finish(stamp);}
  }
  async function copyToken() {
    const stamp=generation.current;
    try{await navigator.clipboard.writeText(token);if(current(stamp))setMessage('Key copied.');}catch{if(current(stamp))setMessage('Clipboard denied. Select and copy the key.');}
  }
  return <>
    <button ref={trigger} className="bm17-trigger" onClick={()=>{active.current=true;setOpen(true);void load();}}>Map tools</button>
    {open && createPortal(<div ref={backdrop} className="bm17-backdrop" onPointerDown={event=>{if(event.target===event.currentTarget)close();}}>
      <section ref={ref} role="dialog" aria-modal="true" aria-label="BMap tools" tabIndex={-1} className="bm17-tools" data-map-release="bmap-unified-2026">
        <header><div><small>YOUR WORLD, CONNECTED</small><h2>BMap tools</h2></div><button aria-label="Close map tools" onClick={close}>×</button></header>
        <nav aria-label="Map tools sections">{['Layers','Distance','Device notes','Collections','Offline','Developer'].map(item=><button key={item} aria-current={tab===item?'page':undefined} onClick={()=>void load(item)}>{item}</button>)}</nav>
        {message && <p role="status">{message}</p>}{busy && <p role="status">Loading…</p>}
        {(tab==='Distance'||tab==='Device notes')&&<AppSection key={tab} product="maps" feature={tab==='Distance'?'distance':'collection'} theme="dark"/>}
        {tab==='Layers' && <div className="bm17-list">{layers.map(layer=><article key={layer.id}><button disabled={busy||!layer.available} onClick={()=>void applyLayer(layer)}>{layer.name}{!layer.available?' · unavailable':''}</button><small>{layer.reason||`${layer.attribution} · ${layer.license}`}</small>{layer.updatedAt&&<small>Source updated {new Date(layer.updatedAt).toLocaleString()}</small>}</article>)}</div>}
        {tab==='Collections' && <><p>Private place collections sync through your verified BazID account.</p><form onSubmit={event=>{event.preventDefault();void mutate('/collections','POST',{title});setTitle('');}}><input disabled={busy} aria-label="Collection title" placeholder="Collection title" value={title} onChange={event=>setTitle(event.target.value)} maxLength={120}/><button disabled={busy||!title.trim()}>Create</button></form>{collections.map(collection=><article key={collection.id}><h3>{collection.title}</h3><button disabled={busy||!selected?.id.startsWith('plc_')} onClick={()=>void mutate('/collections/'+collection.id+'/places','POST',{placeId:selected?.id})}>Add selected place</button><button disabled={busy} onClick={()=>void mutate('/collections/'+collection.id,'DELETE')}>Delete collection</button>{collection.places.map(entry=><div key={entry.placeId}><button onClick={()=>onPlace(entry.place)}>{entry.place.name}</button><button aria-label={'Remove '+entry.place.name} disabled={busy} onClick={()=>void mutate('/collections/'+collection.id+'/places/'+entry.placeId,'DELETE')}>Remove</button></div>)}</article>)}</>}
        {tab==='Offline' && <><p>Download licensed place records in your current map view, with a verified checksum and seven-day expiry.</p><button disabled={busy} onClick={()=>void snapshot()}>Download places in this view</button><label className="bm17-import">Open a saved snapshot<input disabled={busy} type="file" accept="application/json,.json" onChange={event=>{void importPack(event.target.files?.[0]);event.target.value='';}}/></label><p>Basemap tiles and routing require their own licensed offline datasets.</p>{offlineAt&&<small>Snapshot expires {new Date(offlineAt).toLocaleString()}</small>}{offline.map(place=><article key={place.id}><button onClick={()=>{if(Date.parse(offlineAt)<Date.now()){setOffline([]);setMessage('Snapshot expired.');return;}onPlace(place);}}>{place.name}</button><small>{place.lat.toFixed(5)}, {place.lon.toFixed(5)} · {place.provenance?.attribution}</small></article>)}</>}
        {tab==='Developer' && <><p>Issue scoped keys for the public map API. Keys do not grant access to private collections.</p><form onSubmit={event=>{event.preventDefault();void createKey();}}><input disabled={busy} aria-label="Developer key name" placeholder="Application name" value={name} maxLength={120} onChange={event=>setName(event.target.value)}/><button disabled={busy||!name.trim()}>Create read-only key</button></form>{token&&<div><p>Copy this key now. It is shown once.</p><code>{token}</code><button onClick={()=>void copyToken()}>Copy key</button></div>}{keys.map(key=><article key={key.id}><h3>{key.name}</h3><small>{key.scopes.join(', ')} · {key.dailyQuota.toLocaleString()} requests/day · {key.revokedAt?'Revoked':'Active'}</small><small>Recorded requests: {key.usage.reduce((total,row)=>total+row.requests,0)}</small><button disabled={busy||!!key.revokedAt} onClick={()=>void mutate('/developer-keys/'+key.id,'DELETE')}>Revoke</button></article>)}<code>GET /v1/developer/places?q=…<br/>Authorization: Bearer YOUR_KEY</code></>}
      </section>
    </div>,document.body)}
  </>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
