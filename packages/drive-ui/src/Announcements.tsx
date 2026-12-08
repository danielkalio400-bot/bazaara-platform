'use client';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {isNative,nativeCall} from './client';
import {normalizeSeasonalAudio,type SeasonalAudioPreferences} from './announcements/seasonal.mjs';
import type {Detail,Receipt,Role,Settings} from './model';
import {Button,Group,Toggle} from './ui';
import {CATALOG,DEFAULT_PREFERENCES,normalizePreferences,type AudioPreferences} from './announcements/catalog.mjs';
import {AnnouncementQueue,createTracker,type Announcement} from './announcements/core.mjs';
import {createBrowserPlayer} from './announcements/browser.mjs';
import {createCaptionGate} from './announcements/captions.mjs';
import {createPreviewAudio} from './announcements/preview.mjs';
import './announcements.css';

type Runtime = {queue:AnnouncementQueue;player:ReturnType<typeof createBrowserPlayer>;played:()=>string[];preview:ReturnType<typeof createPreviewAudio>};
type Controls = {seasonalPreferences:SeasonalAudioPreferences;setSeasonalPreferences:(change:Partial<SeasonalAudioPreferences>)=>void;interfaceBusy:(busy:boolean)=>void;tripActivity:(active:boolean)=>void;isTripActive:()=>boolean;preferences:AudioPreferences;setPreferences:(change:Partial<AudioPreferences>)=>void;ready:boolean;status:string;test:()=>void;enqueue:(event:Announcement)=>void;navigation:(text:string)=>void;seen:()=>string[];revalidate:()=>void;preview:{begin:()=>void;stop:()=>void;update:(stage:string,progress?:number)=>void;test:(id?:'system.test'|'rider.trip_started')=>void}};
const Context=createContext<Controls|null>(null);
const memory=new Map<string,unknown>();
function read(key:string):unknown{try{const value=localStorage.getItem(key);return value?JSON.parse(value):memory.get(key);}catch{return memory.get(key);}}
function write(key:string,value:unknown){memory.set(key,value);try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Device-only fallback still works with storage disabled. */}}
function heard(key:string){const value=read(key);return Array.isArray(value)?value.filter(x=>typeof x==='string').slice(-250):[];}
function playbackErrorMessage(error:unknown,role:Role){
 const message=String(error instanceof Error?error.message:error||'');
 if(/ExpoSpeech|DRIVE_SPEECH_REBUILD_REQUIRED|rebuilt Drive development app/i.test(message))return role==='DRIVER'?'Voice needs a rebuilt Drive Driver development app. Rebuild the Driver app, then open Drive again.':'Voice needs a rebuilt Drive development app. Rebuild the Rider app, then open Drive again.';
 if(/blocked|gesture|NotAllowed/i.test(message))return 'Audio is blocked. Tap Test sound again and check your device sound settings.';
 return 'Audio could not finish. Check your media volume and voice settings, then tap Test sound.';
}

