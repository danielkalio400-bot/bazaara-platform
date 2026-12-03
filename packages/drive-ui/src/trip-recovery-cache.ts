import {parseDriveAssistance,type DriveAssistanceDirectory} from '../../contracts/src/drive-assistance';
import {parseAssignedIdentity,type AssignedIdentity} from '../../contracts/src/drive-recovery-identity';
// Optional read-only recovery storage. Only readable location labels and the accepted fare are cached; no coordinates, PINs, balances, tokens or
// command payloads are accepted. A cache read never confirms current trip state.
export type RecoveryScope = {accountId:string;role:'RIDER'|'DRIVER'};
export type CachedRecovery = {assistance?:DriveAssistanceDirectory|null;assignedIdentity?:AssignedIdentity|null;assignmentStatus?:string;tripId:string;version:string;status:string;confirmedAt:string;tripUpdatedAt:string;pickup:{label:string};dropoff:{label:string};acceptedFare:{amountMinor:string;currency:'NGN'|'GHS'};role:'RIDER'|'DRIVER';readOnly:true};
export type PendingRecoveryRefresh={id:string;kind:'READ_TRIP_STATUS';createdAt:string;expiresAt:string};
function refreshIntent(input:unknown,expiry:number,now:number):PendingRecoveryRefresh|null {if(!input||typeof input!=='object')return null;const v=input as Record<string,unknown>;if(typeof v.id!=='string'||!/^[-a-f0-9]{36}$/.test(v.id)||v.kind!=='READ_TRIP_STATUS'||typeof v.createdAt!=='string'||typeof v.expiresAt!=='string'||!Number.isFinite(Date.parse(v.createdAt))||Date.parse(v.createdAt)>now+5000||Date.parse(v.createdAt)>=expiry||Date.parse(v.expiresAt)!==expiry)return null;return{id:v.id,kind:v.kind,createdAt:v.createdAt,expiresAt:v.expiresAt};}
type Envelope = {key:CryptoKey;iv:Uint8Array;sealed:ArrayBuffer;expiresAt:number};
type Store = {read:(id:string)=>Promise<Envelope|undefined>;write:(id:string,value:Envelope)=>Promise<void>;remove:(id:string)=>Promise<void>;clear:()=>Promise<void>};
const MAX_TTL_MS=86400000;
export function recoveryValue(input:unknown,scope:RecoveryScope):CachedRecovery|null {
 if(!input||typeof input!=='object')return null;
 const v=input as Record<string,unknown>;
 if(typeof v.tripId!=='string'||!v.tripId||v.tripId.length>120||typeof v.version!=='string'||!/^[a-f0-9]{64}$/.test(v.version)||typeof v.status!=='string'||!/^[A-Z_]{1,60}$/.test(v.status)||typeof v.confirmedAt!=='string'||!Number.isFinite(Date.parse(v.confirmedAt))||typeof v.tripUpdatedAt!=='string'||!Number.isFinite(Date.parse(v.tripUpdatedAt))||v.readOnly!==true||v.role!==scope.role)return null;
 const assignedIdentity=v.assignedIdentity==null?null:parseAssignedIdentity(v.assignedIdentity);
 if(v.assignedIdentity!=null&&!assignedIdentity)return null;
 const assignmentStatus=['CAPTURED_AT_ACCEPTANCE','HISTORICAL_ASSIGNMENT_UNAVAILABLE','NOT_ASSIGNED'].includes(String(v.assignmentStatus))?String(v.assignmentStatus):undefined;
 const label=(input:unknown)=>input&&typeof input==='object'&&typeof (input as {label?:unknown}).label==='string'&&String((input as {label:string}).label).length<=240?{label:(input as {label:string}).label}:null;
 const pickup=label(v.pickup),dropoff=label(v.dropoff),fare=v.acceptedFare as Record<string,unknown>|undefined;
 if(!pickup||!dropoff||!fare||typeof fare.amountMinor!=='string'||!/^\d{1,24}$/.test(fare.amountMinor)||(fare.currency!=='NGN'&&fare.currency!=='GHS'))return null;
 return {...(v.assistance!==undefined?{assistance:parseDriveAssistance(v.assistance)}:{}),...(v.assignedIdentity!==undefined?{assignedIdentity}:{}),...(assignmentStatus?{assignmentStatus}:{}),tripId:v.tripId,version:v.version,status:v.status,confirmedAt:v.confirmedAt,tripUpdatedAt:v.tripUpdatedAt,pickup,dropoff,acceptedFare:{amountMinor:fare.amountMinor,currency:fare.currency},role:scope.role,readOnly:true};
}
export function createRecoveryCache(store:Store,cryptoApi:Crypto,now=()=>Date.now()) {
 // Serialize encryption/storage with clearing so late writes cannot survive logout.
 let tail:Promise<unknown>=Promise.resolve();
 const enqueue=<T>(action:()=>Promise<T>)=>{const next=tail.catch(()=>undefined).then(action);tail=next;return next;};
 async function scopeId(scope:RecoveryScope){if(!scope.accountId||scope.accountId.length>160)throw Error('No recovery account.');return Array.from(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['drive-recovery-v1',scope.role,scope.accountId])))),n=>n.toString(16).padStart(2,'0')).join('');}
 return {
  save(scope:RecoveryScope,input:unknown,expiresAt:unknown){return enqueue(async()=>{
   const id=await scopeId(scope),value=recoveryValue(input,scope),expiry=typeof expiresAt==='string'?Date.parse(expiresAt):NaN;
   if(!value||!Number.isFinite(expiry)||expiry<=now()||expiry>now()+MAX_TTL_MS||Date.parse(value.confirmedAt)>now()+5000||expiry-Date.parse(value.confirmedAt)>MAX_TTL_MS){await store.remove(id);return;}
   const existing=await store.read(id);
   if(existing&&existing.expiresAt>now())try{
    const decoded=JSON.parse(new TextDecoder().decode(await cryptoApi.subtle.decrypt({name:'AES-GCM',iv:existing.iv as Uint8Array<ArrayBuffer>,additionalData:new TextEncoder().encode(id)},existing.key,existing.sealed)));
    const previous=recoveryValue(decoded.value,scope);
    const pending=refreshIntent(decoded.pendingRefresh,existing.expiresAt,now());
    if(previous?.tripId===value.tripId&&pending&&Date.parse(value.confirmedAt)<Date.parse(pending.createdAt))return;
    if(previous&&decoded.expiresAt===existing.expiresAt&&previous.tripId===value.tripId&&(Date.parse(previous.tripUpdatedAt)>Date.parse(value.tripUpdatedAt)||(previous.tripUpdatedAt===value.tripUpdatedAt&&Date.parse(previous.confirmedAt)>Date.parse(value.confirmedAt))))return;
   }catch{/* Replace unreadable optional storage with this fresh server snapshot. */}
   const key=await cryptoApi.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=cryptoApi.getRandomValues(new Uint8Array(12));
   const sealed=await cryptoApi.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)},key,new TextEncoder().encode(JSON.stringify({value,expiresAt:expiry})));
   await store.write(id,{key,iv,sealed,expiresAt:expiry});
  });},
  read(scope:RecoveryScope){return enqueue(async()=>{
   const id=await scopeId(scope),entry=await store.read(id);if(!entry)return null;
   try{
    if(!Number.isFinite(entry.expiresAt)||entry.expiresAt<=now()||entry.expiresAt>now()+MAX_TTL_MS)throw Error('Expired recovery.');
    const raw=await cryptoApi.subtle.decrypt({name:'AES-GCM',iv:entry.iv as Uint8Array<ArrayBuffer>,additionalData:new TextEncoder().encode(id)},entry.key,entry.sealed);
    const decoded=JSON.parse(new TextDecoder().decode(raw));
    if(decoded.expiresAt!==entry.expiresAt)throw Error('Recovery expiry changed.');
    const value=recoveryValue(decoded.value,scope);
    if(!value||Date.parse(value.confirmedAt)>now()+5000||entry.expiresAt-Date.parse(value.confirmedAt)>MAX_TTL_MS)throw Error('Invalid recovery.');
    const pendingRefresh=decoded.pendingRefresh===undefined?undefined:refreshIntent(decoded.pendingRefresh,entry.expiresAt,now());
    if(decoded.pendingRefresh!==undefined&&!pendingRefresh)throw Error('Invalid pending recovery check.');
    return {...value,cacheExpiresAt:new Date(entry.expiresAt).toISOString(),...(pendingRefresh?{pendingRefresh}:{})};
   }catch{await store.remove(id);return null;}
  });},
  queueRefresh(scope:RecoveryScope,tripId:string){return enqueue(async()=>{
   const id=await scopeId(scope),entry=await store.read(id);if(!entry)return null;
   try{
    if(entry.expiresAt<=now()||entry.expiresAt>now()+MAX_TTL_MS)throw Error('Expired recovery intent.');
    const decoded=JSON.parse(new TextDecoder().decode(await cryptoApi.subtle.decrypt({name:'AES-GCM',iv:entry.iv as Uint8Array<ArrayBuffer>,additionalData:new TextEncoder().encode(id)},entry.key,entry.sealed)));
    const value=recoveryValue(decoded.value,scope);
    if(!value||decoded.expiresAt!==entry.expiresAt||entry.expiresAt-Date.parse(value.confirmedAt)>MAX_TTL_MS)throw Error('Invalid recovery intent.');
    if(value.tripId!==tripId)return null;
    const existing=refreshIntent(decoded.pendingRefresh,entry.expiresAt,now());if(existing)return existing;
    const pendingRefresh:PendingRecoveryRefresh={id:cryptoApi.randomUUID(),kind:'READ_TRIP_STATUS',createdAt:new Date(now()).toISOString(),expiresAt:new Date(entry.expiresAt).toISOString()};
    const iv=cryptoApi.getRandomValues(new Uint8Array(12));const sealed=await cryptoApi.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)},entry.key,new TextEncoder().encode(JSON.stringify({value,expiresAt:entry.expiresAt,pendingRefresh})));
    await store.write(id,{...entry,iv,sealed});return pendingRefresh;
   }catch{await store.remove(id);return null;}
  });},
  remove(scope:RecoveryScope){return enqueue(async()=>store.remove(await scopeId(scope)));},
  clear(){return enqueue(()=>store.clear());},
 };
}
async function database(){return new Promise<IDBDatabase>((resolve,reject)=>{
 if(typeof indexedDB==='undefined'){reject(Error('Recovery storage unavailable.'));return;}
 const req=indexedDB.open('bazaara-drive-recovery-v1',1);req.onupgradeneeded=()=>{req.result.createObjectStore('snapshots');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Recovery storage blocked.'));
});}
async function transaction<T>(mode:IDBTransactionMode,action:(store:IDBObjectStore)=>IDBRequest<T>){const db=await database();try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction('snapshots',mode),request=action(tx.objectStore('snapshots'));let value:T;request.onsuccess=()=>{value=request.result;};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Recovery storage aborted.'));});}finally{db.close();}}
let browserCache:ReturnType<typeof createRecoveryCache>|undefined;
const unavailableCache={save:async(_scope:RecoveryScope,_value:unknown,_expires:unknown)=>{},read:async(_scope:RecoveryScope)=>null,queueRefresh:async(_scope:RecoveryScope,_tripId:string)=>null,remove:async(_scope:RecoveryScope)=>{},clear:async()=>{}};
export function tripRecoveryCache(){
 if(typeof crypto==='undefined'||!crypto.subtle)return unavailableCache;
 if(!browserCache)browserCache=createRecoveryCache({read:id=>transaction('readonly',s=>s.get(id)),write:async(id,value)=>{await transaction('readwrite',s=>s.put(value,id));},remove:async id=>{await transaction('readwrite',s=>s.delete(id));},clear:async()=>{await transaction('readwrite',s=>s.clear());}},crypto);
 return browserCache;
}
