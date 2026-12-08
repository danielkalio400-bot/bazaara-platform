'use client';
import DropoffPinHelp from './DropoffPinHelp';
import {useTerminalRecoveryCleanup,useActiveTripRecoveryCache} from './TripRecoveryScope';
import {useTripRecoveryRefresh} from './trip-recovery-refresh';
import SeasonalGreeting from './SeasonalGreeting';
import {useDriveAnnouncements,useRideAnnouncements} from './Announcements';
import {useEffect,useRef,useState} from 'react';import {api,command,DriveError,errorText,isNative,locate,nativeCall,openService,signIn} from './client';import {className,money,meters,CURRENT_WAITING,quoteWaiting,waitingSummary,shortPlace,terminal,type Point,type Detail,type Fix,type Receipt,type Route,type Settings} from './model';import {Avatar,Button,Car,Icon,Logo,Modal,Notice} from './ui';import DriveMap from './Map';
import type {LocationFocus} from './map-location-camera';
import DriverVerificationStatus from './DriverVerificationStatus';
import DriverOffer, { type DriverOfferDetails } from './DriverOffer';
import DriverEarnings, { type DriverEarningsData } from './DriverEarnings';
import Address from './Address';import Cancellation from './Cancellation';import Vehicle from './Vehicle';import {ReceiptView,RouteSummary,TripActions} from './Trip';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../platform-sync/src/react";
import {driveSyncOptions} from './client';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect} from "../../platform-sync/src/react";


