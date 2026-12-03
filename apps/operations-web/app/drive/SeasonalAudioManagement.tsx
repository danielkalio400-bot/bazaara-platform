'use client';
import styles from './seasonal-management.module.css';
import {useEffect,useRef,useState} from 'react';
import {DRIVE_CELEBRATIONS,DRIVE_SEASONAL_PRESENTATION,type DriveCelebration} from '@bazaara/contracts';
import {createApiClient} from '../../lib/operations-api';
import {seasonalRecordingBlob} from '../../../../packages/drive-ui/src/announcements/seasonal.mjs';
const api=createApiClient({baseUrl:'http://operations.invalid'}),path='/v1/admin/drive/seasonal-audio';
type Recording={id:string;event:DriveCelebration;kind:'GREETING'|'EFFECT';text:string;audience:string;sha256:string;state:string;version:number;durationMs:number;playbackPolicy?:{usage:string;scary:boolean;nightOnly:boolean;startHour?:number;endHour?:number}|null};
export default function SeasonalAudioManagement(){
 const [market,setMarket]=useState('NG'),[event,setEvent]=useState<DriveCelebration>('halloween'),[rows,setRows]=useState<Recording[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[preview,setPreview]=useState<{id:string;url:string}|null>(null),[heard,setHeard]=useState('');
 const generation=useRef(0),alive=useRef(true),running=useRef(false),requests=useRef(new Map<string,string>());
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;};},[]);
 useEffect(()=>{setRows([]);setPreview(null);setHeard('');generation.current++;},[market,event]);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
 async function post(url:string,body:unknown){const identity=url+JSON.stringify(body);let key=requests.current.get(identity);if(!key){key=crypto.randomUUID();requests.current.set(identity,key);}await api.post(url,body,{idempotencyKey:key,maxRetries:0});requests.current.delete(identity);}
 async function run(task:()=>Promise<void>){if(running.current)return;running.current=true;setBusy(true);setError('');setMessage('');try{await task();}catch(cause){if(alive.current)setError(cause instanceof Error?cause.message:'Seasonal recording unavailable.');}finally{running.current=false;if(alive.current)setBusy(false);}}
 async function load(){const request=generation.current,result=await api.get<{recordings:Recording[]}>(path,{query:{market,event},cache:'no-store'});if(alive.current&&request===generation.current)setRows(result.recordings);}
 async function listen(row:Recording){const request=generation.current,result=await api.get<{data:string;sha256:string}>(path+'/'+row.id+'/preview',{cache:'no-store'}),blob=await seasonalRecordingBlob({...result,kind:row.kind,event:row.event});if(alive.current&&request===generation.current){setHeard('');setPreview({id:row.id,url:URL.createObjectURL(blob)});}}
 async function importReviewPack(file:File){
  if(market!=='NG')throw Error('This recovered review pack is for Nigeria. Ghana performances require separate review.');
  if(file.size>25*1024*1024)throw Error('Review pack exceeds 25 MB.');
  const pack=JSON.parse(await file.text());
  if(pack.format!=='bazaara-seasonal-audio-review-v1'||pack.provider!=='elevenlabs'||pack.state!=='UNAPPROVED_REVIEW_RECORDINGS'||pack.voiceId!=='pFZP5JQG7iQjIQuC4Bku'||!Array.isArray(pack.recordings)||pack.recordings.length!==24||new Set(pack.recordings.map((r:any)=>r.event)).size!==24)throw Error('Unexpected review pack.');
  for(const row of pack.recordings){if(!DRIVE_CELEBRATIONS.includes(row.event)||typeof row.text!=='string'||!row.text.trim()||row.text.length>400)throw Error('Invalid event or transcript.');await seasonalRecordingBlob({...row,kind:'GREETING'});}
  let count=0;
  for(const row of pack.recordings){
   if(!alive.current)break;
   const body={market,event:row.event,audience:'BOTH',kind:'GREETING',language:'en-NG',text:row.text,voiceName:'Lilly',data:row.data,playbackPolicy:{usage:'GREETING',scary:false,nightOnly:false},rightsConfirmed:true,reason:'Recovered ElevenLabs review pack; requires independent listening and transcript approval.'};
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)))),b=>b.toString(16).padStart(2,'0')).join('');
   const key=digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-a'+digest.slice(17,20)+'-'+digest.slice(20,32);
   await api.post(path,body,{idempotencyKey:key,maxRetries:0});count++;if(alive.current)setMessage(`Imported ${count}/24 drafts. None is approved or active.`);
  }
  if(alive.current)await load();
 }
 return <section className={styles.root} aria-labelledby="drive-seasonal-audio-heading"><h2 id="drive-seasonal-audio-heading">Lilly and seasonal audio</h2>
  <p>Existing trip announcements remain separate. Seasonal recordings require an approved regional schedule and account/device sound consent, outside active bookings and trips. Drivers must be offline. Halloween scary effects never play automatically for drivers.</p>
  <label>Market <select disabled={busy} value={market} onChange={e=>setMarket(e.target.value)}><option value="NG">Nigeria</option><option value="GH">Ghana</option></select></label>
  <label>Celebration <select disabled={busy} value={event} onChange={e=>setEvent(e.target.value as DriveCelebration)}>{DRIVE_CELEBRATIONS.map(id=><option key={id} value={id}>{DRIVE_SEASONAL_PRESENTATION[id].label}</option>)}</select></label>
  <button disabled={busy} onClick={()=>void run(load)}>Load recordings</button>
  <details><summary>Import the recovered 24-recording Lilly review pack</summary><p>Creates drafts only. Each recording requires a different authorized reviewer to listen and approve. Re-importing the same pack reuses its command keys.</p><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget),file=data.get('reviewPack');if(file instanceof File)void run(()=>importReviewPack(file));}}><fieldset disabled={busy}><label>Review JSON pack <input type="file" name="reviewPack" accept="application/json,.json" required/></label><label className={styles.check}><input type="checkbox" required/> I have checked the source voice, transcripts and recording rights.</label><button>Import 24 drafts</button></fieldset></form></details>
  <details><summary>Upload a recording for review</summary><form onSubmit={e=>{
   e.preventDefault();const form=e.currentTarget,data=new FormData(form),file=data.get('file');void run(async()=>{
    if(!(file instanceof File)||!file.size||file.size>2097152)throw Error('Choose a PCM WAV up to 2 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let offset=0;offset<bytes.length;offset+=16384)binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
    const kind=String(data.get('kind')),usage=String(data.get('usage')),nightOnly=data.get('nightOnly')==='on';await post(path,{market,event,audience:String(data.get('audience')),kind,playbackPolicy:{usage:usage==='AUTO'?(kind==='GREETING'?'GREETING':'NOTIFICATION'):usage,scary:data.get('scary')==='on',nightOnly,...(nightOnly?{startHour:Number(data.get('startHour')),endHour:Number(data.get('endHour'))}:{})},language:market==='NG'?'en-NG':'en-GH',text:String(data.get('text')).trim(),voiceName:kind==='GREETING'?'Lilly':'Original effect',data:btoa(binary),rightsConfirmed:data.get('rights')==='on',reason:String(data.get('reason'))});form.reset();await load();setMessage('Draft uploaded. A different authorized reviewer must listen and approve before playback.');
   });
  }}><fieldset disabled={busy}>
   <label>Kind <select name="kind"><option value="GREETING">Lilly greeting</option><option value="EFFECT">Original seasonal effect</option></select></label>
   <label>Playback context <select name="usage"><option value="AUTO">Opted-in greeting or gentle notification</option><option value="PREVIEW">Manual preview only</option><option value="OPENING">Cold-start accent only</option><option value="GAME">In-game effect only</option></select></label>
   <label className={styles.check}><input type="checkbox" name="scary"/> Contains startling Halloween effects (manual night preview only)</label>
   <label className={styles.check}><input type="checkbox" name="nightOnly"/> Restrict to explicitly reviewed local hours</label>
   <label>Local start hour (0–23)<input type="number" name="startHour" min="0" max="23"/></label><label>Local end hour, exclusive (0–23)<input type="number" name="endHour" min="0" max="23"/></label>
   <p>No Halloween night window or November 1 extension is assumed. A window never extends the approved celebration schedule.</p>
   <label>Audience <select name="audience"><option value="BOTH">Rider and Driver</option><option value="RIDER">Rider</option><option value="DRIVER">Driver</option></select></label>
   <label>Exact transcript (empty for effects)<textarea name="text" maxLength={400}/></label>
   <label>PCM WAV, 0.2–15 seconds <input name="file" type="file" accept=".wav,audio/wav" required/></label>
   <label className={styles.check}><input name="rights" type="checkbox" required/> I confirm recording rights and the approved Lilly voice/transcript for greetings.</label>
   <label>Reason <input name="reason" required minLength={10} maxLength={500}/></label><button>Upload draft</button>
  </fieldset></form></details>
  {preview&&<audio key={preview.id} src={preview.url} controls onEnded={()=>setHeard(preview.id)} aria-label="Seasonal recording preview"/>}
  {rows.map(row=><article key={row.id}><h3>{row.kind==='GREETING'?'Lilly greeting':'Seasonal effect'} · {row.audience}</h3><p>{row.state} · version {row.version} · {(row.durationMs/1000).toFixed(1)} seconds</p><p>{row.text}</p><p>{row.playbackPolicy?row.playbackPolicy.usage+(row.playbackPolicy.scary?' · startling':'')+(row.playbackPolicy.nightOnly?` · local ${row.playbackPolicy.startHour}:00–${row.playbackPolicy.endHour}:00`:''):'Legacy classification; unclassified Halloween effects stay silent.'}</p><button disabled={busy} onClick={()=>void run(()=>listen(row))}>Preview recording</button>
   {row.state!=='WITHDRAWN'&&<form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void run(async()=>{await post(path+'/'+row.id+'/decision',{version:row.version,decision:row.state==='DRAFT'?'APPROVED':'WITHDRAWN',listened:heard===row.id,reason:String(form.get('reason'))});await load();setMessage(row.state==='DRAFT'?'Recording approved for the automatic schedule.':'Recording withdrawn; connected apps reconcile within 30 seconds.');});}}><label>Decision reason <input name="reason" required minLength={10} maxLength={500}/></label><label className={styles.check}><input type="checkbox" required={row.state==='DRAFT'} disabled={heard!==row.id}/> I listened to the complete preview and reviewed its transcript/audience.</label><button disabled={busy||row.state==='DRAFT'&&heard!==row.id}>{row.state==='DRAFT'?'Approve recording':'Withdraw recording'}</button></form>}
  </article>)}
  {busy&&<p role="status">Processing seasonal audio…</p>}{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
