'use client';
import {AssistanceLinks} from './AssistanceContacts';
import {parseDriveAssistance,type DriveAssistanceDirectory} from '../../contracts/src/drive-assistance';
import {TRIP_RECOVERY_CONFIRMED} from './trip-recovery-refresh';
import {useRecoveryScope} from './TripRecoveryScope';
import {parseAssignedIdentity,type AssignedIdentity} from '../../contracts/src/drive-recovery-identity';
import {tripRecoveryCache} from './trip-recovery-cache';
import {useEffect,useState} from 'react';
import {api,errorText,DriveError} from './client';
import {Button,Notice} from './ui';
type Snapshot={assistance?:DriveAssistanceDirectory|null;assignedIdentity?:AssignedIdentity|null;assignmentStatus?:string;tripId:string;version:string;status:string;confirmedAt:string;readOnly:true;role?:'RIDER'|'DRIVER';cacheExpiresAt?:string|null;pickup?:{label:string};dropoff?:{label:string};acceptedFare?:{amountMinor:string;currency:'NGN'|'GHS'}};
export default function TripRecoveryStatus({tripId}:{tripId:string}) {
 const scope=useRecoveryScope();
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[state,setState]=useState('PENDING'),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[pendingRefresh,setPendingRefresh]=useState(false);
 useEffect(()=>{
  setSnapshot(null);setPendingRefresh(false);
  let closed=false,sequence=0,remoteConfirmed=false,accessLost=false,expiryTimer:ReturnType<typeof setTimeout>|undefined;
  // The account is supplied by an authenticated application read. A cache never
  // authenticates a user or creates workflow controls on an offline first launch.
  if(scope)void tripRecoveryCache().read(scope).then(cached=>{
   if(closed||remoteConfirmed||accessLost||!cached||cached.tripId!==tripId)return;
   setSnapshot(cached);setPendingRefresh(Boolean(cached.pendingRefresh));
   expiryTimer=setTimeout(()=>{if(!closed){setSnapshot(previous=>previous===cached?null:previous);setPendingRefresh(false);void tripRecoveryCache().remove(scope).catch(()=>undefined);}},Math.max(0,Date.parse(cached.cacheExpiresAt)-Date.now()));
  }).catch(()=>undefined);
  async function refresh(){
   if(closed)return;const current=++sequence;
   if(navigator.onLine===false){setState('FAILED');setError('Connection lost. The last confirmation may be outdated.');if(scope)void tripRecoveryCache().queueRefresh(scope,tripId).then(intent=>{if(!closed&&current===sequence)setPendingRefresh(Boolean(intent));}).catch(()=>undefined);return;}
   setState('PENDING');setError('');
   try{
    const value=await api<Snapshot>('/v1/drive/rides/'+encodeURIComponent(tripId)+'/recovery-snapshot');
    if(value.tripId!==tripId||value.readOnly!==true||typeof value.status!=='string'||!/^[A-Z_]{1,60}$/.test(value.status)||!/^[a-f0-9]{64}$/.test(value.version)||!Number.isFinite(Date.parse(value.confirmedAt))||(scope&&value.role!==undefined&&value.role!==scope.role))throw Error('Trip status could not be confirmed.');
    if(!closed&&current===sequence){
     remoteConfirmed=true;accessLost=false;if(expiryTimer)clearTimeout(expiryTimer);
     value.assistance=parseDriveAssistance(value.assistance);
     value.assignedIdentity=parseAssignedIdentity(value.assignedIdentity);
     setSnapshot(value);setPendingRefresh(false);setState('CONFIRMED');
     if(scope)void tripRecoveryCache().save(scope,value,value.cacheExpiresAt).catch(()=>undefined);
     window.dispatchEvent(new CustomEvent(TRIP_RECOVERY_CONFIRMED,{detail:tripId}));
    }
   }catch(e){if(!closed&&current===sequence){
    if(e instanceof DriveError&&[401,403,404].includes(e.status)){accessLost=true;setSnapshot(null);setPendingRefresh(false);if(scope)void tripRecoveryCache().remove(scope).catch(()=>undefined);}
    setError(errorText(e));setState('FAILED');
   }}
  }
  const offline=()=>{sequence++;setState('FAILED');setError('Connection lost. The last confirmation may be outdated.');};
  void refresh();window.addEventListener('online',refresh);window.addEventListener('offline',offline);
  return()=>{closed=true;sequence++;if(expiryTimer)clearTimeout(expiryTimer);window.removeEventListener('online',refresh);window.removeEventListener('offline',offline);};
 },[tripId,attempt,scope?.accountId,scope?.role]);
 const previousFare=snapshot?.acceptedFare&&/^\d{1,24}$/.test(snapshot.acceptedFare.amountMinor)?snapshot.acceptedFare.currency+' '+(BigInt(snapshot.acceptedFare.amountMinor)/100n).toLocaleString('en-NG')+'.'+(BigInt(snapshot.acceptedFare.amountMinor)%100n).toString().padStart(2,'0'):null;
 return <section aria-label="Confirmed trip recovery status"><p role="status">{state==='PENDING'?'Checking latest trip status…':state==='CONFIRMED'?'Server-confirmed trip status':'Current trip status is unconfirmed'}</p>{snapshot&&<p>Last confirmed: {snapshot.status.replaceAll('_',' ').toLowerCase()} · <time dateTime={snapshot.confirmedAt}>{new Date(snapshot.confirmedAt).toLocaleString()}</time>{state!=='CONFIRMED'?' (previous confirmation; may be outdated)':''}</p>}{state!=='CONFIRMED'&&snapshot?.pickup&&snapshot.dropoff&&previousFare&&<details><summary>Last confirmed trip information</summary><p>Pickup: {snapshot.pickup.label}</p><p>Destination: {snapshot.dropoff.label}</p><p>Accepted fare: {previousFare}</p>{snapshot.assignedIdentity?<><p>Driver when assigned: {snapshot.assignedIdentity.displayName}</p><p>Vehicle when assigned: {snapshot.assignedIdentity.vehicle.color} {snapshot.assignedIdentity.vehicle.make} {snapshot.assignedIdentity.vehicle.model} · {snapshot.assignedIdentity.vehicle.plateNumber}</p><p>Vehicle approval was recorded at assignment; reconnect to check current trip details.</p></>:snapshot.assignmentStatus==='HISTORICAL_ASSIGNMENT_UNAVAILABLE'&&<p>Historical assigned vehicle details are unavailable.</p>}<p>Read-only previous information; reconnect to check the current trip.</p></details>}<AssistanceLinks directory={snapshot?.assistance??null} previous={state!=='CONFIRMED'} validUntil={snapshot?.cacheExpiresAt}/>{pendingRefresh&&<p role="status">A read-only status refresh is waiting for a connection. No trip action or payment is queued.</p>}{error&&<Notice error>{error}</Notice>}<p>This check does not start, end, cancel or charge for a trip. PIN verification and payment require a server response.</p><Button secondary disabled={state==='PENDING'} onClick={()=>setAttempt(x=>x+1)}>Refresh confirmed trip status</Button></section>;
}
