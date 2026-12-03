/** A common policy for web adapters. Native BOS adapters must enforce the same priority. */
export function createAudioFocus(){
 const leases=new Map(),listeners=new Set();let mode='none';
 const publish=()=>{const next=[...leases.values()].some(l=>l==='call'||l==='safety')?'interrupt':leases.size?'duck':'none';if(next!==mode){mode=next;for(const listener of listeners)listener(mode);}};
 return {get mode(){return mode;},acquire(id,reason){if(typeof id!=='string'||!['guidance','assistant','message','call','safety'].includes(reason))throw Error('Invalid audio focus request.');leases.set(id,reason);publish();let released=false;return ()=>{if(released)return;released=true;leases.delete(id);publish();};},subscribe(listener){listeners.add(listener);listener(mode);return()=>listeners.delete(listener);},clear(){leases.clear();publish();}};
}
