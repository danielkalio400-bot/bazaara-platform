'use client';
import {DriveSkeleton} from './DriveSkeleton';

import WorkProfile from './WorkProfile';
import ConnectedCalendar from './ConnectedCalendar';
import WebsiteLegal from './WebsiteLegal';
import {TripRating} from './Profile';
import {requestTripSupport} from './support-links';
import {useEffect,useRef,useState} from 'react';
import {api,errorText,isNative} from './client';
import {money,shortPlace,type Detail,type Receipt,type Role,type Point,type Settings} from './model';
import {Button,Icon,Notice} from './ui';
import {AccountRow} from './account-ui';
import {csvDocument,exportRecords,driverHref,logisticsHref,openDriver,openLogistics,planDestination} from './account-data';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../platform-sync/src/react";
import {driveSyncOptions} from './client';



type Props={page:string;role:Role;settings:Settings|null;save:(changes:Partial<Settings>)=>Promise<void>;onPlanRide:()=>void};
export default function AccountPages({page,role,settings,save,onPlanRide}:Props){
const __bzEffectGuard1=useSyncGuard();

const __bzEffectGuard0=useSyncGuard();

 const [earnLinks,setEarnLinks]=useState<Record<string,string|null>>({});useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
if(page!=='earn')return;let stop=false;void api<{links:Record<string,string|null>}>('/v1/drive/website-links').then(value=>{if(!stop)((value:Parameters<typeof setEarnLinks>[0])=>__bzEffectCurrent0()?setEarnLinks(value):undefined)(value.links);}).catch(()=>{});return()=>{stop=true;};},[page],["support","account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard1();__bzEffectGuard0();setEarnLinks({});setRows([]);setLoading(false);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setAttempt(0);setNative(false);}});
 const [rows,setRows]=useState<Detail[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[attempt,setAttempt]=useState(0),[native,setNative]=useState(false);
 const [company,setCompany]=useState(settings?.workProfile?.companyName??''),[email,setEmail]=useState(settings?.workProfile?.workEmail??''),[busy,setBusy]=useState(false),[month,setMonth]=useState('');

 const alive=useRef(true),calendarVersion=useRef(0);
 useEffect(()=>{alive.current=true;setNative(isNative());return()=>{alive.current=false;calendarVersion.current++;};},[]);
 useSyncEffect(()=>{
const __bzEffectCurrent1=__bzEffectGuard1();

  if(!['work','history'].includes(page))return;
  let stop=false;((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(true);((value:Parameters<typeof setError>[0])=>__bzEffectCurrent1()?setError(value):undefined)('');
  void api<{rides:Detail[]}>('/v1/drive/account/history?role='+role+(role==='RIDER'&&page==='work'?'&purpose=WORK':'')).then(value=>{if(!stop)((value:Parameters<typeof setRows>[0])=>__bzEffectCurrent1()?setRows(value):undefined)(value.rides);}).catch(cause=>{if(!stop)((value:Parameters<typeof setError>[0])=>__bzEffectCurrent1()?setError(value):undefined)(errorText(cause));}).finally(()=>{if(!stop)((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(false);});
  return()=>{stop=true;};
 },[page,role,attempt],["support","account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard1();__bzEffectGuard0();setEarnLinks({});setRows([]);setLoading(false);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setAttempt(0);setNative(false);}});
 async function perform(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');setNotice('');try{await fn();}catch(cause){if(alive.current)setError(errorText(cause));}finally{if(alive.current)setBusy(false);}}
 const visible=month?rows.filter(row=>{const d=new Date(row.ride.createdAt);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')===month;}):rows;
 async function records(){
  const table:unknown[][]=[['Company','Work email','Ride reference','Date','Status','Pickup','Destination','Booked fare','Currency']];
  for(const row of visible)table.push([settings?.workProfile?.companyName??'',settings?.workProfile?.workEmail??'',row.ride.id,row.ride.createdAt,row.ride.status,row.pickup.label,row.dropoff.label,(row.pricing.totalMinor/100).toFixed(2),row.pricing.currency]);
  await exportRecords(csvDocument(table),'Bazaara-Drive-records-'+(month||'recent')+'.csv');if(alive.current)setNotice(native?'Ride records are ready to share.':'Ride records downloaded.');
 }
 const messages=<>{error&&<Notice error>{error}</Notice>}{notice&&<Notice>{notice}</Notice>}</>;
 if(page==='work'||page==='history')return <>
  {messages}
  {page==='work'&&<WorkProfile settings={settings} save={save} trips={rows.filter(row=>row.ride.status==='COMPLETED').length} bookedTotal={money(rows.filter(row=>row.ride.status==='COMPLETED').reduce((sum,row)=>sum+row.pricing.totalMinor,0))}/>}
  <div className="d-form"><label>Filter by month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>{month&&<Button secondary onClick={()=>setMonth('')}>Show all recent rides</Button>}</div>
  {loading?<DriveSkeleton label="Loading ride records" shape="vehicle"/>:error?<Button secondary onClick={()=>setAttempt(value=>value+1)}>Retry ride records</Button>:visible.length?<><div className="da-card">{visible.map(row=><RideRecord key={row.ride.id} detail={row}/>)}</div><Button secondary disabled={busy} onClick={()=>void perform(records)}>{native?'Share ride records':'Download ride records'}</Button><p className="da-help-text">Shows up to 100 recent completed or cancelled rides. Exported fares are booked amounts; open a receipt for the final settlement.</p></>:<div className="da-empty"><Icon name="trip"/><h2>No ride records yet</h2><p>{month?'No rides match this month.':'Completed and cancelled rides will appear here.'}</p></div>}
 </>;
 if(page==='calendar')return <ConnectedCalendar onPlanRide={onPlanRide}/>;
 if(page==='earn')return <>{messages}<p className="da-intro">Earn according to your own schedule with Bazaara.</p><div className="da-card">{[{id:'driver',title:'Become a Bazaara driver',text:'Drive passengers and manage your earnings',icon:'car',href:earnLinks.driver||driverHref(),open:openDriver},{id:'logistics',title:'Become a Logistics courier',text:'Deliver packages with Bazaara Logistics',icon:'package',href:earnLinks.logistics||logisticsHref(),open:openLogistics}].map(item=><a key={item.id} href={item.href} className="da-row" target="_blank" rel="noopener noreferrer" onClick={e=>{if(isNative()){e.preventDefault();void perform(async()=>{await item.open();});}}}><Icon name={item.icon}/><span className="da-row-copy"><strong>{item.title}</strong><small>{item.text}</small></span><Icon name="chevron"/></a>)}</div><p className="da-help-text">On your phone, Drive opens the installed app where available, then the configured download website. In a browser, these links open the configured registration or download website.</p></>;
 if(page==='legal')return <WebsiteLegal role={role}/>;
 return null;
}
function RideRecord({detail}:{detail:Detail}){
const __bzEffectGuard2=useSyncGuard();

 const [receipt,setReceipt]=useState<Receipt|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[open,setOpen]=useState(false),[attempt,setAttempt]=useState(0);
 useSyncEffect(()=>{
const __bzEffectCurrent2=__bzEffectGuard2();
if(!open||receipt)return;let stop=false;((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent2()?setLoading(value):undefined)(true);((value:Parameters<typeof setError>[0])=>__bzEffectCurrent2()?setError(value):undefined)('');void api<Receipt>('/v1/drive/rides/'+detail.ride.id+'/receipt').then(value=>{if(!stop)((value:Parameters<typeof setReceipt>[0])=>__bzEffectCurrent2()?setReceipt(value):undefined)(value);}).catch(cause=>{if(!stop)((value:Parameters<typeof setError>[0])=>__bzEffectCurrent2()?setError(value):undefined)(errorText(cause));}).finally(()=>{if(!stop)((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent2()?setLoading(value):undefined)(false);});return()=>{stop=true;};},[open,receipt,detail.ride.id,attempt],["support","account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard2();setReceipt(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setLoading(false);setAttempt(0);}});
 return <details className="da-record" onToggle={event=>setOpen(event.currentTarget.open)}><summary><span><strong>{shortPlace(detail.dropoff.label)}</strong><small>{new Date(detail.ride.createdAt).toLocaleDateString('en-NG')} · {detail.ride.status.replaceAll('_',' ')}</small></span><span><strong>{money(detail.pricing.totalMinor,detail.pricing.currency)}</strong><small>Booked fare</small></span></summary><dl><dt>Pickup</dt><dd>{detail.pickup.label}</dd><dt>Destination</dt><dd>{detail.dropoff.label}</dd><dt>Ride reference</dt><dd>{detail.ride.id}</dd></dl>{loading&&<DriveSkeleton label="Loading receipt" rows={1}/>}{error&&<><Notice error>{error}</Notice><Button secondary onClick={()=>setAttempt(value=>value+1)}>Retry receipt</Button></>}{receipt&&<dl><dt>Fare status</dt><dd>{receipt.fare?.status?.replaceAll('_',' ')??receipt.ride.status}</dd><dt>Waiting</dt><dd>{money(receipt.waitingMinor,receipt.pricing.currency)}</dd><dt>Support reference</dt><dd>{receipt.supportReference}</dd>{receipt.ledgerReferences.map((entry,index)=><div key={index} style={{display:'contents'}}><dt>Payment reference</dt><dd>{entry.reference}</dd></div>)}</dl>}{detail.ride.status==='COMPLETED'&&open&&<TripRating rideId={detail.ride.id}/>}<Button secondary onClick={()=>requestTripSupport(detail.ride.id)}>Get help with this trip</Button></details>;
}
/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
