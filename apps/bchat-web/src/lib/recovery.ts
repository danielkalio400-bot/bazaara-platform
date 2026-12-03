'use client';
import {api,BASE,API_BASE,upload} from "./client";
import {deviceGet,devicePut,deviceDelete,activeAccount} from "./device-store";
import {addPasskey,verifyPasskey,encode,decode} from "./passkeys";
export type KeyWrap={keyId:string;credentialId:string;salt:string;iv:string;ciphertext:string;method:'webauthn-prf'};
export type RecoveryPoint={id:string;keyId:string;bmail:string;storageProvider?:string;iv:string;bytes:number;sha256:string;createdAt:string;messageCount:number;mediaCount:number;mediaBytes:number;trigger:string;url?:string};
export type RecoveryInfo={storageProvider?:string;storageConfigured?:boolean;maxBackupBytes?:number;bmail:string|null;enabled:boolean;frequency:'daily'|'weekly';includeMedia:boolean;nextRunAt:string|null;lastRunAt:string|null;lastStatus:string;lastError:string|null;keyId?:string;keyWraps:KeyWrap[];history:RecoveryPoint[];lastVerifiedAt?:string|null;legacyReadableSnapshots:number;mediaBudgetBytes:number};
type DeviceKey={keyId:string;bmail:string;key:CryptoKey};
const k=(u:string,id:string)=>'recovery-key:'+u+':'+id;
const aad=(u:string,bmail:string,id:string)=>new TextEncoder().encode('bchat-recovery-v2|'+u+'|'+bmail+'|'+id);
export const recoveryInfo=()=>api.get<RecoveryInfo>(BASE+'/backup');
export async function hasRecoveryKey(u:string,id?:string){return !!id&&!!await deviceGet(k(u,id));}
async function unwrap(u:string,w:KeyWrap,bmail:string){
 const verified=await verifyPasskey(w.credentialId,decode(w.salt));if(!verified.prf)throw Error('This browser or passkey does not support the PRF extension needed for encrypted recovery. Use a supported device; your existing recovery points are kept.');
 const wrapping=await crypto.subtle.importKey('raw',verified.prf as BufferSource,{name:'AES-GCM'},false,['decrypt']);let raw:ArrayBuffer;try{raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(w.iv) as BufferSource,additionalData:aad(u,bmail,w.keyId)},wrapping,decode(w.ciphertext) as BufferSource);}catch{throw Error('This passkey could not unlock the recovery key.');}
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);new Uint8Array(raw).fill(0);verified.prf.fill(0);const local:DeviceKey={keyId:w.keyId,bmail,key};await devicePut(k(u,w.keyId),local);return local;
}
export async function prepareRecovery(u:string,info:RecoveryInfo){
 if(!info.bmail)throw Error('Link and verify an @bmail.com address in BazID first.');
 if(info.keyWraps.length){const selected=info.keyWraps.find(w=>w.keyId===info.keyId)??info.keyWraps[0]!;return unwrap(u,selected,info.bmail);}
 const known=await api.get<{credentials:{id:string}[]}>('/v1/bazid/recovery-passkeys');const credentialId=known.credentials[0]?.id??await addPasskey('BChat recovery passkey');const salt=crypto.getRandomValues(new Uint8Array(32)),verified=await verifyPasskey(credentialId,salt);
 if(!verified.prf)throw Error('The passkey was registered, but this device does not support PRF encryption. Cloud backup has not been enabled.');
 const raw=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12)),keyId=crypto.randomUUID();const wrapping=await crypto.subtle.importKey('raw',verified.prf as BufferSource,'AES-GCM',false,['encrypt']);const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(u,info.bmail,keyId)},wrapping,raw);
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);raw.fill(0);verified.prf.fill(0);await api.post(BASE+'/backup/keys',{keyId,credentialId:verified.credentialId,salt:encode(salt),iv:encode(iv),ciphertext:encode(ciphertext),method:'webauthn-prf'});const local:DeviceKey={keyId,bmail:info.bmail,key};await devicePut(k(u,keyId),local);return local;
}
export async function addRecoveryPasskey(u:string,info:RecoveryInfo){
 if(!info.bmail)throw Error('Verify your Bmail recovery identity first.');const old=info.keyWraps.find(w=>w.keyId===info.keyId)??info.keyWraps[0];if(!old)throw Error('Prepare encrypted recovery before adding another recovery passkey.');
 const unlocked=await verifyPasskey(old.credentialId,decode(old.salt));if(!unlocked.prf)throw Error('Use a PRF-capable device to verify the existing recovery passkey.');let raw:Uint8Array|null=null;
 try{const wrapping=await crypto.subtle.importKey('raw',unlocked.prf as BufferSource,'AES-GCM',false,['decrypt']);raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(old.iv) as BufferSource,additionalData:aad(u,info.bmail,old.keyId)},wrapping,decode(old.ciphertext) as BufferSource));
  const credentialId=await addPasskey('Additional BChat recovery passkey'),salt=crypto.getRandomValues(new Uint8Array(32)),next=await verifyPasskey(credentialId,salt);if(!next.prf)throw Error('The new passkey was registered but has no PRF support. Your original recovery passkey remains protected.');
  try{const iv=crypto.getRandomValues(new Uint8Array(12)),nextKey=await crypto.subtle.importKey('raw',next.prf as BufferSource,'AES-GCM',false,['encrypt']),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(u,info.bmail,old.keyId)},nextKey,raw as BufferSource);await api.post(BASE+'/backup/keys',{keyId:old.keyId,credentialId:next.credentialId,salt:encode(salt),iv:encode(iv),ciphertext:encode(ciphertext),method:'webauthn-prf'});
   const key=await crypto.subtle.importKey('raw',raw as BufferSource,'AES-GCM',false,['encrypt','decrypt']);await devicePut(k(u,old.keyId),{keyId:old.keyId,bmail:info.bmail,key});
  }finally{next.prf.fill(0);}
 }finally{raw?.fill(0);unlocked.prf.fill(0);}
}
let backingUp=false;
export async function backUp(u:string,trigger:'manual'|'scheduled'='manual',onProgress?:(message:string)=>void){
 if(backingUp)throw Error('An encrypted backup is already running on this device');backingUp=true;
 try{
  const info=await recoveryInfo();if(!info.bmail)throw Error('A verified @bmail.com address is required');if(info.storageProvider!=='bcloud'||!info.storageConfigured)throw Error('BCloud storage is not connected. Ask the administrator to configure it.');let key=info.keyId?await deviceGet<DeviceKey>(k(u,info.keyId)):null;
  if(!key){if(trigger==='scheduled')return false;key=await prepareRecovery(u,info);}
  if(key.bmail!==info.bmail)throw Error('The recovery address changed. Verify recovery before backing up.');
  onProgress?.('Preparing your accessible chat history…');const report=await api.get<{exportId:string;source:string;assets:{id:string;name:string;bytes:number;url:string;contentType:string}[]}>(BASE+'/backup/export',{headers:{'X-BChat-Account':u},maxRetries:0});
  const media:{id:string;name:string;contentType:string;data:string}[]=[];let mediaBytes=0;
  if(info.includeMedia){const total=report.assets.reduce((n,a)=>n+a.bytes,0);if(total>info.mediaBudgetBytes)throw Error('Included media exceeds the 32 MB browser recovery-point limit. Turn off media inclusion or use the large-media archive service. No incomplete backup was saved.');
   for(const a of report.assets){onProgress?.('Including '+a.name);const response=await fetch(a.url,{credentials:'include',headers:{'X-BChat-Account':u}});if(!response.ok)throw Error('Could not include '+a.name+'. Retry this backup.');const data=new Uint8Array(await response.arrayBuffer());if(data.length!==a.bytes)throw Error('Media changed during backup. Retry.');media.push({id:a.id,name:a.name,contentType:a.contentType,data:encode(data)});mediaBytes+=data.length;}
  }
  const iv=crypto.getRandomValues(new Uint8Array(12));onProgress?.('Encrypting on this device…');const payload=new TextEncoder().encode(JSON.stringify({format:'bchat-private-archive-v2',source:report.source,media}));const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(u,info.bmail,key.keyId)},key.key,payload);payload.fill(0);
  const file=new File([encrypted],'BChat-recovery-'+Date.now()+'.encrypted',{type:'application/octet-stream'});if(file.size>(info.maxBackupBytes??80*1024**2))throw Error('The encrypted recovery file exceeds the browser backup limit. Disable media inclusion and try again.');const assetId=await upload(file,n=>onProgress?.('Saving encrypted recovery point · '+n+'%'),u);await api.post(BASE+'/backup/points',{exportId:report.exportId,keyId:key.keyId,assetId,iv:encode(iv),trigger,mediaCount:media.length,mediaBytes},{headers:{'X-BChat-Account':u}});onProgress?.('Encrypted backup verified and saved in BCloud');return true;
 }finally{backingUp=false;}
}
export async function decryptPoint(u:string,id:string){
 const info=await recoveryInfo();const {point}=await api.get<{point:RecoveryPoint&{url:string}}>(BASE+'/backup/history/'+id);if(!info.bmail||point.bmail!==info.bmail)throw Error('The verified recovery account does not match this point.');let key=await deviceGet<DeviceKey>(k(u,point.keyId));
 if(!key){const wrap=info.keyWraps.find(w=>w.keyId===point.keyId);if(!wrap)throw Error('This recovery key has no available passkey');key=await unwrap(u,wrap,info.bmail);}else await verifyPasskey();
 const response=await fetch(point.url.startsWith('/v1/')?API_BASE+point.url:point.url,{credentials:'include',headers:{'X-BChat-Account':u}});if(!response.ok)throw Error('Encrypted recovery file is unavailable');const encrypted=await response.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encrypted)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==point.sha256)throw Error('The encrypted recovery point was modified. Restore was stopped.');
 let plaintext:ArrayBuffer;try{plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(point.iv) as BufferSource,additionalData:aad(u,info.bmail,point.keyId)},key.key,encrypted);}catch{throw Error('The recovery point could not be authenticated.');}const archive=JSON.parse(new TextDecoder().decode(plaintext));if(archive.format!=='bchat-private-archive-v2'||typeof archive.source!=='string')throw Error('Invalid recovery archive');return {archive,point};
}
export function startAutomaticRecovery(u:string,notice:(s:string)=>void){
 let stopped=false,busy=false,reported=false;const run=async()=>{if(stopped||busy||!navigator.onLine||activeAccount()!==u)return;busy=true;try{const info=await recoveryInfo();if(info.history.length&&info.keyId&&!await hasRecoveryKey(u,info.keyId)&&!reported){reported=true;notice('Encrypted recovery is ready for this device. Unlock it from Backup & Recovery.');}if(info.enabled&&info.nextRunAt&&Date.parse(info.nextRunAt)<=Date.now()&&await hasRecoveryKey(u,info.keyId))await backUp(u,'scheduled');}catch(e){if(!stopped&&!reported){reported=true;notice(e instanceof Error?e.message:'Automatic backup needs attention');}}finally{busy=false;}};
 const timer=setInterval(()=>void run(),60_000);window.addEventListener('online',run);void run();return()=>{stopped=true;clearInterval(timer);window.removeEventListener('online',run);};
}