export function DriveAnnouncementsProvider({role,accountId,children}:{role:Role;accountId:string|null;children:ReactNode}){
 const scope='bazaara-drive-audio-v1:'+role+':'+(accountId||'signed-out'),prefsKey=scope+':preferences',heardKey=scope+':heard';
 const[preferences,setPrefs]=useState<AudioPreferences>({...DEFAULT_PREFERENCES}),[ready,setReady]=useState(false),[status,setStatus]=useState(''),[toast,setToast]=useState<{key:string;title:string;text:string;inlineOffer?:boolean}|null>(null);
 const [seasonalPreferences,setSeasonalPrefs]=useState<SeasonalAudioPreferences>(normalizeSeasonalAudio(null));
 const captionGate=useRef(createCaptionGate());
 const tripActive=useRef(true),interfaceBusy=useRef(true);
 const prefs=useRef(preferences),runtime=useRef<Runtime|null>(null),unlocked=useRef(false),scopeRef=useRef(scope);scopeRef.current=scope;
 useEffect(()=>{prefs.current=preferences;},[preferences]);
 useEffect(()=>{
  let disposed=false,unlocking=false,nativeActive=true;const loaded=normalizePreferences(read(prefsKey));prefs.current=loaded;setPrefs(loaded);setReady(false);setStatus('');setToast(null);captionGate.current.clear();setSeasonalPrefs(normalizeSeasonalAudio(read(scope+':seasonal-preferences')));tripActive.current=true;unlocked.current=isNative();
  const player=createBrowserPlayer({getPreferences:()=>prefs.current,...(isNative()?{nativeSpeak:(text:string,volume:number)=>nativeCall('announcementSpeak',{text,volume}),nativeStop:()=>nativeCall('announcementStop')}:{}),onStatus:message=>{if(!disposed)setStatus(message);}});
  const queue=new AnnouncementQueue(async(event,signal)=>{
   const previewEvent=preview.owns(event);
   if(disposed||!accountId&&!previewEvent||!nativeActive||document.visibilityState==='hidden'||event.valid&&!event.valid())return;
   if(previewEvent)return player.play(event,signal);
   const run=async()=>{
    if(!event.navigation&&heard(heardKey).includes(event.key))return;
    const played=await player.play(event,signal);
    if(played&&!signal.aborted&&!event.navigation)write(heardKey,[...heard(heardKey),event.key].slice(-250));
   };
   // Prevent simultaneous speech in two tabs; shared event keys also suppress a later replay.
   if(navigator.locks)return navigator.locks.request(scope,{ifAvailable:true},lock=>lock?run():Promise.resolve(false));return run();
  },{onError:error=>{if(!disposed)setStatus(playbackErrorMessage(error,role));}});
  const preview=createPreviewAudio({enqueue:event=>queue.enqueue(event),revalidate:()=>queue.revalidate(),unlock:()=>unlocked.current?Promise.resolve(true):player.unlock(),onActive:()=>visibility(),onUnlocked:ok=>{if(disposed)return;unlocked.current=ok;setStatus(ok?'':'Audio is blocked. Tap Test Lilly and check your media volume.');visibility();},onError:error=>{if(!disposed)setStatus(playbackErrorMessage(error,role).replace(/Test sound/g,'Test Lilly'));}});
  runtime.current={queue,player,preview,played:()=>heard(heardKey)};setReady(true);
  const visibility=()=>queue.setEnabled((Boolean(accountId)||preview.isActive())&&nativeActive&&unlocked.current&&document.visibilityState==='visible');
  const nativeVisibility=(event:Event)=>{nativeActive=(event as CustomEvent<{active:boolean}>).detail?.active===true;visibility();};
  const unlock=()=>{if(disposed||unlocked.current||unlocking||!accountId&&!preview.isActive()||!prefs.current.voice&&!prefs.current.sounds)return;unlocking=true;void player.unlock().then(ok=>{if(disposed)return;unlocked.current=ok;if(ok){setStatus('');visibility();}else setStatus('Tap Test sound to enable audio on this device.');}).finally(()=>{unlocking=false;});};
  const storage=(event:StorageEvent)=>{if(event.key===scope+':seasonal-preferences'){setSeasonalPrefs(normalizeSeasonalAudio(read(scope+':seasonal-preferences')));queue.clear();player.stop();}if(event.key===prefsKey){const next=normalizePreferences(read(prefsKey));prefs.current=next;setPrefs(next);queue.clear();player.stop();}};
  document.addEventListener('pointerdown',unlock,{capture:true});document.addEventListener('keydown',unlock,{capture:true});document.addEventListener('visibilitychange',visibility);window.addEventListener('bazaara-drive:audio-visibility',nativeVisibility);window.addEventListener('storage',storage);visibility();
  return()=>{disposed=true;preview.dispose();queue.clear();queue.setEnabled(false);player.dispose();runtime.current=null;document.removeEventListener('pointerdown',unlock,true);document.removeEventListener('keydown',unlock,true);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('bazaara-drive:audio-visibility',nativeVisibility);window.removeEventListener('storage',storage);};
 },[scope,accountId]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),6500);return()=>clearTimeout(timer);},[toast?.key]);
 const controls:Controls={preferences,ready,status,seasonalPreferences,
  setSeasonalPreferences:change=>{const next=normalizeSeasonalAudio({...seasonalPreferences,...change});setSeasonalPrefs(next);write(scope+':seasonal-preferences',next);runtime.current?.queue.clear();runtime.current?.player.stop();},
  interfaceBusy:busy=>{interfaceBusy.current=busy;runtime.current?.queue.revalidate();},
  tripActivity:active=>{tripActive.current=active;runtime.current?.queue.revalidate();},isTripActive:()=>tripActive.current||interfaceBusy.current,
  preview:{begin:()=>runtime.current?.preview.begin(),stop:()=>runtime.current?.preview.stop(),update:(stage,progress)=>runtime.current?.preview.update(stage,progress),test:id=>runtime.current?.preview.test(id)},
  setPreferences:change=>{const next=normalizePreferences({...prefs.current,...change});prefs.current=next;setPrefs(next);write(prefsKey,next);runtime.current?.queue.clear();runtime.current?.player.stop();},
  seen:()=>runtime.current?.played()??heard(heardKey),
  revalidate:()=>runtime.current?.queue.revalidate(),
  enqueue:event=>{if(!ready||!accountId||scopeRef.current!==scope||document.visibilityState==='hidden'||window.__DRIVE_FOREGROUND__===false||event.valid&&!event.valid())return;const caption=captionGate.current.accept(event);if(caption)setToast(role==='DRIVER'&&event.category==='request'?{...caption,text:'',inlineOffer:true}:caption);runtime.current?.queue.enqueue(event);},
  navigation:text=>{if(!ready||!accountId||!prefs.current.voice||typeof text!=='string'||!text.trim()||text.length>300)return;runtime.current?.queue.enqueue({id:'navigation',key:'nav:'+text+':'+Date.now(),text,title:'Navigation',cue:'',priority:10,category:'navigation',navigation:true,expiresAt:Date.now()+12000});},
  test:()=>{const value=runtime.current;if(!value||!accountId)return;value.queue.clear();void value.player.unlock().then(ok=>{if(runtime.current!==value)return;unlocked.current=ok;if(!ok){setStatus('Audio is blocked. Check your browser or device sound settings.');return;}setStatus('');value.queue.setEnabled(document.visibilityState==='visible');value.queue.enqueue({...CATALOG['system.test']!,id:'system.test',key:'test:'+Date.now(),expiresAt:Date.now()+30000});});},
 };
 return <Context.Provider value={controls}>{children}{toast&&<aside data-inline-offer={toast.inlineOffer ? 'true' : undefined} className="d-audio-toast" role="status" aria-live="polite"><span><strong>{toast.title}</strong>{toast.text&&<small>{toast.text}</small>}</span><button type="button" aria-label="Dismiss announcement" onClick={()=>setToast(null)}>×</button></aside>}</Context.Provider>;
}

