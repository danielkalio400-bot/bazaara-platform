'use client';
import {activeAccount,deviceGet,devicePut,deviceDelete} from "./device-store";
import {ApiClient,ApiError,type ApiRequestOptions} from '@bazaara/api-client';
import {downloadText} from "../../../../packages/bchat-core/src/index";
class BChatClient extends ApiClient {
 override async request<T>(path:string,options:ApiRequestOptions={}):Promise<T>{
  const owner=activeAccount(),headers=new Headers(options.headers),sessionRequest=path==='/v1/social/me'||path.endsWith('/health');
  if(owner&&!sessionRequest&&!headers.has('X-BChat-Account'))headers.set('X-BChat-Account',owner);
  const controller=new AbortController(),cancel=()=>controller.abort(options.signal?.reason);
  if(options.signal?.aborted)cancel();else options.signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>controller.abort(new DOMException('BChat took too long to respond. Try again.','TimeoutError')),path.includes('/nova/')?100_000:path.includes('/backup/')?90_000:20_000);
  try{return await super.request<T>(path,{...options,cache:options.cache??'no-store',headers,signal:controller.signal});}
  catch(e){
   if(!sessionRequest&&(e as {status?:number}).status===401&&owner&&owner===activeAccount())window.dispatchEvent(new Event('bchat:signedout'));
   if(options.signal?.aborted)throw e;
   if(controller.signal.aborted)throw new ApiError({status:504,code:'BCHAT_TIMEOUT',message:'BChat took too long to respond. Try again.'});
   if(e instanceof TypeError)throw new ApiError({status:503,code:'BCHAT_UNAVAILABLE',message:'Cannot reach the BChat server. Try again shortly.'});
   throw e;
  }finally{clearTimeout(timer);options.signal?.removeEventListener('abort',cancel);}
 }
}
export const API_BASE=(typeof window==='undefined'?'http://localhost:3013':window.location.origin)+'/api/bchat';
export const api=new BChatClient({baseUrl:API_BASE,credentials:'include'});
export const BASE='/v1/bchat/v2';
export type BChatAutomationPolicy={retryUploads:boolean;adaptiveMedia:boolean;autoStorageCleanup:boolean;autoCallRecovery:boolean;backupHealth:boolean;cleanupIntervalHours:12|24|72|168;lastCleanupAt:string|null;lastCleanupRemoved:number;lastCleanupBytes:number;lastError:string|null};
const AUTOMATION_KEY=()=> 'bchat:automation:v5:'+activeAccount();
const AUTOMATION_DEFAULT:BChatAutomationPolicy={retryUploads:true,adaptiveMedia:true,autoStorageCleanup:true,autoCallRecovery:true,backupHealth:true,cleanupIntervalHours:24,lastCleanupAt:null,lastCleanupRemoved:0,lastCleanupBytes:0,lastError:null};
export function automationPolicy():BChatAutomationPolicy{if(typeof window==='undefined')return AUTOMATION_DEFAULT;try{return {...AUTOMATION_DEFAULT,...JSON.parse(localStorage.getItem(AUTOMATION_KEY())||'{}')}}catch{return AUTOMATION_DEFAULT;}}
export function cacheAutomationPolicy(policy:BChatAutomationPolicy){if(typeof window!=='undefined')localStorage.setItem(AUTOMATION_KEY(),JSON.stringify(policy));}
export async function syncAutomationPolicy(){const r=await api.get<{policy:BChatAutomationPolicy}>(BASE+'/automation');cacheAutomationPolicy(r.policy);return r.policy;}
export async function updateAutomationPolicy(change:Partial<Pick<BChatAutomationPolicy,'retryUploads'|'adaptiveMedia'|'autoStorageCleanup'|'autoCallRecovery'|'backupHealth'|'cleanupIntervalHours'>>){const r=await api.patch<{policy:BChatAutomationPolicy}>(BASE+'/automation',change);cacheAutomationPolicy(r.policy);return r.policy;}

