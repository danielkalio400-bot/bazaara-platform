'use client';
import {DriveSkeleton} from './DriveSkeleton';

import {useEffect,useRef,useState} from 'react';
import {api,errorText} from './client';
import type {Point} from './model';
import {Button,Icon,Notice} from './ui';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../platform-sync/src/react";
import {driveSyncOptions} from './client';

type Field='pickup'|'destination';
type Props={pickup:Point|null;dropoff:Point|null;saved:(Point&{id:string;name:string})[];busy:boolean;error:string;availability:string|null;schedule:string;scheduleOpen:boolean;setSchedule:(s:string)=>void;onChoose:(f:Field,p:Point)=>void;onClear:(f:Field)=>void;onSwap:()=>void;onLocate:()=>Promise<Point>;onMap:(f:Field)=>void;onClose:()=>void;onContinue:()=>void};
export default function RouteEditor(p:Props){
const __bzEffectGuard0=useSyncGuard();

 const[field,setField]=useState<Field>(p.pickup?'destination':'pickup');
 const[drafts,setDrafts]=useState({pickup:p.pickup?.label||'',destination:p.dropoff?.label||''});
 const[results,setResults]=useState<Point[]>([]),[searching,setSearching]=useState(false),[locating,setLocating]=useState(false),[localError,setLocalError]=useState('');
 const inputs=useRef<Partial<Record<Field,HTMLInputElement|null>>>({}),mounted=useRef(true);
 const selected=field==='pickup'?p.pickup:p.dropoff,query=selected?'':drafts[field];
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{inputs.current[field]?.focus();},[field]);
 useEffect(()=>{if(p.pickup)setDrafts(d=>({...d,pickup:p.pickup!.label}));},[p.pickup]);
 useEffect(()=>{if(p.dropoff)setDrafts(d=>({...d,destination:p.dropoff!.label}));},[p.dropoff]);
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
let stale=false;((value:Parameters<typeof setResults>[0])=>__bzEffectCurrent0()?setResults(value):undefined)([]);((value:Parameters<typeof setLocalError>[0])=>__bzEffectCurrent0()?setLocalError(value):undefined)('');if(query.trim().length<3){((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent0()?setSearching(value):undefined)(false);return;}((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent0()?setSearching(value):undefined)(true);const timer=setTimeout(()=>{const params=new URLSearchParams({q:query.trim(),...(p.pickup?{latitude:String(p.pickup.latitude),longitude:String(p.pickup.longitude)}:{})});void api<{places:Point[]}>('/v1/drive/places?'+params).then(d=>{if(!stale){((value:Parameters<typeof setResults>[0])=>__bzEffectCurrent0()?setResults(value):undefined)(d.places);if(!d.places.length)((value:Parameters<typeof setLocalError>[0])=>__bzEffectCurrent0()?setLocalError(value):undefined)('No matching places. Try another address or choose on the map.');}}).catch(e=>{if(!stale)((value:Parameters<typeof setLocalError>[0])=>__bzEffectCurrent0()?setLocalError(value):undefined)(errorText(e));}).finally(()=>{if(!stale)((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent0()?setSearching(value):undefined)(false);});},350);return()=>{stale=true;clearTimeout(timer);};},[query,field,p.pickup?.latitude,p.pickup?.longitude],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard0();setResults([]);setSearching(false);setLocating(false);setLocalError('Your access changed. Sign in again or contact an authorized administrator.');}});
 function focus(f:Field){setField(f);setResults([]);setLocalError('');inputs.current[f]?.focus();}
 function select(f:Field,point:Point){setDrafts(d=>({...d,[f]:point.label}));setResults([]);p.onChoose(f,point);if(f==='pickup')focus('destination');else if(!p.pickup)focus('pickup');else inputs.current[f]?.blur();}
 function clear(f:Field){setDrafts(d=>({...d,[f]:''}));p.onClear(f);focus(f);}
 async function currentLocation(){setLocating(true);setLocalError('');try{const point=await p.onLocate();if(mounted.current)select('pickup',point);}catch(e){if(mounted.current)setLocalError(errorText(e));}finally{if(mounted.current)setLocating(false);}}
 const places=query.trim().length>=3?results:p.saved;
 return <section className="d-route-editor d-route-refined" aria-label="Route editor">
  <header className="d-route-editor-header"><button type="button" className="d-icon-button" onClick={p.onClose} aria-label="Close route editor"><Icon name="close"/></button><h1>Route</h1></header>
  <div className="d-route-entry-group"><div className="d-route-inputs">{(['pickup','destination'] as Field[]).map(f=><div key={f} className="d-route-input-row">
   <span className={'d-route-dot'+(f==='destination'?' destination':'')} aria-hidden="true"/>
   <input ref={el=>{inputs.current[f]=el;}} aria-label={f==='pickup'?'Pickup location':'Dropoff location'} placeholder={f==='pickup'?'Pickup location':'Dropoff location'} value={drafts[f]} disabled={locating} autoComplete="off" enterKeyHint="search" maxLength={160} onFocus={()=>{if(field!==f)focus(f);}} onChange={e=>{setField(f);setDrafts(d=>({...d,[f]:e.target.value}));p.onClear(f);}}/>
   {drafts[f]&&<button type="button" className="d-route-clear" aria-label={'Clear '+f} disabled={locating} onClick={()=>clear(f)}><Icon name="close"/></button>}
   <button type="button" className="d-route-map" aria-label={'Choose '+f+' on map'} disabled={locating} onClick={()=>p.onMap(f)}><Icon name="pin"/></button>
  </div>)}</div><button type="button" className="d-route-swap" disabled={locating} onClick={()=>{setDrafts({pickup:p.dropoff?.label||'',destination:p.pickup?.label||''});p.onSwap();}} aria-label="Swap pickup and dropoff">⇅</button></div>
  <div className="d-route-results">{field==='pickup'&&<button type="button" className="d-route-place d-route-current" disabled={p.busy||locating} onClick={()=>void currentLocation()}>{locating?<span className="d-route-spinner" aria-hidden="true"/>:<Icon name="target"/>}<span role={locating?'status':undefined}>{locating?'Finding your location…':'Choose current location'}</span></button>}
   {p.error&&<Notice error>{p.error}</Notice>}{localError&&<Notice error>{localError}</Notice>}{searching&&<DriveSkeleton label="Searching places" rows={2}/>}
   {places.map((point,i)=>{const parts=point.label.split(','),name='name' in point?String(point.name):parts[0],address='name' in point?point.label:parts.slice(1).join(',').trim();return <button type="button" className="d-route-place" key={'id' in point?String(point.id):i} disabled={locating} onClick={()=>select(field,point)}><Icon name={query?'pin':'clock'}/><span><strong>{name}</strong>{address&&<small>{address}</small>}</span></button>;})}
   {p.scheduleOpen&&<label className="d-route-schedule">Scheduled pickup<input aria-label="Scheduled pickup" type="datetime-local" value={p.schedule} onChange={e=>p.setSchedule(e.target.value)}/></label>}
  </div>
  {(p.availability||p.busy||p.error&&p.pickup&&p.dropoff)&&<footer>{p.availability&&<Notice>{p.availability}</Notice>}{p.busy&&<p role="status">Finding rides…</p>}{!p.busy&&p.error&&p.pickup&&p.dropoff&&!p.availability&&<Button onClick={p.onContinue}>Retry loading rides</Button>}</footer>}
 </section>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