export default function Driver({signed,name,settings,tab,setTab,onSettings,onDocuments}:{signed:boolean;name:string;settings:Settings|null;tab:string;setTab:(s:string)=>void;onSettings:()=>void;onDocuments:(reason:string)=>void}){
const __bzEffectGuard0=useSyncGuard();

const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>refresh(),["drive.verification","drive.rides","drive.location","drive.catalog","drive.account","wallet","notifications"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setProfile(null);setDashboard(null);setEarnings(null);setEarningsError('');setProfileMissing(false);setHistoricalReceipt(null);setDetail(null);setReceipt(null);setGps(null);setRoute(null);setException(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setAvailabilityMode(null);}});

 const [dashboardLoading,setDashboardLoading]=useState(true);
 const [mapFocus,setMapFocus]=useState<LocationFocus|null>(null);
 const [locating,setLocating]=useState(false);
 const mapRequest=useRef(0);
 async function recenterDriver() {
   if(locating)return;
   setLocating(true);
   try {
     const point=await locate('DRIVER');
     if(point.mocked)throw new Error('Current location could not be verified.');
     setMapFocus({point,request:++mapRequest.current});
   } catch(cause) {
     setError(errorText(cause));
   } finally {
     setLocating(false);
   }
 }
 const[profile,setProfile]=useState<any>(null),[dashboard,setDashboard]=useState<any>(null),[earnings,setEarnings]=useState<DriverEarningsData|null>(null),[detail,setDetail]=useState<Detail|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null),[gps,setGps]=useState<Fix|null>(null),[route,setRoute]=useState<Route|null>(null),[exception,setException]=useState<any>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[modal,setModal]=useState(''),[pin,setPin]=useState(''),[reason,setReason]=useState(''),[now,setNow]=useState(0),[availabilityMode,setAvailabilityMode]=useState<'LIVE'|'LOCAL'|'CLOSED'|null>(null);const current=useRef<Detail|null>(null),lastSpoken=useRef('');current.current=detail;
 const [historicalReceipt,setHistoricalReceipt]=useState<{receipt:Receipt;detail:Detail}|null>(null);
 const [earningsError,setEarningsError]=useState('');
 const [profileMissing,setProfileMissing]=useState(false);
 const [offerResponse,setOfferResponse]=useState<'accept'|'decline'|null>(null);
 const [verificationStage,setVerificationStage]=useState<number|undefined>();
 const [destination,setDestination]=useState<Point|null>(null);
 const destinationMode=profile?.destinationMode?.expiresAt && Date.parse(profile.destinationMode.expiresAt)>now ? profile.destinationMode : null;
 const audio=useDriveAnnouncements();
 useEffect(()=>{audio.interfaceBusy(busy||Boolean(modal)||profile?.availability!=='OFFLINE');},[busy,modal,profile?.availability]);
 useRideAnnouncements('DRIVER',{signed,detail,receipt,offer:dashboard?.offer,point:gps,settings});
 const actionPending=useRef(false);
 async function perform(fn:()=>Promise<void>){if(actionPending.current)return;actionPending.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(errorText(e));}finally{actionPending.current=false;setBusy(false);}}
 function submitted(){
   setTab('home');
   setModal('');
   setNotice('Application submitted.');
   void refresh();
 }
 useTerminalRecoveryCleanup(Boolean(detail&&terminal(detail.ride)));
 useActiveTripRecoveryCache(detail&&!terminal(detail.ride)?detail.ride.id:null,detail?.ride.status??null);
 useTripRecoveryRefresh(signed,refresh,()=>current.current?.ride.id??null);
 async function refresh(waitForEarnings=false){
const __bzSyncCurrent0=__bzSyncGuard0();
if(!signed)return;
let p: any;
try {
  p = await api('/v1/drive/driver/profile');
} catch (cause) {
  if (__bzSyncCurrent0()) {
    setDashboardLoading(false);
    if (cause instanceof DriveError && cause.status === 404) { setProfile(null); setEarnings(null); setProfileMissing(true); setEarningsError('Complete your driver application to view earnings.'); }
    else { setError(errorText(cause)); setEarningsError(errorText(cause)); }
  }
  return;
}
if (!__bzSyncCurrent0()) return;
setProfileMissing(false);
setProfile(p?.profile?{...p.profile,vehicles:p.vehicles,documents:p.documents,destinationMode:p.destinationMode,
  application:p.application,canGoOnline:p.canGoOnline}:null);

const earningsRead = api<DriverEarningsData>('/v1/drive/driver/earnings').then(result => {
  if (!__bzSyncCurrent0()) return;
  setEarnings(result);
  setEarningsError('');
}, cause => {
  if (__bzSyncCurrent0()) setEarningsError(errorText(cause));
});
setDashboardLoading(true);
const dashboardRead = api<any>('/v1/drive/driver/dashboard').then(result => {
  if (__bzSyncCurrent0()) setDashboard(result);
}, cause => {
  if (__bzSyncCurrent0()) setError(errorText(cause));
}).finally(()=>{if(__bzSyncCurrent0())setDashboardLoading(false);});
const rideRead = api<Detail | {ride:null}>('/v1/drive/driver/rides/current').then(async activeRide => {
  if (!__bzSyncCurrent0()) return;
  if (activeRide.ride) {
    setDetail(activeRide);
    if (activeRide.ride.status !== 'IN_PROGRESS') return;
    const result = await api<any>('/v1/drive/rides/'+activeRide.ride.id+'/location-exceptions');
    if (__bzSyncCurrent0()) setException(result.exceptions.find((item:any)=>item.status==='APPROVED')??null);
  } else if (current.current) {
    const previous = await api<Detail>('/v1/drive/rides/'+current.current.ride.id);
    if (!__bzSyncCurrent0() || !terminal(previous.ride)) return;
    setDetail(previous);
    const result = await api<Receipt>('/v1/drive/rides/'+previous.ride.id+'/receipt');
    if (__bzSyncCurrent0()) setReceipt(result);
  }
}).catch(cause => {
  if (__bzSyncCurrent0()) setError(errorText(cause));
});
await Promise.all([dashboardRead,rideRead,...(waitForEarnings?[earningsRead]:[])]);
}
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
void api<{availabilityMode?:'LIVE'|'LOCAL'|'CLOSED';bookingAvailable:boolean}>('/v1/drive/readiness').then(r=>{if(__bzEffectCurrent0())setAvailabilityMode(r.availabilityMode??(r.bookingAvailable?'LIVE':'CLOSED'));}).catch(e=>((value:Parameters<typeof setError>[0])=>__bzEffectCurrent0()?setError(value):undefined)(errorText(e)));void refresh();},[signed],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setProfile(null);setDashboard(null);setEarnings(null);setEarningsError('');setProfileMissing(false);setHistoricalReceipt(null);setDetail(null);setReceipt(null);setGps(null);setRoute(null);setException(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setAvailabilityMode(null);}});
 useEffect(()=>{setNow(Date.now());const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 const offerExpiry = dashboard?.offer?.expiresAt;
 useEffect(()=>{
   if(!signed||!offerExpiry)return;
   const expiresAt=Date.parse(offerExpiry);
   if(!Number.isFinite(expiresAt))return;
   const timer=setTimeout(()=>void refresh(),Math.max(0,expiresAt-Date.now()+250));
   return()=>clearTimeout(timer);
 },[signed,offerExpiry]);

 async function location(online?:boolean){const p=await locate('DRIVER');const{latitude,longitude,accuracyMeters,recordedAt,mocked}=p;const result=await api<{profile:{availability:string}}>('/v1/drive/driver/location','POST',{latitude,longitude,accuracyMeters,recordedAt,mocked,...(online===undefined?{}:{online})});if(!result?.profile?.availability)throw Error('Could not confirm driver availability. Try again.');if(online===undefined&&profile?.availability==='ONLINE'&&result.profile.availability==='OFFLINE'){if(isNative())void nativeCall('tracking',{enabled:false}).catch(()=>undefined);void refresh();}setGps(p);return p;}
 useEffect(()=>{if(!signed)return;if(profile?.availability!=='ONLINE'&&(!current.current||terminal(current.current.ride))){if(isNative())void nativeCall('tracking',{enabled:false}).catch(()=>undefined);return;}let stopped=false,working=false;async function track(){if(working||document.visibilityState!=='visible')return;working=true;try{const p=await location();if(current.current&&!stopped){const d=current.current,target=d.ride.status==='IN_PROGRESS'?d.dropoff:d.pickup;if(meters(p,target)>20){const r=await api<Route>('/v1/drive/driver/navigation','POST',{latitude:p.latitude,longitude:p.longitude});if(!stopped)setRoute(r);}else setRoute(null);}}catch(e){if(!stopped)setError(errorText(e));}finally{working=false;}}if(isNative())void nativeCall<string>('tracking',{enabled:true}).then(mode=>{if(!stopped&&mode==='FOREGROUND_ONLY')setNotice('Location updates work while this app is open. Allow background location in phone settings for updates when hidden.');}).catch(e=>{if(!stopped)setError(errorText(e));});void track();const t=setInterval(()=>void track(),15000);return()=>{stopped=true;clearInterval(t);};},[signed,profile?.availability,detail?.ride.id,detail?.ride.status]);
 useEffect(()=>{setPin('');lastSpoken.current='';},[detail?.ride.status,detail?.ride.id]);
 useEffect(()=>{const text=route?.instructions?.[0]?.text;if(!settings?.navigationVoice||!text||lastSpoken.current===text)return;lastSpoken.current=text;audio.navigation(text);},[route,settings?.navigationVoice]);
 async function availability() {
   if (profile?.availability === 'ONLINE') {
     await api('/v1/drive/driver/offline','POST',{});
     if (isNative()) await nativeCall('tracking',{enabled:false});
     setGps(null);
     setNotice('You are offline.');
   } else {
     let eligibility: { canGoOnline: boolean; profile: { approvalStatus: string }; application: { status: string } | null };
     try { eligibility = await api('/v1/drive/driver/profile'); }
     catch (cause) {
       if (!(cause instanceof DriveError) || cause.status !== 404) throw cause;
       onDocuments('Complete and submit your driver and vehicle application before going online.');
       return;
     }
     if (!eligibility.canGoOnline) {
       const pending = ['SUBMITTED', 'CATALOG_REVIEW'].includes(eligibility.application?.status ?? '');
       onDocuments(eligibility.profile.approvalStatus === 'SUSPENDED' ? 'Your driver account is suspended. Review your status and contact support.'
         : pending ? 'Your application is awaiting Operations review.'
         : 'Review your driver and vehicle requirements, including any expired documents.');
       return;
     }
     if (!availabilityMode || availabilityMode === 'CLOSED') throw Error('Driver availability is currently closed in this region.');
     const duty=await api<{canResume:boolean;message:string}>('/v1/drive/driver/duty/status');
     if(duty.canResume!==true)throw Error(duty.message||'Confirm your duty status and required break before going online.');
     try { await location(true); }
     catch (cause) {
       if (!(cause instanceof DriveError) || cause.status !== 403) throw cause;
       const current = await api<{ canGoOnline: boolean }>('/v1/drive/driver/profile');
       if (current.canGoOnline) throw cause;
       onDocuments('Your eligibility changed. Review your driver and vehicle requirements.');
       return;
     }
   }
   await refresh();
 }
 async function saveDestination(point: Point | null) {
  const result = await api<{destinationMode: (Point & {expiresAt:string}) | null}>('/v1/drive/driver/destination', 'PATCH', {destination: point});
  setProfile((current: any) => current ? {...current,destinationMode:result.destinationMode} : current);
  setModal('');
  setNotice(point ? 'Destination mode is on for two hours.' : 'Destination mode is off.');
 }
 async function status(next:string){if(!detail)return;await location();const r=await command<any>('/v1/drive/rides/'+detail.ride.id+'/status',{status:next,...(next==='IN_PROGRESS'?{riderPin:pin}:{}),...(next==='COMPLETED'?{dropoffPin:pin,...(exception?{exceptionId:exception.id}:{})}:{})},'PATCH');setPin('');if(r.ride.status==='COMPLETED'){setDetail(await api('/v1/drive/rides/'+detail.ride.id));setReceipt(await api('/v1/drive/rides/'+detail.ride.id+'/receipt'));}else await refresh();}
 async function navigate(){if(!detail)return;const target=detail.ride.status==='IN_PROGRESS'?detail.dropoff:detail.pickup;if(isNative()){await nativeCall('navigate',{latitude:target.latitude,longitude:target.longitude,app:settings?.navigationApp||'SYSTEM'});return;}window.open('https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(target.latitude+','+target.longitude)+'&travelmode=driving','_blank','noopener,noreferrer');}
 function reset(){setReceipt(null);setDetail(null);setException(null);setRoute(null);setPin('');setTab('home');void refresh();}
 if(!signed)return <div className="d-journey"><header className="d-home-header"><div className="d-brand"><Logo/><strong>Drive Driver</strong></div><button className="d-avatar-button" aria-label="Sign in" onClick={()=>void signIn()}><Avatar name=""/></button></header><DriveMap pickup={null}/><section className="d-trip-sheet"><div className="d-sheet-handle"/><div className="d-empty"><Icon name="car"/><h2>{tab==='earnings'?'Driver earnings':'Drive with Bazaara'}</h2><p>{tab==='earnings'?'Sign in to see your available earnings and trip activity.':'Sign in to manage your vehicle and receive ride offers.'}</p></div><Button onClick={()=>void signIn()}>{tab==='earnings'?'Sign in':'Sign in to go online'}</Button><Button secondary onClick={()=>setTab('website')}>Website &amp; policies</Button></section></div>;
 const activationLocked=profile?.canGoOnline!==true;
 const vehicleReviewPending=profile?.approvalStatus==='PENDING'&&['SUBMITTED','CATALOG_REVIEW'].includes(profile.application?.status);
 const toggleDisabled=busy||profile?.availability==='BUSY';
 if(historicalReceipt&&tab==='earnings')return <ReceiptView receipt={historicalReceipt.receipt}
   detail={historicalReceipt.detail} driver onNext={()=>setHistoricalReceipt(null)}
   onClose={()=>setHistoricalReceipt(null)} onEarnings={()=>setHistoricalReceipt(null)}/>;
 if(receipt)return <ReceiptView receipt={receipt} detail={detail} driver onNext={reset} onEarnings={()=>{setReceipt(null);setDetail(null);setTab('earnings');void refresh();}}/>;
 if(tab==='earnings')return <DriverEarnings earnings={earnings} today={dashboard?.today} dashboardLoading={dashboardLoading&&!dashboard}
   latest={dashboard?.latest} busy={busy} error={error} notice={notice}
   onDismissNotice={()=>setNotice('')} loadingError={earningsError} payoutOpen={modal==='payout'}
   onRetry={()=>void perform(()=>refresh(true))}
   onWallet={()=>void perform(()=>openService('WALLET'))}
   onReceipt={ride=>void perform(async()=>{const result=await api<Receipt>('/v1/drive/rides/'+ride.ride.id+'/receipt');setHistoricalReceipt({receipt:result,detail:ride});})}
   onPayout={()=>setModal('payout')} onClose={()=>{if(!busy)setModal('');}}
   onConfirm={amount=>void perform(async()=>{
     await command('/v1/drive/driver/payouts',{amountMinor:amount});
     setModal('');
     setNotice('Earnings moved to Wallet.');
     await refresh(true);
   })}/>;
 const active=detail&&!terminal(detail.ride),inTrip=detail?.ride.status==='IN_PROGRESS',arrived=['DRIVER_ARRIVED','WAITING'].includes(detail?.ride.status??'');const offer:DriverOfferDetails|null=!activationLocked&&profile?.availability==='ONLINE'&&now>0&&Number.isFinite(Date.parse(dashboard?.offer?.expiresAt))?dashboard.offer:null;const target=active?(inTrip?detail.dropoff:detail.pickup):offer?.pickup;const fresh=gps&&now-new Date(gps.recordedAt).getTime()<=30000&&gps.accuracyMeters<=20;const within=Boolean(fresh&&detail&&meters(gps,exception?.actualLocation?{...exception.actualLocation,label:'Approved safe stop'}:detail.dropoff)<=20);const elapsed=detail?.ride.arrivedAt&&now?Math.max(0,Math.floor((now-Math.max(new Date(detail.ride.arrivedAt).getTime(),new Date(detail.ride.riderNotifiedAt||detail.ride.arrivedAt).getTime()))/1000)):0,remaining=Math.max(0,(detail?quoteWaiting(detail.pricing):CURRENT_WAITING).freeMinutes*60-elapsed),waitTime=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
 return <div data-motion-quiet={active?'true':undefined} className={'d-journey drive-driver-map'+(inTrip?' d-focus-trip':'')}><header className="d-home-header"><div className="d-brand">{inTrip?<button className="d-icon-button" aria-label="Back to driver summary" onClick={()=>setTab('earnings')}><Icon name="back"/></button>:<Logo/>}<strong>{inTrip?'End trip':arrived?'At pickup':'Drive Driver'}</strong></div><button className="d-avatar-button" aria-label={inTrip?"Safety and settings":"Open driver settings"} onClick={detail&&!terminal(detail.ride)?()=>window.dispatchEvent(new Event('bazaara-drive:trip-safety')):onSettings}>{detail&&!terminal(detail.ride)?<Icon name="shield"/>:<Avatar name={name}/>}</button></header><DriveMap showFitControl={false} focus={mapFocus} pickup={target??(gps?.mocked?null:gps)} dropoff={active&&inTrip?null:offer?.dropoff} route={route} driver={gps?.mocked?null:gps} vehicle={profile?.vehicles?.find((v:any)=>v.active&&v.status==='APPROVED'&&(!detail||v.rideClass===detail.pricing.rideClass))} rideClass={detail?.pricing.rideClass}/><button type="button" className="d-locate drive-recenter" aria-label="Current location" aria-busy={locating} disabled={locating} onClick={()=>void recenterDriver()}><Icon name={locating?'refresh':'recenter'}/></button>{!inTrip&&<div className="d-driver-top"><button className={'d-availability '+(['ONLINE','BUSY'].includes(profile?.availability)?'online':'')} disabled={toggleDisabled} onClick={()=>void perform(availability)}><span/>{!profile?'Status unavailable':profile.availability==='BUSY'?'On trip':profile.availability==='ONLINE'?'Online':'Offline'}<Icon name="chevron"/></button><button className="d-today" onClick={()=>setTab('earnings')}><small>Today</small><strong>{typeof dashboard?.today?.earningsMinor==='number'?money(dashboard.today.earningsMinor,earnings?.currency):'—'}</strong></button></div>}{inTrip&&<div className={'d-location-status '+(within?'verified':'')}>{within?<><Icon name="check"/>{exception?'At approved safe stop':'Within 20 m of destination'}</>:fresh?<><Icon name="pin"/>{detail&&gps?Math.ceil(meters(gps,detail.dropoff))+' m to destination':'Checking destination'}</>:<><Icon name="clock"/>Waiting for accurate GPS</>}</div>}<section className="d-trip-sheet dd-driver-sheet" data-phase={inTrip?'trip':active?'pickup':offer?'offer':'availability'}><div className="d-sheet-handle"/>{error&&<Notice error>{error}</Notice>}{notice&&<Notice>{notice}</Notice>}{dashboard?.duty&&profile?.approvalStatus==='APPROVED'&&(dashboard.duty.warning||dashboard.duty.limitReached||dashboard.duty.needsReconciliation||dashboard.duty.pauseRequested)&&<Notice>{dashboard.duty.message}</Notice>}
 {active?<>{inTrip?<><h2>Ready to end this trip?</h2><p className="d-destination"><Icon name="pin"/>{shortPlace(detail.dropoff.label)}</p></>:<><h2>{arrived?'At pickup':'Ride accepted'}</h2>{!arrived&&<p className="d-muted">Head to the pickup point.</p>}</>}<div className="d-rider-card"><Avatar name={dashboard?.rider?.displayName||'Your rider'}/><span><strong>{dashboard?.rider?.displayName||'Your rider'}</strong><small>{className(detail.pricing.rideClass)} · Wallet payment</small></span></div><TripActions detail={detail} onError={setError} compact={Boolean(inTrip)} onCancel={()=>setModal('cancel')}/>{inTrip&&<DropoffPinHelp key={detail.ride.id} rideId={detail.ride.id}/>}{inTrip||arrived?<><form className="d-pin-verification" onSubmit={e=>{e.preventDefault();if(pin.length===4&&(!inTrip||within))void perform(()=>status(inTrip?'COMPLETED':'IN_PROGRESS'));}}><div><Icon name="lock"/><span><strong>Verify {inTrip?'drop-off':'pickup'} PIN</strong><small>Ask the rider {inTrip?'for their drop-off PIN':'when you meet'}</small></span></div><div className="d-pin-entry"><input aria-label={inTrip?'Drop-off PIN':'Pickup PIN'} inputMode="numeric" autoComplete="off" type="password" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))}/><div aria-hidden="true">{[0,1,2,3].map(i=><span key={i} className={pin.length===i?'focused':''}>{pin[i]?'•':''}</span>)}</div></div>{inTrip&&<small>Different from the pickup PIN</small>}</form><Button busy={busy} disabled={busy||pin.length!==4||Boolean(inTrip&&!within)} onClick={()=>void perform(()=>status(inTrip?'COMPLETED':'IN_PROGRESS'))}>{busy?'Verifying…':inTrip?'Verify PIN & end trip':'Verify & start trip'}</Button>{inTrip?<><small className="d-muted d-centred"><Icon name="shield"/>PIN and destination check required</small><Button secondary onClick={()=>setModal('exception')}><Icon name="info"/>Report a destination issue</Button></>:<div className="d-waiting"><Icon name="clock"/><span><strong>{remaining>0?'Free waiting '+waitTime:'Free waiting ended'}</strong><small>{waitingSummary(detail.pricing)}</small></span></div>}</>:<><RouteSummary detail={detail}/><div className="d-waiting"><Icon name="clock"/><span><strong>Waiting starts after arrival</strong><small>{waitingSummary(detail.pricing)}</small></span></div><div className="d-pin-required"><Icon name="lock"/>Pickup PIN required to start</div><Button busy={busy} disabled={busy} onClick={()=>void perform(async()=>{if(detail.ride.status==='DRIVER_ASSIGNED')await status('DRIVER_ARRIVING');await navigate();})}><Icon name="navigation"/>Navigate to pickup</Button><Button busy={busy} secondary disabled={busy||detail.ride.status==='DRIVER_ASSIGNED'} onClick={()=>void perform(()=>status('DRIVER_ARRIVED'))}>I've arrived</Button></>}{inTrip&&<button className="d-text-button" onClick={()=>void perform(navigate)}><Icon name="navigation"/>Navigate to destination</button>}</>:offer?<DriverOffer key={offer.id} offer={offer} now={now} pending={offerResponse} busy={busy}
   onRespond={action=>void perform(async()=>{
     if(Date.now()>=Date.parse(offer.expiresAt)){await refresh();return;}
     setOfferResponse(action);
     try{
       await api('/v1/drive/driver/offers/'+encodeURIComponent(offer.id)+'/'+action,'POST',
         action==='accept'?{expectedCommissionBps:offer.pricing.platformFeeBps??1500}:{});
       setDashboard((current:any)=>current?.offer?.id===offer.id?{...current,offer:null}:current);
     }catch(cause){
       await refresh();
       throw cause;
     }finally{setOfferResponse(null);}
     await refresh();
   })}/>:<div className="d-empty drive-availability-panel"><SeasonalGreeting/><h2>{profile?.availability==='ONLINE'?(availabilityMode==='LOCAL'?'Visible on the rider map':'Waiting for ride requests'):profileMissing?'Set up your driver account':'You’re offline'}</h2>{profileMissing&&<p>Submit your vehicle and documents for review.</p>}{availabilityMode==='CLOSED'&&<Notice>Driver availability is closed. Drive Operations can check the regional setup.</Notice>}{availabilityMode==='LOCAL'&&<Notice>Map preview is available for approved drivers. Live bookings are closed.</Notice>}{vehicleReviewPending&&<Notice><strong>Vehicle Verification Pending</strong><p>We’ll notify you when your documents have been reviewed.</p></Notice>}
 {activationLocked&&!vehicleReviewPending&&!profileMissing&&<Notice>Go online to check your eligibility and see any outstanding requirements.</Notice>}
<Button busy={busy} disabled={toggleDisabled} onClick={()=>{if(profileMissing||vehicleReviewPending){setVerificationStage(undefined);setModal('vehicle');}else void perform(availability);}}>{profileMissing?'Start application':vehicleReviewPending?'View application':profile?.availability==='ONLINE'?'Go offline':busy?'Checking…':'Go online'}</Button>{profile&&<details className="dd-offer-fare"><summary>Driver tools</summary> {profile&&<Button secondary onClick={()=>setModal('verification')}>View Verification Status</Button>}<button className="d-driver-vehicle-card" onClick={()=>{setVerificationStage(undefined);setModal('vehicle');}}><Car vehicle={profile?.vehicles?.find((v:any)=>v.active)} kind={profile?.vehicles?.find((v:any)=>v.active)?.rideClass}/><span><strong>Your vehicle</strong><small>Vehicle &amp; documents</small></span><Icon name="chevron"/></button>{profile?.approvalStatus==='APPROVED'&&<Button busy={busy} secondary disabled={busy} onClick={()=>{setDestination(destinationMode?{label:destinationMode.label,latitude:destinationMode.latitude,longitude:destinationMode.longitude}:null);setModal('destination');}}>{destinationMode?'Destination mode: '+destinationMode.label:'Set a driving destination'}</Button>}</details>}</div>}</section>
 {modal==='destination'&&<Modal title="Driving destination" onClose={()=>setModal('')}>
   <p>Search for a destination or select it on the map. New trip offers will end closer to it for the next two hours.</p>
   {error&&<Notice error>{error}</Notice>}
   <Address label="Destination" selected={destination} onSelect={setDestination} near={gps}/>
   <div className="d-destination-map">
     <DriveMap pickup={destination ?? gps} onPin={setDestination} showFitControl={false}/>
   </div>
   <Button busy={busy} disabled={busy||!destination} onClick={()=>destination&&void perform(()=>saveDestination(destination))}>Turn on destination mode</Button>
   {destinationMode&&<Button busy={busy} secondary disabled={busy} onClick={()=>void perform(()=>saveDestination(null))}>Turn off destination mode</Button>}
 </Modal>}
 {modal==='cancel'&&detail&&<Cancellation detail={detail} onClose={()=>setModal('')} onCancelled={()=>refresh()}/>}
 {modal==='verification'&&<Modal title="Verification status" onClose={()=>setModal('')}><DriverVerificationStatus canGoOnline={!activationLocked} approvalStatus={profile?.approvalStatus} onApplication={stage=>{setVerificationStage(stage);setModal('vehicle');}}/></Modal>}
 {modal==='vehicle'&&<Modal title="Driver application" onClose={()=>setModal('')}><Vehicle onSubmitted={submitted} initialStage={verificationStage}/></Modal>}
 {modal==='exception'&&detail&&<Modal title="Destination issue" onClose={()=>setModal('')}><p>Request Operations review if the destination is inaccessible or GPS is inaccurate. The drop-off PIN is still required.</p><label>Describe the issue<textarea minLength={10} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label><Button busy={busy} disabled={busy||reason.trim().length<10} onClick={()=>void perform(async()=>{await location();const r=await command<any>('/v1/drive/rides/'+detail.ride.id+'/location-exceptions',{reason});setNotice('Safe-stop review requested. Reference: '+r.id);setModal('');})}>Request review</Button></Modal>}</div>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
