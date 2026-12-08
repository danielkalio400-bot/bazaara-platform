'use client';
import {DriveSkeleton} from './DriveSkeleton';
import {savedPlacesChanged} from './saved-place-events';
import {useEffect,useRef,useState} from 'react';
import {api,errorText,locate} from './client';
import {validAccountPoint,planDestination} from './account-data';
import {AccountHeader,AccountRow} from './account-ui';
import {Button,Icon,Notice} from './ui';
import type {Point} from './model';
import DriveMap from './Map';
import './support.css';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../platform-sync/src/react";
import {driveSyncOptions} from './client';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect} from "../../platform-sync/src/react";


type Place=Point&{id:string;name:string;revision:string};
export default function SavedPlaces({onExit,onPlanRide}:{onExit:()=>void;onPlanRide:()=>void}){
const __bzEffectGuard0=useSyncGuard();

const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>refresh(),["drive.account","drive.rides","drive.verification","drive.catalog","wallet","notifications"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setPlaces([]);setEditing(null);setResults([]);setRecent([]);setLoading(true);setSearching(false);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setSearchError('Your access changed. Sign in again or contact an authorized administrator.');setDeleting(false);setAttempt(0);}});

 const [view,setView]=useState<'list'|'search'|'confirm'|'map'>('list'),[places,setPlaces]=useState<Place[]>([]),[editing,setEditing]=useState<Place|null>(null),[point,setPoint]=useState<Point|null>(null),[name,setName]=useState(''),[query,setQuery]=useState(''),[results,setResults]=useState<Point[]>([]),[recent,setRecent]=useState<Point[]>([]);
 const [loading,setLoading]=useState(true),[searching,setSearching]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[searchError,setSearchError]=useState(''),[deleting,setDeleting]=useState(false),[mapReturn,setMapReturn]=useState<'search'|'confirm'>('search'),[searchReturn,setSearchReturn]=useState<'list'|'confirm'>('list');
 const lock=useRef(false),sequence=useRef(0),alive=useRef(true),search=useRef<HTMLInputElement>(null),[attempt,setAttempt]=useState(0);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;sequence.current++;};},[]);
 async function refresh(){
const __bzSyncCurrent0=__bzSyncGuard0();
((value:Parameters<typeof setLoading>[0])=>__bzSyncCurrent0()?setLoading(value):undefined)(true);((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)('');try{const result=await api<{places:Place[]}>('/v1/drive/saved-places');if(alive.current)((value:Parameters<typeof setPlaces>[0])=>__bzSyncCurrent0()?setPlaces(value):undefined)(result.places.filter(validAccountPoint));}catch(cause){if(alive.current)((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)(errorText(cause));}finally{if(alive.current)((value:Parameters<typeof setLoading>[0])=>__bzSyncCurrent0()?setLoading(value):undefined)(false);}}
 useEffect(()=>{void refresh();},[]);
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();

  const request=++sequence.current;((value:Parameters<typeof setResults>[0])=>__bzEffectCurrent0()?setResults(value):undefined)([]);((value:Parameters<typeof setSearchError>[0])=>__bzEffectCurrent0()?setSearchError(value):undefined)('');((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent0()?setSearching(value):undefined)(false);
  if(view!=='search'||query.trim().length<3)return;
  ((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent0()?setSearching(value):undefined)(true);const timer=setTimeout(()=>{void api<{places:Point[]}>('/v1/drive/places?q='+encodeURIComponent(query.trim())).then(data=>{if(alive.current&&sequence.current===request)((value:Parameters<typeof setResults>[0])=>__bzEffectCurrent0()?setResults(value):undefined)(data.places.filter(validAccountPoint));}).catch(cause=>{if(alive.current&&sequence.current===request)((value:Parameters<typeof setSearchError>[0])=>__bzEffectCurrent0()?setSearchError(value):undefined)(errorText(cause));}).finally(()=>{if(alive.current&&sequence.current===request)((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent0()?setSearching(value):undefined)(false);});},350);
  return()=>{clearTimeout(timer);sequence.current++;};
 },[query,view,attempt],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setPlaces([]);setEditing(null);setResults([]);setRecent([]);setLoading(true);setSearching(false);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setSearchError('Your access changed. Sign in again or contact an authorized administrator.');setDeleting(false);setAttempt(0);}});
 useEffect(()=>{if(view==='search')search.current?.focus();},[view]);
 const home=places.find(p=>p.name.trim().toLowerCase()==='home'),work=places.find(p=>p.name.trim().toLowerCase()==='work'),favourites=places.filter(p=>p.id!==home?.id&&p.id!==work?.id);
 function start(kind:'Home'|'Work'|'',place?:Place){setError('');setNotice('');setDeleting(false);setEditing(place??null);setName(place?.name??kind);setPoint(place??null);setQuery('');setSearchReturn('list');setView(place?'confirm':'search');}
 function pick(value:Point){if(!validAccountPoint(value)){setError('Choose a valid location.');return;}setPoint({label:value.label,latitude:value.latitude,longitude:value.longitude});setRecent(old=>[value,...old.filter(p=>p.latitude!==value.latitude||p.longitude!==value.longitude)].slice(0,8));setError('');setView('confirm');}
 function back(){if(busy)return;setError('');setDeleting(false);setNotice('');if(view==='list')onExit();else if(view==='map')setView(mapReturn);else if(view==='search')setView(searchReturn);else setView('list');}
 async function perform(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(cause){if(alive.current)setError(errorText(cause));}finally{lock.current=false;if(alive.current)setBusy(false);}}
 async function current(){await perform(async()=>{const fix=await locate();if(!validAccountPoint(fix))throw Error('Your location could not be verified. Choose a point on the map.');setPoint({label:'Current location',latitude:fix.latitude,longitude:fix.longitude});setNotice('Location accuracy: approximately '+Math.ceil(fix.accuracyMeters)+' m. Check the pin before confirming.');setMapReturn('search');setView('map');});}
 async function save(){if(!point)return;await perform(async()=>{if(!validAccountPoint(point)||!name.trim())throw Error('Add a place name and a valid location.');const body={name:name.trim(),label:point.label.trim(),latitude:point.latitude,longitude:point.longitude};const result=await api<{place:Place}>(editing?'/v1/drive/saved-places/'+encodeURIComponent(editing.id):'/v1/drive/saved-places',editing?'PATCH':'POST',{...body,...(editing?{expectedRevision:editing.revision}:{})});if(!alive.current)return;setPlaces(old=>[...old.filter(p=>p.id!==result.place.id),result.place].sort((a,b)=>a.name.localeCompare(b.name)));setView('list');setNotice('Place saved.');savedPlacesChanged();setEditing(null);setDeleting(false);});}
 async function remove(){if(!editing)return;await perform(async()=>{await api('/v1/drive/saved-places/'+encodeURIComponent(editing.id),'DELETE');if(alive.current){setPlaces(old=>old.filter(p=>p.id!==editing.id));setView('list');setEditing(null);setDeleting(false);setNotice('Place removed.');savedPlacesChanged();}});}
 const heading=view==='list'?'Saved places':view==='map'?'Choose on map':editing?'Edit '+editing.name:(name==='Home'||name==='Work'?name:'New place');
 return <section className="da-page ds-page" aria-label="Saved places"><AccountHeader title={heading} onBack={back} action={view!=='list'&&<button type="button" className="ds-exit" disabled={busy} onClick={()=>{setView('list');setError('');setDeleting(false);}}>Close</button>}/><div className="da-body ds-body">
  {error&&<Notice error>{error}</Notice>}{notice&&<Notice>{notice}</Notice>}
  {view==='list'&&<>{loading&&!places.length?<DriveSkeleton label="Loading saved places"/>:<><p className="da-intro">Keep your everyday places close.</p><div className="da-card"><AccountRow icon="home" title={home?'Home':'Add home address'} subtitle={home?.label} onClick={()=>start('Home',home)}/><AccountRow icon="work" title={work?'Work':'Add work address'} subtitle={work?.label} onClick={()=>start('Work',work)}/><AccountRow icon="plus" title="Add a place" subtitle="Save another favourite" onClick={()=>start('')}/></div>{favourites.length>0&&<><div className="ds-section-heading"><h2>Favourites</h2><span className="ds-muted">{places.length}/30 places</span></div><div className="da-card">{favourites.map(place=><AccountRow key={place.id} icon="pin" title={place.name} subtitle={place.label} onClick={()=>start('',place)}/>)}</div></>}<p className="ds-footnote">Tap a saved place to edit its name, address or map pin.</p></>}{error&&loading===false&&<Button secondary onClick={()=>void refresh()}>Retry saved places</Button>}</>}
  {view==='search'&&<>
   <label className="ds-search"><Icon name="pin"/><input ref={search} type="search" aria-label="Search location" placeholder="Search location" autoComplete="off" maxLength={160} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="Clear location search" onClick={()=>setQuery('')}>×</button>}</label>
   <div className="da-card"><AccountRow icon="navigation" title="Choose current location" subtitle="Check your location on the map" onClick={()=>{if(!busy)void current();}}/><AccountRow icon="map" title="Choose on map" subtitle="Pin an exact point" onClick={()=>{setMapReturn('search');setView('map');}}/></div>
   {searching&&<p role="status">Searching locations…</p>}{searchError&&<><Notice error>{searchError}</Notice><Button secondary onClick={()=>setAttempt(n=>n+1)}>Retry address search</Button></>}
   {!query.trim()&&recent.length>0&&<><h2 className="ds-section-title">Recent selections</h2><div className="da-card">{recent.map((p,i)=><AccountRow key={i} icon="history" title={p.label} onClick={()=>pick(p)}/>)}</div><button type="button" className="d-text-button" onClick={()=>setRecent([])}>Clear recent selections</button></>}
   {query.trim().length>=3&&!searching&&!searchError&&(results.length?<div className="da-card">{results.map((p,i)=><AccountRow key={i} icon="pin" title={p.label} onClick={()=>pick(p)}/>)}</div>:<div className="ds-empty"><h2>No locations found</h2><p>Try another address or choose a point on the map.</p></div>)}{query.trim().length>0&&query.trim().length<3&&<p className="ds-muted">Type at least 3 characters to search.</p>}
  </>}
  {view==='map'&&<><p className="da-intro">Tap the exact location, then confirm the pin. Double tap to zoom.</p><div className="ds-place-map"><DriveMap pickup={point} onPin={value=>{setPoint(value);setError('');}} showFitControl={false}/></div>{point&&<div className="ds-context"><Icon name="pin"/><span><strong>{point.label}</strong><small>Selected map pin</small></span></div>}<Button disabled={busy||!point} onClick={()=>{if(point)pick(point);}}>Confirm this location</Button></>}
  {view==='confirm'&&point&&<>
   <div className="ds-context"><Icon name="pin"/><span><strong>{point.label}</strong><small>Selected map pin</small></span></div>
   <form className="ds-form da-card" onSubmit={e=>{e.preventDefault();void save();}}><label>Place name<input required maxLength={60} value={name} disabled={busy} onChange={e=>setName(e.target.value)} placeholder="e.g. Home, Work or Gym"/></label><label>Location label<input required minLength={2} maxLength={240} value={point.label} disabled={busy} onChange={e=>setPoint({...point,label:e.target.value})}/></label><div className="ds-place-actions"><button type="button" className="d-text-button" disabled={busy} onClick={()=>{setSearchReturn('confirm');setQuery('');setView('search');}}>Search another address</button><button type="button" className="d-text-button" disabled={busy} onClick={()=>{setMapReturn('confirm');setView('map');}}>Adjust map pin</button></div><Button type="submit" disabled={busy||!name.trim()||!validAccountPoint(point)}>{busy?'Saving…':editing?'Save changes':'Save place'}</Button></form>
   {editing&&<><Button secondary disabled={busy} onClick={()=>{try{planDestination(point);onPlanRide();}catch(cause){setError(errorText(cause));}}}>Use as destination</Button>{deleting?<div className="ds-delete da-card"><h2>Remove {editing.name}?</h2><p>You can add this place again later.</p><Button danger disabled={busy} onClick={()=>void remove()}>Yes, remove place</Button><Button secondary disabled={busy} onClick={()=>setDeleting(false)}>Keep place</Button></div>:<button type="button" className="d-text-button danger" disabled={busy} onClick={()=>setDeleting(true)}>Remove saved place</button>}</>}
   <p className="ds-footnote">Changing the address label does not move the selected map pin.</p>
  </>}
 </div></section>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
