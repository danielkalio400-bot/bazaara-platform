'use client';
import {useEffect,useRef} from 'react';
export const TRIP_RECOVERY_CONFIRMED='bazaara-drive:trip-recovery-confirmed';
export function subscribeTripRecoveryRefresh(host:EventTarget,read:()=>Promise<void>,currentTrip:()=>string|null){
 let closed=false,busy=false,queued=false,timer:ReturnType<typeof setTimeout>|undefined;
 async function run(){if(closed)return;if(busy){queued=true;return;}busy=true;try{await read();}catch{}finally{busy=false;if(queued&&!closed){queued=false;schedule();}}}
 function schedule(){if(closed)return;if(timer)clearTimeout(timer);timer=setTimeout(()=>void run(),100);}
 const confirmed=(event:Event)=>{const id=(event as CustomEvent<unknown>).detail;if(typeof id==='string'&&id.length<=120&&id===currentTrip())schedule();};
 host.addEventListener(TRIP_RECOVERY_CONFIRMED,confirmed);host.addEventListener('online',schedule);
 return()=>{closed=true;queued=false;if(timer)clearTimeout(timer);host.removeEventListener(TRIP_RECOVERY_CONFIRMED,confirmed);host.removeEventListener('online',schedule);};
}
export function useTripRecoveryRefresh(signed:boolean,read:()=>Promise<void>,tripId:()=>string|null){const latest=useRef({read,tripId});latest.current={read,tripId};useEffect(()=>{if(!signed)return;return subscribeTripRecoveryRefresh(window,()=>latest.current.read(),()=>latest.current.tripId());},[signed]);}