export function useDriveAnnouncements(){const value=useContext(Context);if(!value)throw new Error('Drive announcements provider is missing.');return value;}
type Snapshot={signed:boolean;detail:Detail|null;receipt:Receipt|null;live?:any;offer?:any;point?:any;settings:Settings|null;pinShown?:boolean};
export function useRideAnnouncements(role:Role,snapshot:Snapshot){
 const controls=useDriveAnnouncements(),latest=useRef(snapshot),tracker=useRef<ReturnType<typeof createTracker>|null>(null),clock=useRef({server:0,received:0}),enqueue=useRef(controls.enqueue);latest.current=snapshot;enqueue.current=controls.enqueue;
 useEffect(()=>{const value=Date.parse(snapshot.live?.serverTime||'');if(Number.isFinite(value))clock.current={server:value,received:Date.now()};},[snapshot.live?.serverTime]);
 function observe(value:Snapshot){
  if(!controls.ready||!value.signed)return;
  controls.tripActivity(Boolean(value.offer||value.detail?.ride&&!['COMPLETED','CANCELLED','CUSTOMER_CANCELLED','DRIVER_CANCELLED','CUSTOMER_NO_SHOW','DRIVER_NO_SHOW'].includes(value.detail.ride.status)));
  if(!tracker.current)tracker.current=createTracker({role,seen:controls.seen()});
  const own=tracker.current,now=clock.current.server?clock.current.server+Date.now()-clock.current.received:Date.now();
  const detail=value.detail?{...value.detail,waitingAuthorizedMinor:value.live?.ride?.id===value.detail.ride.id?value.live.waitingAuthorizedMinor:undefined,matchingStatus:value.live?.ride?.id===value.detail.ride.id?value.live.matchingStatus:undefined}:null;
  const events=own.update({detail,receipt:value.receipt,offer:value.offer,point:value.point??value.live?.location,now,settings:value.settings??{},pinShown:value.pinShown});
  controls.revalidate();
  for(const event of events){const duration=event.expiresAt-now;enqueue.current({...event,expiresAt:Date.now()+duration,valid:()=>{const current=latest.current,preferences=current.settings;return current.signed&&(event.category!=='request'||preferences?.rideRequests!==false)&&(event.category!=='earnings'||preferences?.earningsUpdates!==false)&&(!/one_minute|waiting_charges|waiting_authorization/.test(event.id)||preferences?.waitingAlerts!==false)&&own.relevant(event,clock.current.server?clock.current.server+Date.now()-clock.current.received:Date.now());}});}
 }
 useEffect(()=>{observe(snapshot);},[snapshot.detail,snapshot.receipt,snapshot.live,snapshot.offer,snapshot.point,snapshot.settings,snapshot.pinShown,controls.ready]);
 useEffect(()=>{const timer=setInterval(()=>observe(latest.current),1000);return()=>clearInterval(timer);},[controls.ready]);
 return {confirmedCancellation:(ride:Detail['ride'])=>{if(latest.current.detail)observe({...latest.current,detail:{...latest.current.detail,ride},receipt:null});}};
}

