'use client';
import {api} from "./client";
export const encode=(value:ArrayBuffer|Uint8Array)=>{const b=value instanceof Uint8Array?value:new Uint8Array(value);let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
export const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const base='/v1/bazid/recovery-passkeys';
function serialize(c:PublicKeyCredential){const r=c.response;const extensions=c.getClientExtensionResults() as any;
 // PRF output is an encryption secret. NEVER send it to the verification server.
 const clientExtensionResults={...extensions,...extensions.prf?{prf:{enabled:!!extensions.prf.enabled}}:{}};
 return {id:c.id,rawId:encode(c.rawId),type:c.type,authenticatorAttachment:c.authenticatorAttachment,clientExtensionResults,response:r instanceof AuthenticatorAttestationResponse?{clientDataJSON:encode(r.clientDataJSON),attestationObject:encode(r.attestationObject),transports:r.getTransports()}:{clientDataJSON:encode(r.clientDataJSON),authenticatorData:encode((r as AuthenticatorAssertionResponse).authenticatorData),signature:encode((r as AuthenticatorAssertionResponse).signature),userHandle:(r as AuthenticatorAssertionResponse).userHandle?encode((r as AuthenticatorAssertionResponse).userHandle!):undefined}};
}
export async function addPasskey(label='This device'){
 if(!isSecureContext||!navigator.credentials)throw Error('BazID passkeys require HTTPS or localhost and a supported browser.');const {ceremonyId,options}=await api.post<{ceremonyId:string;options:any}>(base+'/registration/options',{});
 let c:PublicKeyCredential|null;try{c=await navigator.credentials.create({publicKey:{...options,challenge:decode(options.challenge),user:{...options.user,id:decode(options.user.id)},excludeCredentials:options.excludeCredentials?.map((c:any)=>({...c,id:decode(c.id)})),extensions:{prf:{}} as any}}) as PublicKeyCredential|null;}catch(e){if(e instanceof DOMException&&e.name==='InvalidStateError')throw Error('This authenticator already holds your BazID passkey. Use a different authenticator or device to add another.');throw e;}if(!c)throw Error('Passkey creation was cancelled');await api.post(base+'/registration/verify',{ceremonyId,label,response:serialize(c)});return c.id;
}
export async function verifyPasskey(credentialId?:string,salt?:Uint8Array){
 const {ceremonyId,options}=await api.post<{ceremonyId:string;options:any}>(base+'/authentication/options',credentialId?{credentialId}:{});const c=await navigator.credentials.get({publicKey:{...options,challenge:decode(options.challenge),allowCredentials:options.allowCredentials?.map((c:any)=>({...c,id:decode(c.id)})),...salt?{extensions:{prf:{eval:{first:salt}}} as any}:{}}}) as PublicKeyCredential|null;if(!c)throw Error('Passkey verification was cancelled');await api.post(base+'/authentication/verify',{ceremonyId,response:serialize(c)});
 const first=(c.getClientExtensionResults() as any).prf?.results?.first as ArrayBuffer|undefined;return {credentialId:c.id,prf:first?new Uint8Array(first):null};
}
