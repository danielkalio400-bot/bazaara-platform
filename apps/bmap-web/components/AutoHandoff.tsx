'use client';
import { useEffect, useState } from 'react';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";

type Point={lat:number;lon:number;name?:string};
type Journey={origin:string;destination:string;stops:string[];notes:string;journey:string;preferences:string[];mode?:string};
function point(s:string):Point|null{const p=s.split(',').map(x=>x.trim());if(p.length!==2||p.some(x=>!x))return null;const [lat,lon]=p.map(Number);return Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180?{lat,lon}:null;}
export default function AutoHandoff({onPlan}:{onPlan:(origin:Point,destination:Point)=>void}){
const __bzEffectGuard0=useSyncGuard();

 const [data,setData]=useState<Journey|null>(null);
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
try{const raw=new URLSearchParams(window.location.hash.slice(1)).get('auto');if(!raw||raw.length>12000)return;const d=JSON.parse(raw);if(!d||!['origin','destination','notes','journey'].every(k=>typeof d[k]==='string'&&d[k].length<=5000)||!Array.isArray(d.stops)||d.stops.length>20||!d.stops.every((s:unknown)=>typeof s==='string'&&s.length<=300)||!Array.isArray(d.preferences)||!d.preferences.every((s:unknown)=>typeof s==='string'&&s.length<=100))return;((value:Parameters<typeof setData>[0])=>__bzEffectCurrent0()?setData(value):undefined)(d);}catch{}},[],["records"],{...({baseUrl:'',key:'file-records'}),onAccessLost:()=>{__bzEffectGuard0();setData(null);}});
 if(!data)return null;
 const origin=point(data.origin),destination=point(data.destination);
 return <details className="bzm-auto-handoff"><summary>Auto journey: {data.journey||data.destination}</summary><div><p><strong>From:</strong> {data.origin||'Not set'}<br/><strong>To:</strong> {data.destination}<br/><strong>Mode:</strong> {data.mode||'drive'}</p>{data.stops.length>0&&<p><strong>Saved stops:</strong> {data.stops.join(' → ')}</p>}{data.preferences.length>0&&<p><strong>Preferences:</strong> {data.preferences.join(', ')}</p>}{data.notes&&<p className="bzm-auto-notes">{data.notes}</p>}<button disabled={!origin||!destination||data.stops.length>0||data.preferences.length>0||!!data.mode&&data.mode!=='drive'} onClick={()=>{if(origin&&destination)onPlan(origin,{...destination,name:data.destination});}}>Show road routes</button><p>{data.stops.length?'Your stops are preserved. Open Auto to calculate the full multi-stop route.':data.preferences.length||data.mode&&data.mode!=='drive'?'Your mode and route preferences are preserved. Use Auto for this configured route.':!origin||!destination?'Choose coordinates in Auto to use this two-point route.':'Routes use the connected road graph.'}</p><button onClick={()=>{const u=new URL(window.location.href);u.hash='';history.replaceState(null,'',u);setData(null);}}>Dismiss journey</button></div></details>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