type UploadReservation={id:string;uploadUrl:string;chunkUrl:string;statusUrl:string;chunkSize:number};
const UPLOAD_MAX=2*1024**3;
async function fingerprint(file:File,u:string){const first=await file.slice(0,1024*1024).arrayBuffer(),last=await file.slice(Math.max(0,file.size-1024*1024)).arrayBuffer();const metadata=new TextEncoder().encode(file.name+'|'+file.size+'|'+file.type);const b=new Uint8Array(metadata.length+first.byteLength+last.byteLength);b.set(metadata);b.set(new Uint8Array(first),metadata.length);b.set(new Uint8Array(last),metadata.length+first.byteLength);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');return 'upload-resume:'+u+':'+hash;}
export async function upload(file:File,onProgress?:(percent:number)=>void,accountId=activeAccount(),signal?:AbortSignal){
 if(!accountId)throw Error('Sign in before uploading');if(!file.size||file.size>UPLOAD_MAX)throw Error('Choose a file between 1 byte and 2 GB.');
 const resumeId=await fingerprint(file,accountId),headers={'X-BChat-Account':accountId};let reservation=await deviceGet<UploadReservation>(resumeId);
 const getStatus=async(r:UploadReservation)=>api.get<{status:string;uploadedBytes:number;complete:boolean}>(r.statusUrl,{headers,signal,maxRetries:0});
 let current:null|{status:string;uploadedBytes:number;complete:boolean}=null;
 if(reservation){try{current=await getStatus(reservation);}catch(e){if((e as {status?:number}).status===404){await deviceDelete(resumeId);reservation=null;}else throw e;}}
 if(!reservation){reservation=await api.post<UploadReservation>(BASE+'/uploads',{name:file.name,contentType:file.type.split(';')[0]?.trim().toLowerCase()||'application/octet-stream',byteSize:file.size},{headers,signal,maxRetries:0});await devicePut(resumeId,reservation);}
 if(current?.complete){onProgress?.(100);return reservation.id;}
 let offset=current?.uploadedBytes??0,failures=0;
 const connection=(navigator as Navigator&{connection?:{effectiveType?:string;saveData?:boolean}}).connection;
 // Bandwidth chooses chunk size, never silently changes a selected photo resolution.
 const chunkSize=!automationPolicy().adaptiveMedia?reservation.chunkSize??8*1024*1024:connection?.saveData||/^(2g|slow-2g)$/.test(connection?.effectiveType??'')?256*1024:connection?.effectiveType==='3g'?1024*1024:reservation.chunkSize??8*1024*1024;
 onProgress?.(Math.round(offset/file.size*100));
 while(offset<file.size){if(signal?.aborted)throw Error('Upload cancelled');const end=Math.min(file.size,offset+chunkSize);try{
  const r=await fetch(API_BASE+reservation.chunkUrl,{method:'PUT',credentials:'include',headers:{...headers,'Content-Type':'application/octet-stream','X-Upload-Offset':String(offset),'X-Upload-Final':String(end===file.size)},body:file.slice(offset,end),signal});const result=await r.json().catch(()=>null);
  if(r.status===409&&Number.isSafeInteger(result?.uploadedBytes)){offset=result.uploadedBytes;failures++;if(failures>8)throw Error('Upload is busy on another device. Retry shortly.');continue;}
  if(!r.ok){const e=Error(result?.error?.message||'Upload failed ('+r.status+')') as Error&{status:number};e.status=r.status;throw e;}
  if(!Number.isSafeInteger(result?.uploadedBytes)||result.uploadedBytes<=offset||result.uploadedBytes>file.size)throw Error('The server did not confirm the uploaded chunk');offset=result.uploadedBytes;failures=0;onProgress?.(Math.round(offset/file.size*100));
 }catch(e){failures++;const status=Number((e as {status?:number}).status??0);if(signal?.aborted||!navigator.onLine||!automationPolicy().retryUploads||failures>3||status>=400&&status<500&&![408,409,429].includes(status))throw e;await new Promise(r=>setTimeout(r,Math.min(8000,600*2**failures)));const actual=await getStatus(reservation);offset=actual.uploadedBytes;if(actual.complete){onProgress?.(100);return reservation.id;}}
 }
 // Keep a small owner-scoped completed reservation so a lost message response can safely retry.
 return reservation.id;
}

const encode=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(password:string,salt:Uint8Array){if(password.length<12)throw Error('Use a passphrase of at least 12 characters.');const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt as BufferSource,iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export async function encryptedBackup(password:string){const report=await api.get(BASE+'/account/export');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(password,salt),new TextEncoder().encode(JSON.stringify(report)));const array=new Uint8Array(ciphertext);let b64='';for(let i=0;i<array.length;i+=32768)b64+=String.fromCharCode(...array.subarray(i,i+32768));downloadText('BChat-encrypted-account-backup.json',JSON.stringify({format:'bchat-encrypted-v1',salt:encode(salt),iv:encode(iv),ciphertext:btoa(b64)}),'application/json');}
export async function restoreBackup(file:File,password:string){if(file.size>10*1024**2)throw Error('Backup is limited to 10 MB.');const envelope=JSON.parse(await file.text());if(envelope.format!=='bchat-encrypted-v1'||typeof envelope.salt!=='string'||typeof envelope.iv!=='string'||typeof envelope.ciphertext!=='string')throw Error('Invalid BChat encrypted backup.');let raw:ArrayBuffer;try{raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(envelope.iv)},await key(password,decode(envelope.salt)),decode(envelope.ciphertext));}catch{throw Error('The passphrase is incorrect or the backup was modified.');}return api.post(BASE+'/account/restore',JSON.parse(new TextDecoder().decode(raw)));}
export async function lockHash(password:string,salt:string){const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:310000,hash:'SHA-256'},material,256);return encode(new Uint8Array(bits));}
export async function optimizedImage(file:File,quality:'standard'|'original',rotate=0){if(!file.type.startsWith('image/')||file.type==='image/gif'||file.type==='image/svg+xml')return file;
 const connection=(typeof navigator!=='undefined'?(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection:undefined);const constrained=!!connection&&(connection.saveData===true||/^(slow-2g|2g)$/.test(connection.effectiveType??''));const effectiveQuality=quality;
 const image=await createImageBitmap(file);try{const maxEdge=effectiveQuality==='standard'?2048:3840;const longest=Math.max(image.width,image.height);const scale=Math.min(1,maxEdge/longest);if(scale===1&&!rotate)return file;const w=Math.round(image.width*scale),h=Math.round(image.height*scale);const canvas=document.createElement('canvas');canvas.width=rotate%180?h:w;canvas.height=rotate%180?w:h;const c=canvas.getContext('2d');if(!c)throw Error('Photo processing is unavailable');c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';c.translate(canvas.width/2,canvas.height/2);c.rotate(rotate*Math.PI/180);c.drawImage(image,-w/2,-h/2,w,h);const outputType=file.type==='image/png'?'image/png':'image/jpeg';const encodeQuality=effectiveQuality==='standard'?0.90:0.95;const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not encode photo')),outputType,encodeQuality));return new File([blob],file.name.replace(/\.[^.]+$/,'')+(outputType==='image/png'?'.png':'.jpg'),{type:outputType});}finally{image.close();}}
