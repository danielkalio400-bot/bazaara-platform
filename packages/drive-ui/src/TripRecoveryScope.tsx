'use client';
import {createContext,useContext,useEffect,useRef,type ReactNode} from 'react';
import {tripRecoveryCache,type RecoveryScope} from './trip-recovery-cache';
const Context=createContext<RecoveryScope|null>(null);
export const useRecoveryScope=()=>useContext(Context);
export function TripRecoveryScope({accountId,role,children}:{accountId:string|null;role:'RIDER'|'DRIVER';children:ReactNode}){
 const previous=useRef<RecoveryScope|null>(null);
 useEffect(()=>{const old=previous.current;if(old&&(old.accountId!==accountId||old.role!==role))void tripRecoveryCache().remove(old).catch(()=>undefined);previous.current=accountId?{accountId,role}:null;},[accountId,role]);
 return <Context.Provider value={accountId?{accountId,role}:null}>{children}</Context.Provider>;
}

export function useTerminalRecoveryCleanup(isTerminal:boolean){const scope=useRecoveryScope();useEffect(()=>{if(isTerminal&&scope)void tripRecoveryCache().remove(scope).catch(()=>undefined);},[isTerminal,scope?.accountId,scope?.role]);}

// Warm the optional cache from the participant endpoint while the existing trip
// screen is active; never restore cached data into booking or trip-action state.
export function useActiveTripRecoveryCache(tripId:string|null,status:string|null){
 const scope=useRecoveryScope();
 useEffect(()=>{
  if(!scope||!tripId)return;
  let closed=false,sequence=0;
  async function read(){
   if(closed||navigator.onLine===false)return;const request=++sequence;
   try{
    const {api,DriveError}=await import('./client');
    try{const value=await api<{tripId:string;cacheExpiresAt?:string|null}>('/v1/drive/rides/'+encodeURIComponent(tripId!)+'/recovery-snapshot');if(!closed&&request===sequence&&value.tripId===tripId)void tripRecoveryCache().save(scope!,value,value.cacheExpiresAt).catch(()=>undefined);}
    catch(error){if(!closed&&request===sequence&&error instanceof DriveError&&[401,403,404].includes(error.status))void tripRecoveryCache().remove(scope!).catch(()=>undefined);}
   }catch{/* Recovery storage cannot block or alter the current trip. */}
  }
  void read();window.addEventListener('online',read);
  return()=>{closed=true;sequence++;window.removeEventListener('online',read);};
 },[tripId,status,scope?.accountId,scope?.role]);
}
