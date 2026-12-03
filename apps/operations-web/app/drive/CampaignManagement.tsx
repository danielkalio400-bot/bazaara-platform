"use client";
import {driveRegionalInstant,type DriveSeasonalMarket,DRIVE_SEASONAL_ZONES} from '@bazaara/contracts';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {DRIVE_CELEBRATIONS,DRIVE_SEASONAL_PRESENTATION,DRIVE_SEASONAL_ART_VERSION,driveSeasonalSurfaceURL,type DriveCelebration} from '@bazaara/contracts';
import {createApiClient} from '../../lib/operations-api';
const api=createApiClient({baseUrl:'http://operations.invalid'});
const base='/v1/admin/drive/campaigns';
type Campaign={event:DriveCelebration;kind:string;deliveryPolicy?:{language:string;quietHours:{start:number;end:number}|null;minimumGapMinutes:number;maximumPerDay:number};id:string;title:string;body:string;terms:string;state:string;version:number;startsAt:string;endsAt:string;audience:string;_count:{deliveries:number}};
export default function CampaignManagement(){
 const [areas,setAreas]=useState<{id:string;name:string;city:string;enabled:boolean}[]>([]);
 const [preview,setPreview]=useState<Campaign|null>(null);
 const [engagement,setEngagement]=useState<Record<string,{views:number;dismissals:number;clicks:number;deliveries?:{channel:string;status:string;_count:{_all:number}}[]}>>({});
 const [market,setMarket]=useState('NG'),[rows,setRows]=useState<Campaign[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const areaGeneration=useRef(0);
 const keys=useRef(new Map<string,string>()),running=useRef(false),generation=useRef(0),alive=useRef(true);
 async function load(){const request=++generation.current;const result=await api.get<{campaigns:Campaign[]}>(base,{query:{market},cache:'no-store'});if(alive.current&&generation.current===request)setRows(result.campaigns);}
 useEffect(()=>{alive.current=true;const areaRequest=++areaGeneration.current;setRows([]);setAreas([]);setPreview(null);setEngagement({});void api.get<{areas:{id:string;name:string;city:string;enabled:boolean}[]}>('/v1/admin/drive/service-areas',{query:{market},cache:'no-store'}).then(value=>{if(alive.current&&areaGeneration.current===areaRequest)setAreas(value.areas.filter(area=>area.enabled));}).catch(()=>{});void load().catch(cause=>{if(alive.current)setError(String(cause));});return()=>{alive.current=false;generation.current++;};},[market]);
 async function write(path:string,body:unknown){
  if(running.current)return;running.current=true;setBusy(true);setError('');setNotice('');
  try{const identity=path+JSON.stringify(body);let key=keys.current.get(identity);if(!key){key=crypto.randomUUID();keys.current.set(identity,key);}await api.post(base+path,body,{idempotencyKey:key,maxRetries:0});keys.current.delete(identity);await load();setNotice('Campaign action saved and audited.');}
  catch(cause){setError(cause instanceof Error?cause.message:'Could not save the campaign.');}finally{running.current=false;setBusy(false);}
 }
 function create(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const form=new FormData(event.currentTarget),text=(key:string)=>String(form.get(key)??'').trim();
  try{if(Boolean(text('quietStart'))!==Boolean(text('quietEnd')))throw Error('Complete both quiet-hour fields.');void write('',{market,event:text('event'),audience:text('audience'),kind:text('kind'),title:text('title'),body:text('body'),terms:text('terms'),websitePath:text('websitePath'),startsAt:driveRegionalInstant(text('startsAt'),market as DriveSeasonalMarket),endsAt:driveRegionalInstant(text('endsAt'),market as DriveSeasonalMarket),reason:text('reason'),deliveryPolicy:{serviceAreaIds:form.getAll('serviceAreaIds').map(String),language:text('language'),quietHours:text('quietStart')===''&&text('quietEnd')===''?null:{start:Number(text('quietStart')),end:Number(text('quietEnd'))},minimumGapMinutes:Number(text('minimumGapMinutes')),maximumPerDay:Number(text('maximumPerDay')),artworkVersion:DRIVE_SEASONAL_ART_VERSION}});}
  catch(cause){setError(cause instanceof Error?cause.message:'Choose valid campaign start and end dates.');}
 }
 return <section aria-label="Seasonal campaign management">
  <h2>Campaigns and notifications</h2><p>Prepare, independently approve, schedule and withdraw greetings or funded offers. Delivery respects opt-in and suppresses active trips.</p>
  <label>Market<select disabled={busy} value={market} onChange={event=>setMarket(event.target.value)}><option>NG</option><option>GH</option></select></label>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <details><summary>Create a draft campaign</summary><form onSubmit={create}>
   <fieldset disabled={busy}>
    <label>Celebration<select name="event">{DRIVE_CELEBRATIONS.map(event=><option key={event} value={event}>{DRIVE_SEASONAL_PRESENTATION[event].label}</option>)}</select></label>
    <label>Audience<select name="audience"><option>RIDER</option><option>DRIVER</option><option>BOTH</option></select></label>
    <label>Kind<select name="kind"><option>GREETING</option><option>PROMOTION</option><option>GAME</option><option>PROGRAMME</option></select></label>
    <label>Title<input name="title" required minLength={3} maxLength={120}/></label>
    <label>Message<textarea name="body" required minLength={10} maxLength={500}/></label>
    <label>Full approved terms<textarea name="terms" required minLength={10} maxLength={5000}/></label>
    <label>Public website destination<select name="websitePath">{['/riders','/drivers','/download','/achievements','/help'].map(path=><option key={path}>{path}</option>)}</select></label>
    <label>Start ({DRIVE_SEASONAL_ZONES[market as DriveSeasonalMarket]})<input name="startsAt" type="datetime-local" required/></label><label>End ({DRIVE_SEASONAL_ZONES[market as DriveSeasonalMarket]})<input name="endsAt" type="datetime-local" required/></label>
    <label>Message language<input name="language" required defaultValue={market==='NG'?'en-NG':'en-GH'} key={market}/></label>
    <p>Language must match the recipient's app setting. Prepare a separate reviewed campaign for each translation. Choose reviewed areas below, or leave all unselected to target the selected country.</p>
    <fieldset><legend>Service areas</legend>{areas.map(area=><label key={area.id}><input type="checkbox" name="serviceAreaIds" value={area.id}/>{area.name} · {area.city}</label>)}<p>Scoped Rider campaigns appear only with a selected pickup in a matching area. Rider phone push is withheld because no background location is collected for advertising. Driver push requires a fresh, accurate location already supplied for Drive.</p></fieldset>
    <label>Quiet hours start (local hour 0–23)<input name="quietStart" type="number" min={0} max={23}/></label>
    <label>Quiet hours end (local hour 0–23)<input name="quietEnd" type="number" min={0} max={23}/></label>
    <p>Leave both hours blank only if the reviewer explicitly approves no quiet window.</p>
    <label>Minimum minutes between campaigns<input name="minimumGapMinutes" type="number" required min={0} max={10080} defaultValue={60}/></label>
    <label>Maximum campaigns per recipient per local day<input name="maximumPerDay" type="number" required min={1} max={10} defaultValue={1}/></label>
    <p>These proposed delivery limits need independent approval. Each campaign is displayed and queued at most once per role; no automatic reminders.</p>
    <label>Approval reference and reason<input name="reason" required minLength={10}/></label>
    <button>Save unpublished draft</button>
   </fieldset>
  </form></details>
  {preview&&<section aria-label="Campaign surface previews" className="ops-card">
    <h3>Unpublished preview · {preview.title}</h3>
    <p>{preview.kind} · {preview.deliveryPolicy?.language??'Legacy language scope'} · {preview.audience} · {market} · version {preview.version}</p>
    <p>Local schedule: {new Date(preview.startsAt).toLocaleString('en',{timeZone:DRIVE_SEASONAL_ZONES[market as DriveSeasonalMarket]})} — {new Date(preview.endsAt).toLocaleString('en',{timeZone:DRIVE_SEASONAL_ZONES[market as DriveSeasonalMarket]})}</p>
    {['Phone push','Dismissible in-app update','Persistent inbox entry'].map(surface=><article key={surface} style={{border:'1px solid currentColor',borderRadius:12,padding:16,marginBlock:12}}><h4>{surface}</h4>{surface!=='Phone push'&&<div style={{backgroundImage:driveSeasonalSurfaceURL(preview.event),backgroundPosition:'right',backgroundRepeat:'no-repeat',minHeight:80}} aria-hidden="true"/>}<strong>{preview.title}</strong><p>{preview.body}</p><p>Read published terms</p></article>)}
    <details open><summary>Full terms</summary><p style={{whiteSpace:'pre-wrap'}}>{preview.terms}</p></details>
    <p>This preview sends nothing, plays no audio and authorizes no payment. Push appearance depends on the operating system. Confirm commercial terms and availability separately.</p>
    <button onClick={()=>setPreview(null)}>Close preview</button>
   </section>}
  {rows.map(row=><article key={row.id}><h3>{row.title}</h3><p>{row.state} · {row.audience} · version {row.version}</p><p>{row.body}</p>
   <details><summary>Published terms and schedule</summary><p style={{whiteSpace:'pre-wrap'}}>{row.terms}</p><p>{new Date(row.startsAt).toLocaleString()} — {new Date(row.endsAt).toLocaleString()}</p></details>
   <button disabled={busy} onClick={()=>{void api.get<{campaign:Campaign}>(base+'/'+row.id+'/preview',{cache:'no-store'}).then(value=>{if(alive.current)setPreview(value.campaign);}).catch(cause=>setError(String(cause)));}}>Preview all delivery surfaces</button>
   <button disabled={busy} onClick={()=>{void api.get<{views:number;dismissals:number;clicks:number;deliveries?:{channel:string;status:string;_count:{_all:number}}[]}>(base+'/'+row.id+'/engagement',{cache:'no-store'}).then(value=>{if(alive.current)setEngagement(old=>({...old,[row.id]:value}));}).catch(cause=>{if(alive.current)setError(cause instanceof Error?cause.message:'Engagement unavailable.');});}}>Load in-app engagement</button>
   {engagement[row.id]&&<p>{engagement[row.id]?.views} reported views · {engagement[row.id]?.dismissals} dismissals · {engagement[row.id]?.clicks} terms interactions. These are not confirmed bookings.</p>}
   {engagement[row.id]?.deliveries?.map(delivery=><p key={delivery.channel+delivery.status}>{delivery.channel} · {delivery.status}: {delivery._count._all}. SENT records provider acceptance, not proof the person saw the notification.</p>)}
   <p>{row._count.deliveries} recipient notifications queued. Push acceptance does not confirm handset delivery or that a person read it.</p>
   {row.state==='APPROVED'&&<form onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void write('/'+row.id+'/decision',{version:row.version,decision:'PAUSED',reason:String(form.get('reason'))});}}><label>Pause reason<input name="reason" required minLength={10}/></label><button disabled={busy}>Pause immediately</button></form>}
   {row.state!=='WITHDRAWN'&&<form onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void write('/'+row.id+'/decision',{version:row.version,decision:['DRAFT','PAUSED'].includes(row.state)?'APPROVED':'WITHDRAWN',previewed:form.get('previewed')==='on',reason:String(form.get('reason'))});}}>
    {['DRAFT','PAUSED'].includes(row.state)&&<label><input type="checkbox" name="previewed" required disabled={preview?.id!==row.id||preview.version!==row.version}/>I reviewed all three surfaces, audience, local hours, delivery limits and approved terms for this version.</label>}
    <label>Decision reason<input name="reason" required minLength={10}/></label><button disabled={busy}>{['DRAFT','PAUSED'].includes(row.state)?'Approve as independent reviewer':'Withdraw campaign'}</button>
   </form>}
  </article>)}
 </section>;
}
