const MAX_BYTES=3*1024*1024,CACHE='bazaara-drive-verified-audio-v1';
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export function createRecordingCache(){
 const memory=new Map();
 async function verify(bytes,sha256){
  if(bytes.byteLength<44||bytes.byteLength>MAX_BYTES||await digest(bytes)!==sha256)throw Error('Lilly recording integrity check failed.');
  const b=new Uint8Array(bytes);if(String.fromCharCode(...b.slice(0,4))!=='RIFF'||String.fromCharCode(...b.slice(8,12))!=='WAVE')throw Error('Lilly recording is not WAV audio.');
  return new Blob([bytes],{type:'audio/wav'});
 }
 async function load(path,sha256,signal){
  if(!/^\/drive-audio\/[a-z0-9._-]+\.wav$/.test(path)||path.includes('..')||!/^[a-f0-9]{64}$/.test(sha256))throw Error('Invalid Lilly recording reference.');
  const identity=path+'?sha256='+sha256;if(signal.aborted)throw new DOMException('Audio stopped.','AbortError');if(memory.has(identity))return memory.get(identity);
  let store;try{if(typeof caches!=='undefined')store=await caches.open(CACHE);}catch{}
  let blob;try{const cached=await store?.match(identity);if(cached)blob=await verify(await cached.arrayBuffer(),sha256);}catch{try{await store?.delete(identity);}catch{}}
  if(!blob){const response=await fetch(path,{cache:'no-cache',credentials:'same-origin',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(4000)])});
   if(!response.ok||Number(response.headers?.get('content-length'))>MAX_BYTES)throw Error('Lilly recording unavailable.');blob=await verify(await response.arrayBuffer(),sha256);if(signal.aborted)throw new DOMException('Audio stopped.','AbortError');
   try{if(store){await store.put(identity,new Response(blob));const keys=await store.keys();for(const old of keys.slice(0,Math.max(0,keys.length-64)))await store.delete(old);}}catch{}
  }
  if(signal.aborted)throw new DOMException('Audio stopped.','AbortError');memory.set(identity,blob);if(memory.size>64)memory.delete(memory.keys().next().value);return blob;
 }
 return{load,clear:()=>memory.clear()};
}
