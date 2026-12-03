import {isNative,nativeCall} from './client';
import type {Point} from './model';
export const ACCOUNT_PLAN_EVENT='bazaara-drive:plan-destination';
export function validAccountPoint(point:unknown):point is Point{
 if(!point||typeof point!=='object')return false;
 const p=point as Partial<Point>;
 return typeof p.label==='string'&&p.label.trim().length>=2&&p.label.length<=240&&typeof p.latitude==='number'&&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&typeof p.longitude==='number'&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180;
}
export function planDestination(point:Point){if(!validAccountPoint(point))throw Error('Choose a valid destination.');window.dispatchEvent(new CustomEvent(ACCOUNT_PLAN_EVENT,{detail:point}));}
export function csvCell(value:unknown){const text=String(value??'');return '"'+(/^(?:\s*[=+@\-]|[\t\r\n])/.test(text)?"'":'')+text.replaceAll('"','""')+'"';}
export function csvDocument(rows:unknown[][]){return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');}
export async function exportRecords(csv:string,filename:string){
 if(isNative()){await nativeCall('accountShareText',{text:csv.slice(1),title:'Drive ride records'});return;}
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function openDriver(){
 if(isNative()){await nativeCall('external',{service:'DRIVER',path:'/'});return;}
 const url=new URL(process.env.NEXT_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL||process.env.NEXT_PUBLIC_DRIVE_DRIVER_BASE_URL||'http://localhost:3057');
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Check the Drive Driver address.');
 const opened=window.open(url.href,'_blank','noopener,noreferrer');
 // A noopener window may intentionally return null; the visible anchor on the
 // Earn page also supports opening the configured application directly.
 return opened;
}
export function driverHref(){const url=new URL(process.env.NEXT_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL||process.env.NEXT_PUBLIC_DRIVE_DRIVER_BASE_URL||'http://localhost:3057');if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Check the Drive Driver address.');return url.href;}
export async function openAccountProfile(path:'/account'|'/account/security'='/account'){
 if(!['/account','/account/security'].includes(path))throw Error('Invalid account link.');
 if(isNative()){await nativeCall('external',{service:'BAZID',path});return;}
 const base=new URL(process.env.NEXT_PUBLIC_BAZID_BASE_URL||'http://localhost:3004');
 if(!['http:','https:'].includes(base.protocol)||base.username||base.password)throw Error('Check the BazID address.');
 window.open(new URL(path,base).href,'_blank','noopener,noreferrer');
}

export function logisticsHref(){const url=new URL(process.env.NEXT_PUBLIC_LOGISTICS_COURIER_WEB_BASE_URL||'http://localhost:3007');if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Check the Logistics courier address.');return url.href;}
export async function openLogistics(){if(isNative()){await nativeCall('external',{service:'LOGISTICS',path:'/'});return;}window.open(logisticsHref(),'_blank','noopener,noreferrer');}