export function AnnouncementSettings(){
 const audio=useDriveAnnouncements(),p=audio.preferences,season=audio.seasonalPreferences;
 return <Group title="Trip sounds & voice"><Toggle title="Voice announcements" subtitle="Spoken ride updates on this device" checked={p.voice} onChange={()=>audio.setPreferences({voice:!p.voice})}/><Toggle title="Notification sounds" subtitle="Short sounds for ride events" checked={p.sounds} onChange={()=>audio.setPreferences({sounds:!p.sounds})}/><Toggle title="Seasonal Lilly greetings" subtitle="Approved recordings outside active bookings and trips" checked={season.voice} onChange={()=>audio.setSeasonalPreferences({voice:!season.voice})}/><Toggle title="Seasonal sound effects" subtitle="Optional approved effects outside bookings and trips" checked={season.effects} onChange={()=>audio.setSeasonalPreferences({effects:!season.effects})}/><Toggle title="Halloween scary effects" subtitle="Consent for approved stationary previews; never routine ride alerts" checked={season.scary} disabled={!season.effects} onChange={()=>audio.setSeasonalPreferences({scary:!season.scary})}/><label className="d-audio-volume">Announcement volume <span>{Math.round(p.volume*100)}%</span><input aria-label="Announcement volume" type="range" min="0" max="100" step="5" value={Math.round(p.volume*100)} onChange={event=>audio.setPreferences({volume:Number(event.target.value)/100})}/></label><div className="d-audio-test"><Button secondary disabled={!audio.ready||!p.voice&&!p.sounds||p.volume===0} onClick={audio.test}>Test sound</Button><p>Announcements use an artificial voice. Verified Lilly recordings play first; device speech is clearly identified when used as fallback. These controls apply to this account on this device.</p>{audio.status&&<small role="status">{audio.status}</small>}</div></Group>;
}
