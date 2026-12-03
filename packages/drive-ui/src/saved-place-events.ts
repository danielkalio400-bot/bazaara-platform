'use client';
import {useEffect} from 'react';
import {api,errorText} from './client';
import {validAccountPoint} from './account-data';
import type {Point} from './model';
export const SAVED_PLACES_CHANGED='bazaara-drive:saved-places-changed';
const channelName='bazaara-drive:saved-places:v1';
type Saved=Point&{id:string;name:string};
export function savedPlacesChanged(){
 window.dispatchEvent(new Event(SAVED_PLACES_CHANGED));
 // Invalidation hints only; names, IDs and addresses never cross this channel.
 try{const channel=new BroadcastChannel(channelName);channel.postMessage('changed');channel.close();}catch{}
}
export function subscribeSavedPlaces(loadPlaces:()=>Promise<{places:Saved[]}>,onPlaces:(places:Saved[])=>void,onError:(message:string)=>void){
 const host=window,doc=document;
 let stopped=false,version=0,timer:ReturnType<typeof setTimeout>|undefined,channel:BroadcastChannel|undefined;
 async function load(){const request=++version;try{const result=await loadPlaces();if(!stopped&&version===request)onPlaces(result.places.filter(validAccountPoint));}catch(cause){if(!stopped&&version===request){onPlaces([]);onError('Saved places could not be refreshed. '+errorText(cause));}}}
 const refresh=()=>{++version;if(timer)clearTimeout(timer);timer=setTimeout(()=>void load(),100);};
 const visible=()=>{if(doc.visibilityState==='visible')refresh();};
 // Also reconcile another device's changes when no realtime connection exists.
 const interval=setInterval(visible,30000);
 void load();host.addEventListener(SAVED_PLACES_CHANGED,refresh);host.addEventListener('focus',refresh);host.addEventListener('online',refresh);doc.addEventListener('visibilitychange',visible);
 try{channel=new BroadcastChannel(channelName);channel.onmessage=event=>{if(event.data==='changed')refresh();};}catch{}
 return()=>{stopped=true;++version;if(timer)clearTimeout(timer);clearInterval(interval);channel?.close();host.removeEventListener(SAVED_PLACES_CHANGED,refresh);host.removeEventListener('focus',refresh);host.removeEventListener('online',refresh);doc.removeEventListener('visibilitychange',visible);};
}
export function useSavedPlacesRefresh(signed:boolean,onPlaces:(places:Saved[])=>void,onError:(message:string)=>void){
 useEffect(()=>{
  if(!signed){onPlaces([]);return;}
  return subscribeSavedPlaces(()=>api<{places:Saved[]}>('/v1/drive/saved-places'),onPlaces,onError);
 },[signed,onPlaces,onError]);
}
