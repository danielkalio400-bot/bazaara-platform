'use client';
import './assistance.css';
import {useEffect,useState} from 'react';
import {driveDialURL,parseDriveAssistance,type DriveAssistanceDirectory} from '../../contracts/src/drive-assistance';
import {api,errorText,isNative,nativeCall} from './client';
import type {Role} from './model';
import {useRecoveryScope} from './TripRecoveryScope';
import {tripRecoveryCache} from './trip-recovery-cache';
import {Notice} from './ui';
export function AssistanceLinks({directory,previous=false,validUntil}:{directory:DriveAssistanceDirectory|null;previous?:boolean;validUntil?:string|null}){
 const [now,setNow]=useState(()=>Date.now()),[error,setError]=useState('');
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const expiry=directory?Math.min(Date.parse(directory.expiresAt),validUntil&&Number.isFinite(Date.parse(validUntil))?Date.parse(validUntil):Infinity):0;
 if(!directory||Date.parse(directory.startsAt)>now||expiry<=now)return null;
 return <section className="d-assistance-links" aria-label="Direct assistance contacts"><h3>Direct assistance</h3><p>{directory.market==='NG'?'Nigeria':'Ghana'} contacts. Choose a service covering your current location.</p>{previous&&<p>Previously approved contacts, saved until {new Date(expiry).toLocaleString()}. Reconnect for any updates.</p>}<p>Opens your phone dialer. Calling needs phone service; no app chat connection is required.</p>{directory.contacts.map(contact=><p key={contact.id}><a href={driveDialURL(contact.number)!} onClick={event=>{if(isNative()){event.preventDefault();void nativeCall('assistanceDial',{number:contact.number}).catch(cause=>setError(errorText(cause)));}}}>{contact.kind==='EMERGENCY'?'Emergency':'Support'}: {contact.label} · {contact.number}</a><br/><small>{contact.availability}</small></p>)}{error&&<Notice error>{error}</Notice>}</section>;
}
export default function AssistanceContacts({role}:{role:Role}){
 const scope=useRecoveryScope(),[previous,setPrevious]=useState(false),[validUntil,setValidUntil]=useState<string|null>(null);
 const [directory,setDirectory]=useState<DriveAssistanceDirectory|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  let stopped=false,sequence=0;setDirectory(null);setPrevious(false);
  async function fallback(request:number){
   if(stopped||request!==sequence)return;setFailed(true);setDirectory(null);
   if(scope)try{const cached=await tripRecoveryCache().read(scope);if(!stopped&&request===sequence){setDirectory(parseDriveAssistance(cached?.assistance));setValidUntil(cached?.cacheExpiresAt??null);setPrevious(true);}}catch{}
  }
  async function read(){
   const request=++sequence;if(navigator.onLine===false){await fallback(request);return;}
   try{const value=await api<{directory:unknown}>('/v1/drive/assistance?role='+role);if(stopped||request!==sequence)return;const current=parseDriveAssistance(value.directory);setDirectory(current);setValidUntil(null);setPrevious(false);setFailed(false);if(!current&&scope)void tripRecoveryCache().remove(scope).catch(()=>undefined);}
   catch{await fallback(request);}
  }
  void read();const online=()=>void read(),offline=()=>void fallback(++sequence);window.addEventListener('online',online);window.addEventListener('offline',offline);
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void read();},30000);
  return()=>{stopped=true;sequence++;clearInterval(timer);window.removeEventListener('online',online);window.removeEventListener('offline',offline);};
 },[role,scope?.accountId,scope?.role]);
 return <><AssistanceLinks directory={directory} previous={previous} validUntil={validUntil}/>{failed&&<p>Assistance contacts could not be refreshed. Use your phone's emergency calling options for immediate danger.</p>}</>;
}
