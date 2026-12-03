'use client';
import {useEffect,useRef} from 'react';
import {DRIVE_SEASONAL_ZONES,driveSeasonalPresentation,type DriveSeasonalRelease} from '@bazaara/contracts';
import {useDriveSeason} from './SeasonalGreeting';
import {api} from './client';
import type {Role} from './model';
import {useDriveAnnouncements} from './Announcements';
import {seasonalRecordingAllowed,seasonalPublicationFresh,type SeasonalRecording} from './announcements/seasonal.mjs';
type Recording=Omit<SeasonalRecording,'data'>&{data?:string;id:string;version:number;text:string};
type Response={release:DriveSeasonalRelease|null;localHour:number;checkedAt:string;recordings:Recording[]};
export default function SeasonalAudio({role,signed,enabled}:{role:Role;signed:boolean;enabled:boolean}){
 const assignedTheme=useDriveSeason(),assigned=useRef(assignedTheme);assigned.current=assignedTheme;
 const audio=useDriveAnnouncements(),latest=useRef(audio);latest.current=audio;
 useEffect(()=>{
  if(!assignedTheme||!enabled||!signed||!audio.ready||audio.preferences.volume===0||!audio.preferences.voice&&!audio.preferences.sounds||!audio.seasonalPreferences.voice&&!audio.seasonalPreferences.effects)return;
  let stopped=false,revision=0,busy=false;
  const path='/v1/drive/seasonal-audio?role='+role;
  async function refresh(){
   if(stopped||document.visibilityState!=='visible'||busy)return;
   const request=++revision;busy=true;latest.current.revalidate();
   try{
    const result=await api<Response>(path);
    if(stopped||request!==revision)return;
    const theme=driveSeasonalPresentation(result.release);
    if(!theme||!Array.isArray(result.recordings)||!seasonalPublicationFresh(result))return;
    const seen=new Set<string>();
    for(const item of result.recordings.slice(0,10)){
     if(seen.has(item.kind))continue;seen.add(item.kind);
     const meta={...item,event:theme.event};
     const key='seasonal:'+theme.event+':'+result.release!.localDate+':'+item.kind;
     if(item.kind==='GREETING'&&!latest.current.preferences.voice||item.kind==='EFFECT'&&!latest.current.preferences.sounds)continue;
     if(latest.current.seen().includes(key)||latest.current.isTripActive()||Boolean(document.querySelector('dialog[open]'))||!seasonalRecordingAllowed(meta,latest.current.seasonalPreferences,result.localHour))continue;
     // Download bytes only for an unheard, opted-in clip, after server revalidation.
     const fetched=await api<Response>(path+'&recordingId='+encodeURIComponent(item.id));
     if(stopped||request!==revision||!seasonalPublicationFresh(fetched)||fetched.release?.event!==result.release?.event||fetched.release?.localDate!==result.release?.localDate||fetched.release?.id!==result.release?.id||fetched.release?.version!==result.release?.version)break;
     const clip=fetched.recordings.find(row=>row.id===item.id&&row.version===item.version&&row.sha256===item.sha256);
     if(!clip||typeof clip.data!=='string')continue;
     const recording={...clip,event:theme.event,data:clip.data};
     const expiresAt=Math.min(theme.expiresAt,Date.now()+20000);
     const valid=()=>assigned.current?.event===theme.event&&assigned.current?.version===theme.version&&!stopped&&request===revision&&Date.now()<expiresAt&&document.visibilityState==='visible'&&navigator.onLine!==false&&!latest.current.isTripActive()&&!document.querySelector('dialog[open]')&&seasonalRecordingAllowed(recording,latest.current.seasonalPreferences,Number(new Intl.DateTimeFormat('en-GB',{timeZone:DRIVE_SEASONAL_ZONES[theme.market],hour:'2-digit',hourCycle:'h23'}).format(new Date())));
     if(valid())latest.current.enqueue({id:key,key,title:theme.label,text:item.text,cue:'',priority:item.kind==='GREETING'?5:4,category:'seasonal',recording,expiresAt,valid});
    }
   }catch{/* Failed publication reconciliation silences seasonal audio, never trip announcements. */}
   finally{busy=false;latest.current.revalidate();}
  }
  const foreground=()=>{if(document.visibilityState!=='visible'){revision++;latest.current.revalidate();}else void refresh();};
  const online=()=>void refresh(),offline=()=>{revision++;latest.current.revalidate();};
  const timer=setInterval(()=>void refresh(),30000);
  document.addEventListener('visibilitychange',foreground);window.addEventListener('online',online);window.addEventListener('offline',offline);void refresh();
  return()=>{stopped=true;revision++;clearInterval(timer);latest.current.revalidate();document.removeEventListener('visibilitychange',foreground);window.removeEventListener('online',online);window.removeEventListener('offline',offline);};
 },[assignedTheme?.event,assignedTheme?.version,role,signed,enabled,audio.ready,audio.seasonalPreferences.voice,audio.seasonalPreferences.effects,audio.seasonalPreferences.scary,audio.preferences.voice,audio.preferences.sounds,audio.preferences.volume]);
 return null;
}
