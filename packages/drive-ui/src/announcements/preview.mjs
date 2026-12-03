import {CATALOG} from './catalog.mjs';

const STAGES=Object.freeze({MATCHING:'rider.searching',ACCEPTED:'rider.driver_on_way',ARRIVED:'rider.arrived',IN_PROGRESS:'rider.trip_started',DESTINATION:'rider.completion_pin',COMPLETED:'rider.trip_completed',CANCELLED:'rider.ride_cancelled'});
const ALLOWED=new Set([...Object.values(STAGES),'rider.approaching_destination','system.test']);

// One local preview session shares the live player but never the live heard history.
// Only events created here can pass the signed-out preview gate in the provider.
export function createPreviewAudio({enqueue,revalidate,unlock,onActive=()=>{},onUnlocked=()=>{},onError=()=>{},now=Date.now}){
 let active=false,disposed=false,generation=0,stage='',approach=false,serial=0;
 const owned=new WeakSet();
 function unlockFromTap(){
  const version=generation;
  try{Promise.resolve(unlock()).then(ok=>{if(!disposed&&active&&generation===version)onUnlocked(ok);},error=>{if(!disposed&&active&&generation===version)onError(error);});}
  catch(error){if(!disposed&&active&&generation===version)onError(error);}
 }
 function emit(id){
  if(!active||disposed||!ALLOWED.has(id))return;
  const version=generation,currentStage=stage;
  const event={...CATALOG[id],id,key:'demo-voice:'+version+':'+(++serial)+':'+id,priority:0,expiresAt:now()+30000,
   valid:()=>!disposed&&active&&version===generation&&(id==='system.test'||stage===currentStage)};
  owned.add(event);enqueue(event);
 }
 function begin(){if(disposed||active)return;active=true;generation++;stage='';approach=false;onActive();unlockFromTap();}
 function stop(){if(!active)return;active=false;generation++;stage='';approach=false;revalidate();onActive();}
 return{
  begin,stop,isActive:()=>active,owns:event=>owned.has(event),
  update(next,progress=0){
   if(!active||disposed)return;
   if(next!==stage){stage=next;approach=false;revalidate();emit(STAGES[stage]);}
   if(stage==='IN_PROGRESS'&&progress>=.5&&!approach){approach=true;emit('rider.approaching_destination');}
  },
  test(id='system.test'){if(!active||disposed||!['system.test','rider.trip_started'].includes(id))return;unlockFromTap();emit(id);},
  dispose(){stop();disposed=true;},
 };
}
