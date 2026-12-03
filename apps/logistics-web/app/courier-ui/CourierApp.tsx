'use client';
import {useEffect, useRef, useState, type FormEvent} from 'react';
import {cash, foodJob, parcelJob, human, navigation, nextAction, type Food, type Parcel, type Point, type Job, type Summary} from './model';
import './courier.css';
import {useSyncReload} from '../../../../packages/platform-sync/src/react';

type Tab='Home'|'Earnings'|'Support'|'Profile';
type User={displayName:string|null;verificationLevel:string};
type Case={id:string;category:string;subject:string;status:string;lastActivityAt:string;messages?:{id:string;body:string;createdAt:string;author?:{displayName:string|null}}[]};
type Wallet={availableMinor:number;currency:string};
type Activity={id:string;description:string;amountMinor:number;currency:string;direction:string;createdAt:string;kind:string};
type Data={active:Job[];history:Job[];summary:Summary|null;wallet:Wallet|null;activity:Activity[]|null;cases:Case[]|null;authorized:boolean;warnings:string[]};
const initial:Data={active:[],history:[],summary:null,wallet:null,activity:null,cases:null,authorized:false,warnings:[]};
class Failure extends Error {constructor(public status:number,message:string){super(message);}}
async function api<T>(path:string, signal?:AbortSignal, body?:object, method=body?'POST':'GET'):Promise<T>{
  const r=await fetch('/api/bazaara-platform'+path,{method,signal:signal??AbortSignal.timeout(15000),credentials:'include',cache:'no-store',headers:body?{'content-type':'application/json','idempotency-key':requestKey()}:undefined,body:body?JSON.stringify(body):undefined});
  if(r.status===204)return undefined as T;
  const d=await r.json().catch(()=>null);
  if(!r.ok)throw new Failure(r.status,r.status>=500?'The service is temporarily unavailable. Please try again.':d?.error?.message??'This service is unavailable. Please try again.');
  return d;
}
const paths:Record<string,string>={home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',earnings:'M4 21V11m8 10V3m8 18V7',support:'M3 4h18v13H8l-5 4z',profile:'M4 21v-2a8 8 0 0 1 16 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',box:'m3 7 9-4 9 4v10l-9 4-9-4V7zm0 0 9 5 9-5m-9 5v9',arrow:'m9 5 7 7-7 7',back:'m15 5-7 7 7 7',pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0zM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',wallet:'M3 6h18v14H3V4h15m3 7h-6v5h6',shield:'m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6zM8 12l3 3 5-6',document:'M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h8',vehicle:'M5 15h14l-2-8H7zM3 15v5m18-5v5M5 19h14',clock:'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',logout:'M10 3H3v18h7m4-14 5 5-5 5m-6-5h11'};
function Icon({name}:{name:string}){return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]??paths.box}/></svg>;}
const time=(s:string)=>new Date(s).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'});
export default function CourierApp(){
 const [tab,setTab]=useState<Tab>('Home'),[user,setUser]=useState<User|null>(null),[data,setData]=useState<Data>(initial),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[signin,setSignin]=useState(false),[version,setVersion]=useState(0),[online,setOnline]=useState(false),[position,setPosition]=useState<Point|null>(null),[locationAt,setLocationAt]=useState(0),[jobKey,setJobKey]=useState(''),[offer,setOffer]=useState<Job|null>(null),[busy,setBusy]=useState(false),[code,setCode]=useState(''),[period,setPeriod]=useState('Today'),[category,setCategory]=useState('DELIVERY'),[subject,setSubject]=useState(''),[description,setDescription]=useState(''),[openedCase,setOpenedCase]=useState<Case|null>(null),[reply,setReply]=useState(''),[caseLoading,setCaseLoading]=useState(false);
 const automaticRefresh=useRef(false),currentRead=useRef<AbortController|null>(null);
 const location=useRef<Point|null>(null),detail=useRef<HTMLDialogElement>(null),offerDialog=useRef<HTMLDialogElement>(null),form=useRef<HTMLFormElement>(null),requestSequence=useRef(0),caseSequence=useRef(0),activeJobs=useRef<Job[]>([]);
 const walletUrl=process.env.NEXT_PUBLIC_WALLET_BASE_URL??serviceOrigin(3010),bazid=process.env.NEXT_PUBLIC_BAZID_BASE_URL??serviceOrigin(3004);
 function signIn(){window.location.assign(bazid+'/bazid/sign-in?returnTo='+encodeURIComponent(window.location.origin+'/'));}
 useEffect(()=>{
  const control=new AbortController(),seq=++requestSequence.current;currentRead.current=control;const background=automaticRefresh.current;automaticRefresh.current=false;if(!background){setLoading(true);setError('');setData(initial);activeJobs.current=[];}
  (async()=>{
   const identity=await api<{user:User}>('/v1/bazid/me',control.signal);if(control.signal.aborted||seq!==requestSequence.current)return;setUser(identity.user);setSignin(false);
   const urls=['/v1/go/food/deliveries','/v1/logistics/courier/deliveries','/v1/go/food/history','/v1/logistics/courier/history','/v1/pay/wallets','/v1/pay/activity','/v1/support/cases'];
   const results=await Promise.allSettled(urls.map(p=>api<unknown>(p,control.signal)));
   if(control.signal.aborted||seq!==requestSequence.current)return;
   if(results.some(r=>r.status==='rejected'&&r.reason instanceof Failure&&r.reason.status===401))throw new Failure(401,'Your session expired. Sign in again.');
   const value=<T,>(i:number):T|null=>{const result=results[i];return result?.status==='fulfilled'?result.value as T:null;};
   const fa=value<{deliveries:Food[]}>(0),pa=value<{deliveries:Parcel[]}>(1),fh=value<{deliveries:Food[];summary:Summary}>(2),ph=value<{deliveries:Parcel[];summary:Summary}>(3);
   const summary=fh&&ph?{todayPayoutMinor:fh.summary.todayPayoutMinor+ph.summary.todayPayoutMinor,recentPayoutMinor:fh.summary.recentPayoutMinor+ph.summary.recentPayoutMinor,todayDeliveredCount:fh.summary.todayDeliveredCount+ph.summary.todayDeliveredCount,deliveredCount:fh.summary.deliveredCount+ph.summary.deliveredCount}:null;
   const warnings:string[]=[];
   if(!fa||!pa)warnings.push('Some deliveries could not be loaded. Refresh to try again.');if(!fh||!ph)warnings.push('Your earnings history is temporarily unavailable.');if(!value(4))warnings.push('Wallet balance is temporarily unavailable.');
   const active=[...(fa?.deliveries??[]).map(foodJob),...(pa?.deliveries??[]).map(parcelJob)];activeJobs.current=active;
   setData({active,history:[...(fh?.deliveries??[]).map(foodJob),...(ph?.deliveries??[]).map(parcelJob)],summary,wallet:value<{wallets:Wallet[]}>(4)?.wallets?.[0]??null,activity:value<{activity:Activity[]}>(5)?.activity??null,cases:value<{cases:Case[]}>(6)?.cases.filter(c=>['GO','LOGISTICS','DELIVERY','PAYMENT','ACCOUNT'].includes(c.category))??null,authorized:Boolean(fa&&pa),warnings});
  })().catch((e:Error)=>{if(!control.signal.aborted){if(e instanceof Failure&&e.status===401){setSignin(true);setUser(null);setData(initial);setOnline(false);}else setError(e.message);}}).finally(()=>{if(!control.signal.aborted)setLoading(false);});
  return()=>control.abort();
 },[version]);
 const [offers,setOffers]=useState<Job[]>([]),[offerError,setOfferError]=useState('');
 useEffect(()=>{if(offer)offerDialog.current?.showModal();else offerDialog.current?.close();},[offer]);
 useEffect(()=>()=>{caseSequence.current++;},[]);
 useEffect(()=>{
  if(!online||!data.authorized){setOffers([]);return;}
  if(!window.isSecureContext){setError('Location sharing requires a secure connection. Open Logistics over HTTPS or use localhost on this computer.');setOnline(false);return;}
  if(!navigator.geolocation){setError('Location sharing is not supported by this browser.');setOnline(false);return;}
  let disposed=false,inFlight=false;const control=new AbortController();
  const watch=navigator.geolocation.watchPosition(p=>{if(disposed)return;const next={latitude:p.coords.latitude,longitude:p.coords.longitude};location.current=next;setPosition(next);setLocationAt(Date.now());},()=>{if(!disposed){setError('Enable location permission to receive nearby jobs.');setOnline(false);}},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});
  async function tick(){if(inFlight||!location.current||disposed||document.hidden)return;inFlight=true;const p=location.current;
   try{
    if(activeJobs.current.length){
     const posted=await Promise.allSettled(activeJobs.current.map(j=>api(j.kind==='food'?`/v1/go/food/deliveries/${encodeURIComponent(j.id)}/location`:`/v1/logistics/courier/bookings/${encodeURIComponent(j.id)}/location`,control.signal,p)));
     if(posted.some(r=>r.status==='rejected'))throw Error('Location could not be shared. Check your connection.');
     setOffers([]);
    }else{
     const q=`?latitude=${p.latitude}&longitude=${p.longitude}`;
     const r=await Promise.allSettled([api<{offers:Food[]}>('/v1/go/food/offers'+q,control.signal),api<{offers:Parcel[]}>('/v1/logistics/courier/offers'+q,control.signal)]);
     if(disposed)return;
     setOffers([...(r[0].status==='fulfilled'?r[0].value.offers:[]).map(foodJob),...(r[1].status==='fulfilled'?r[1].value.offers:[]).map(parcelJob)]);
     if(r.some(x=>x.status==='rejected'))throw Error('Some nearby offers could not be loaded.');
    }
    if(!disposed)setOfferError('');
   }catch(e){if(!disposed){setOffers([]);setOfferError((e as Error).message);}}finally{inFlight=false;}
  }
  const timer=window.setInterval(()=>{void tick();},15000);const first=window.setInterval(()=>{if(location.current){void tick();window.clearInterval(first);}},500);
  return()=>{disposed=true;control.abort();navigator.geolocation.clearWatch(watch);window.clearInterval(timer);window.clearInterval(first);};
 },[online,data.authorized]);
 const [supportJob,setSupportJob]=useState<Job|null>(null);
 useSyncReload(()=>{automaticRefresh.current=true;setVersion(v=>v+1);},['logistics','food.orders','wallet','support','account','access'],{onAccessLost:()=>{currentRead.current?.abort();requestSequence.current++;caseSequence.current++;setUser(null);setData(initial);activeJobs.current=[];location.current=null;setPosition(null);setLocationAt(0);setOnline(false);setOffers([]);setOffer(null);setOpenedCase(null);setCaseLoading(false);setCode('');setReply('');setSubject('');setDescription('');setSignin(true);setLoading(false);detail.current?.close();}});
 useEffect(()=>{if(!openedCase)return;const controller=new AbortController(),seq=++caseSequence.current;void api<{case:Case}>('/v1/support/cases/'+encodeURIComponent(openedCase.id),controller.signal).then(r=>{if(!controller.signal.aborted&&seq===caseSequence.current)setOpenedCase(r.case);}).catch(()=>{});return()=>controller.abort();},[version,openedCase?.id]);

 const firstActive=data.active[0];
 const job=data.active.find(j=>j.kind+':'+j.id===jobKey)??null;
 useEffect(()=>{setCode('');},[jobKey]);
 function help(c='DELIVERY',s=''){setSupportJob(job??data.active[0]??null);setCategory(c);setSubject(s);setTab('Support');setJobKey('');setTimeout(()=>{form.current?.scrollIntoView({behavior:'smooth',block:'center'});},60);}
 async function mutate(path:string,body:object,method='POST'){
  if(busy)return;setBusy(true);setError('');
  try{await api(path,undefined,body,method);setNotice('Your update was saved.');setVersion(v=>v+1);return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}
 }
 async function accept(j:Job){if(!location.current||Date.now()-locationAt>60000){setError('Share a fresh location before accepting this job.');return;}if(await mutate(j.kind==='food'?`/v1/go/food/offers/${encodeURIComponent(j.id)}/accept`:`/v1/logistics/courier/offers/${encodeURIComponent(j.id)}/accept`,location.current)){setOffer(null);setJobKey(j.kind+':'+j.id);setOffers([]);}}
 async function advance(){if(!job)return;const action=nextAction(job);if(!action)return;
  if(action.codeLength&&code.length!==action.codeLength)return;
  if(job.kind==='food'&&action.foodPin){if(await mutate(`/v1/go/food/deliveries/${encodeURIComponent(job.id)}/verify-pin`,{pin:code}))setCode('');return;}
  let body:object={status:action.status,verificationCode:action.codeLength?code:undefined};
  if(job.kind==='food'){
   if(!location.current||Date.now()-locationAt>60000){setError('Go online and share a fresh location to update this delivery.');return;}
   body={status:action.status,...location.current};
  }
  if(await mutate(job.kind==='food'?`/v1/go/food/deliveries/${encodeURIComponent(job.id)}/status`:`/v1/logistics/bookings/${encodeURIComponent(job.id)}/status`,body,'PATCH'))setCode('');
 }
 async function createCase(e:FormEvent){e.preventDefault();if(await mutate('/v1/support/cases',{category,subject:subject.trim(),description:description.trim(),channel:'GO',context:{surface:'BAZAARA_LOGISTICS_COURIER',delivery:supportJob?.ref??null,courierJobId:supportJob?.id??null,courierJobKind:supportJob?.kind??null}})){setSubject('');setDescription('');}}
 async function openCase(c:Case){const seq=++caseSequence.current;setOpenedCase(null);setReply('');setCaseLoading(true);detail.current?.showModal();try{const r=await api<{case:Case}>('/v1/support/cases/'+encodeURIComponent(c.id));if(seq===caseSequence.current)setOpenedCase(r.case);}catch(e){setError((e as Error).message);}finally{if(seq===caseSequence.current)setCaseLoading(false);}}
 async function sendReply(e:FormEvent){e.preventDefault();if(!openedCase||busy)return;setBusy(true);try{const r=await api<{case:Case}>(`/v1/support/cases/${encodeURIComponent(openedCase.id)}/messages`,undefined,{body:reply.trim()});setOpenedCase(r.case);setReply('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const currency=data.wallet?.currency??'NGN';
 const incoming=(data.activity??[]).filter(a=>a.direction==='IN'&&a.currency===currency);
 const paymentRows=incoming.filter(a=>{const d=new Date(a.createdAt),now=new Date(),start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-((start.getDay()+6)%7));return period==='Today'?d.toDateString()===now.toDateString():period==='This week'?d.getTime()>=start.getTime():d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth();});
 const earnings=sumPayments(paymentRows,currency),name=user?.displayName?.trim()||'Courier',initials=name.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
 function row(icon:string,title:string,sub:string,click:()=>void){return <button className="lc-row" onClick={click}><span className="lc-icon"><Icon name={icon}/></span><span><strong>{title}</strong><small>{sub}</small></span><Icon name="arrow"/></button>;}
 function jobCard(j:Job){return <article className="lc-card lc-job" key={j.kind+j.id}><div className="lc-between"><span className="lc-badge">{human(j.status)}</span><small>{j.ref}</small></div><h3>{j.title}</h3><div className="lc-waypoints"><p><Icon name="pin"/>{j.pickup}</p><p><Icon name="pin"/>{j.dropoff}</p></div><div className="lc-between"><span>Your earnings</span><strong>{cash(j.payout,j.currency)}</strong></div><button className="lc-primary" onClick={()=>setJobKey(j.kind+':'+j.id)}>View delivery <Icon name="arrow"/></button></article>;}
 return <div className="lc-app"><a className="lc-skip" href="#lc-content">Skip to content</a><div className="lc-frame"><header className="lc-brandbar"><a className="lc-brand" href="/"><b aria-hidden="true">B</b><strong>Bazaara Logistics</strong></a><button aria-label="Your profile" className="lc-avatar" onClick={()=>{setTab('Profile');setJobKey('');}}>{initials}</button></header>
 <main id="lc-content" className="lc-content">
 {error&&<div role="alert" className="lc-alert"><p>{error}</p><button onClick={()=>setVersion(v=>v+1)}>Retry</button></div>}{notice&&<div role="status" className="lc-notice">{notice}<button aria-label="Dismiss notice" onClick={()=>setNotice('')}>×</button></div>}
 {signin?<section className="lc-card"><h1>Your courier workspace</h1><p>Sign in with your courier BazID to see deliveries and earnings.</p><button className="lc-primary" onClick={signIn}>Continue with BazID</button></section>:<>
 {loading&&<p role="status" className="lc-loading">Updating your workspace…</p>}
 {!loading&&!user&&<section className="lc-card"><h1>Couldn’t load your workspace</h1><p>Check the connection and try again.</p><button onClick={()=>setVersion(v=>v+1)}>Try again</button></section>}
 {user&&<>
 <div className="lc-warnings">{data.warnings.map(w=><p key={w}>{w}</p>)}</div>
 {!data.authorized&&!loading&&<aside className="lc-info"><strong>Courier access needs attention</strong><p>Your delivery services are unavailable or this account is not yet authorized. Contact Operations for help.</p><button onClick={()=>help('ACCOUNT','Courier access review')}>Contact support</button></aside>}
 {job?<>
 <div className="lc-title"><button aria-label="Back to home" onClick={()=>setJobKey('')}><Icon name="back"/></button><h1>Delivery details</h1><button aria-label="Get delivery help" onClick={()=>help('DELIVERY','Help with '+job.ref)}><Icon name="support"/></button></div>
 <ol className="lc-progress" aria-label="Delivery progress">{['Accept','Pickup','Deliver'].map((s,i)=><li key={s} className={(job.status==='ASSIGNED'||job.status==='READY'?1:2)===i?'current':''}>{s}</li>)}</ol>
 <section className="lc-detail-grid"><div className="lc-map-panel"><Icon name="pin"/><h2>{['ASSIGNED','READY'].includes(job.status)?job.pickup:job.dropoff}</h2><p>Open navigation for the route and live travel estimates.</p>{navigation(['ASSIGNED','READY'].includes(job.status)?job.pickupPoint:job.dropoffPoint)?<a className="lc-outline" href={navigation(['ASSIGNED','READY'].includes(job.status)?job.pickupPoint:job.dropoffPoint)!} target="_blank" rel="noopener noreferrer">Open navigation ↗</a>:<p>Navigation coordinates are not available for this delivery.</p>}</div>
 <article className="lc-card"><span className="lc-badge">{human(job.status)}</span><h2>{job.title}</h2><small>{job.ref}</small><div className="lc-waypoints"><p><Icon name="pin"/>{job.pickup}</p><p><Icon name="pin"/>{job.dropoff}</p></div><button className="lc-outline" onClick={()=>help('DELIVERY','Contact pickup for '+job.ref)}>Get help contacting pickup</button><div className="lc-money-line"><span>Your earnings</span><strong>{cash(job.payout,job.currency)}</strong></div>
 {nextAction(job)?.codeLength&&<label className="lc-label">{nextAction(job)?.foodPin?'Customer delivery PIN':nextAction(job)?.status==='PICKED_UP'?'Pickup code':'Delivery code'}<input autoComplete="off" inputMode="numeric" value={code} maxLength={nextAction(job)?.codeLength} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/><small>Verify the code with the person handing over or receiving this delivery.</small></label>}
 {nextAction(job)?<button className="lc-primary" disabled={busy||Boolean(nextAction(job)?.codeLength&&code.length!==nextAction(job)?.codeLength)} onClick={()=>void advance()}>{busy?'Saving…':nextAction(job)?.label}</button>:<p>No courier action is available for this status.</p>}
 <button className="lc-text" onClick={()=>help('DELIVERY','Delivery issue: '+job.ref)}>Report an issue or request a return</button></article></section>
 </>:tab==='Home'?<>
 <div className="lc-greeting"><div><h1>Hello, {name.split(' ')[0]}</h1><p>Your courier workspace</p></div><button className="lc-online" aria-pressed={online} disabled={!data.authorized} onClick={()=>{setOnline(v=>!v);location.current=null;setPosition(null);}}><i className={online?'on':''}/>{online?'Online':'Offline'}</button></div>
 <div className="lc-home-grid"><section className="lc-balance"><span>Today’s earnings</span><strong>{cash(data.summary?.todayPayoutMinor)}</strong><button onClick={()=>setTab('Earnings')}>{data.summary?data.summary.todayDeliveredCount+' deliveries completed':'History unavailable'} <Icon name="arrow"/></button></section><section className="lc-card lc-presence"><h2>{online?'Ready for nearby jobs':'You’re currently offline'}</h2><p>{online?(position?'Location sharing is enabled while this page is open.':'Waiting for your location…'):'Go online to share your location and receive nearby offers.'}</p><button className="lc-text" onClick={()=>setVersion(v=>v+1)}>Refresh deliveries</button></section></div>
 <h2 className="lc-section-title">Your active deliveries</h2><div className="lc-job-grid">{data.active.length?data.active.map(jobCard):<div className="lc-card lc-empty">{loading?'Loading deliveries…':data.authorized?'No active deliveries right now.':'Your deliveries could not be loaded.'}</div>}</div>
 <h2 className="lc-section-title">Nearby offers</h2>{offerError&&<p role="alert" className="lc-alert">{offerError}</p>}<div className="lc-offer-grid">{offers.length?offers.map(j=><button key={j.kind+j.id} className="lc-offer lc-card" onClick={()=>setOffer(j)}><span className="lc-icon"><Icon name="box"/></span><span><strong>{j.title}</strong><small>{j.distance==null?'Distance unavailable':(j.distance/1000).toFixed(1)+' km away'}</small></span><span><strong>{cash(j.payout,j.currency)}</strong><small>View offer →</small></span></button>):<div className="lc-card lc-empty">{!online?'Go online to see eligible offers.':data.active.length?'Complete your current delivery to receive more offers.':'No offers available right now. Offers refresh while you are online.'}</div>}</div>
 </>:tab==='Earnings'?<>
 <h1>Your earnings</h1><section className="lc-balance"><span>Available in Wallet</span><strong>{cash(data.wallet?.availableMinor,data.wallet?.currency)}</strong><a href={walletUrl}>Open Wallet ↗</a></section>
 <div className="lc-segment" aria-label="Payment period">{['Today','This week','This month'].map(p=><button key={p} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{p}</button>)}</div>
 <div className="lc-stats"><article><Icon name="earnings"/><span>Wallet credits<strong>{data.activity?cash(earnings,currency):'—'}</strong></span></article><article><Icon name="box"/><span>Recent deliveries<strong>{data.summary?.deliveredCount??'—'}</strong></span></article></div>
 <h2 className="lc-section-title">Recent Wallet credits</h2><p className="lc-muted">Loaded Wallet credits in the selected period (up to 100 entries). Includes credits beyond courier earnings.</p><section className="lc-card lc-list">{data.activity===null?<p>Payment history is temporarily unavailable.</p>:!paymentRows.length?<p>No credits in this period.</p>:paymentRows.map(a=><article key={a.id} className="lc-payment"><span className="lc-icon"><Icon name="wallet"/></span><span><strong>{a.description||human(a.kind)}</strong><small>{time(a.createdAt)}</small></span><span><strong>{cash(a.amountMinor,a.currency)}</strong><small className="lc-paid">Credited</small></span></article>)}</section><p className="lc-info">Payments go to your Bazaara Wallet. Open Wallet to manage withdrawals.</p>
 </>:tab==='Support'?<>
 <h1>Support</h1><p className="lc-subtitle">Help for every delivery.</p><div className="lc-support-grid"><div>{firstActive&&<button className="lc-help-card" onClick={()=>{setSupportJob(firstActive);setCategory('DELIVERY');setSubject('Help with '+firstActive.ref);form.current?.scrollIntoView({behavior:'smooth'});}}><strong>Need help with an active delivery?</strong><small>{firstActive.ref} · {firstActive.title}</small><span>Get delivery help →</span></button>}
 <h2 className="lc-section-title">What do you need help with?</h2><section className="lc-card lc-list">{row('box','Pickup or delivery issue','',()=>help('DELIVERY','Delivery issue'))}{row('wallet','Earnings & Wallet','',()=>help('PAYMENT','Earnings and Wallet'))}{row('document','Account & documents','',()=>help('ACCOUNT','Account and documents'))}{row('shield','Safety concern','',()=>help('DELIVERY','Safety concern'))}</section>
 <h2 className="lc-section-title">Your support cases</h2><section className="lc-card lc-list">{data.cases===null?<p>Support cases are temporarily unavailable.</p>:!data.cases.length?<p>No support cases yet.</p>:data.cases.map(c=><button key={c.id} className="lc-case" onClick={()=>void openCase(c)}><span><strong>{c.subject}</strong><small>{time(c.lastActivityAt)}</small></span><span className="lc-badge">{human(c.status)}</span></button>)}</section></div>
 <form ref={form} className="lc-card lc-support-form" onSubmit={e=>void createCase(e)}><h2>Contact support</h2><label className="lc-label">Area<select value={category} onChange={e=>setCategory(e.target.value)}><option value="DELIVERY">Pickup, delivery or safety</option><option value="PAYMENT">Earnings & Wallet</option><option value="ACCOUNT">Account & documents</option></select></label><label className="lc-label">Subject<input required minLength={3} maxLength={160} value={subject} onChange={e=>setSubject(e.target.value)}/></label><label className="lc-label">What happened?<textarea required minLength={3} maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/></label><button className="lc-primary" disabled={busy||subject.trim().length<3||description.trim().length<3}>{busy?'Sending…':'Contact support'}</button><small>For immediate danger, contact local emergency services.</small></form></div>
 </>:<>
 <h1>Your profile</h1><article className="lc-card lc-profile-id"><span className="lc-avatar large">{initials}</span><div><h2>{name}</h2><p>Courier</p><span className={data.authorized?'lc-paid':'lc-badge'}>{data.authorized?'Courier access enabled':'Access needs review'}</span></div></article>
 <div className="lc-support-grid"><section><h2 className="lc-section-title">Courier details</h2><div className="lc-card lc-list">{row('shield','Identity verification',user.verificationLevel?human(user.verificationLevel):'Review in BazID',()=>window.location.assign(bazid))}{row('vehicle','Vehicle','Request a review or update',()=>help('ACCOUNT','Courier vehicle update'))}{row('document','Documents','Ask Operations to review your documents',()=>help('ACCOUNT','Courier documents review'))}{row('pin','Service area','Ask Operations about your approved area',()=>help('ACCOUNT','Courier service area'))}</div></section><section><h2 className="lc-section-title">Account</h2><div className="lc-card lc-list">{row('wallet','Wallet','Balance and withdrawals',()=>window.location.assign(walletUrl))}{row('clock','Location sharing',online?'On while this page is open':'Off',()=>{setTab('Home');})}{row('shield','Privacy & security','Manage your BazID account',()=>window.location.assign(bazid))}</div><button className="lc-signout" disabled={busy} onClick={()=>void (async()=>{setBusy(true);try{await api('/v1/bazid/logout',undefined,{});setOnline(false);setUser(null);setData(initial);setSignin(true);setOffers([]);setJobKey('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}})()}><Icon name="logout"/>Sign out</button></section></div>
 </>}
 </>}
 </>}
 </main><nav className="lc-nav" aria-label="Courier navigation">{(['Home','Earnings','Support','Profile'] as Tab[]).map(t=><button key={t} aria-current={!job&&tab===t?'page':undefined} className={(!job&&tab===t)||(job&&t==='Home')?'selected':''} onClick={()=>{setTab(t);setJobKey('');window.scrollTo({top:0,behavior:'instant'});}}><Icon name={t.toLowerCase()}/><span>{t}</span></button>)}</nav></div>
 <dialog ref={offerDialog} className="lc-sheet" aria-labelledby="lc-offer-heading" onCancel={()=>setOffer(null)}><button aria-label="Close offer" className="lc-close" onClick={()=>setOffer(null)}>×</button><h2 id="lc-offer-heading">{offer?.title??'Delivery offer'}</h2>{offer&&<><p>{offer.pickup} → {offer.dropoff}</p><div className="lc-money-line"><span>Your earnings</span><strong>{cash(offer.payout,offer.currency)}</strong></div><button className="lc-primary" disabled={busy||Boolean(data.active.length)} onClick={()=>void accept(offer)}>{busy?'Accepting…':'Accept delivery'}</button><button className="lc-text" onClick={()=>setOffer(null)}>Not now</button></>}</dialog>
 <dialog ref={detail} className="lc-dialog" aria-labelledby="lc-case-title"><button className="lc-close" aria-label="Close case" onClick={()=>{caseSequence.current++;setCaseLoading(false);detail.current?.close();}}>×</button><h2 id="lc-case-title">Support case</h2>{caseLoading?<p role="status">Loading case…</p>:openedCase?<><h3>{openedCase.subject}</h3><p className="lc-badge">{human(openedCase.status)}</p><div className="lc-messages">{openedCase.messages?.map(m=><article key={m.id}><strong>{m.author?.displayName||'Support'}</strong><p>{m.body}</p><small>{time(m.createdAt)}</small></article>)}</div><form onSubmit={e=>void sendReply(e)}><label className="lc-label">Reply<textarea required minLength={1} maxLength={4000} value={reply} onChange={e=>setReply(e.target.value)}/></label><button className="lc-primary" disabled={busy||!reply.trim()}>Send reply</button></form></>:<p>Case details could not be loaded. Close this window and try again.</p>}</dialog>
 </div>;
}
function sumPayments(rows:Activity[],currency:string){return rows.reduce((total,a)=>a.currency===currency?total+a.amountMinor:total,0);}
function serviceOrigin(port:number){return typeof window==='undefined'?`http://localhost:${port}`:`${window.location.protocol}//${window.location.hostname}:${port}`;}
function requestKey(){return typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}
