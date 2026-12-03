// Account-local, bounded visual deduplication. Never changes audio heard/replay state.
export function createCaptionGate(now=()=>Date.now()){
 const seen=new Set();
 return {accept(event){if(!event||event.navigation||typeof event.key!=='string'||!event.key||typeof event.title!=='string'||typeof event.text!=='string'||event.expiresAt<=now()||event.valid&&!event.valid()||seen.has(event.key))return null;seen.add(event.key);if(seen.size>250)seen.delete(seen.values().next().value);return{key:event.key,title:event.title,text:event.text};},clear(){seen.clear();}};
}
