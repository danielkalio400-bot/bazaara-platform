'use client';
import {useEffect,useRef,useState,type SetStateAction} from 'react';
import {STORAGE,validators,readStored,mergeData,type parseImport,type Data} from '../lib/booking.mjs';
import {emptyData,equal,validData,validSnapshot,validCache,mergeSnapshots,resolveConflict,importDeviceData,type Cache,type Conflict} from '../lib/sync.mjs';
import {useSyncReload} from '../../../packages/platform-sync/src/react';
import {bookingAPI,APIError} from '../lib/api';
type User={id:string;name:string};
type State={scope:string;user:User|null;cache:Cache;sessionOnly:boolean;ready:boolean};
const fresh=():Cache=>({data:emptyData(),base:emptyData(),revision:0,conflicts:[]});
const cacheKey=(id:string)=>'bz-booking-account-v1:'+id;
function guest(){
  const data=emptyData();let error='';
  for(const key of Object.keys(STORAGE) as (keyof Data)[]){
    try{const result=readStored(window.localStorage,STORAGE[key],data[key],validators[key]);Object.assign(data,{[key]:result.value});error||=result.error;}
    catch{error='Browser storage is unavailable. Changes last for this session only; export your data to keep it.';}
  }
  return {data,error};
}
function readCache(id:string){const raw=localStorage.getItem(cacheKey(id));return raw?validCache(JSON.parse(raw)):fresh();}

export default function useBookingData(){
  const [initial]=useState(guest),[data,setData]=useState(initial.data),[error,setError]=useState(initial.error),[user,setUser]=useState<User|null>(null),[scope,setScope]=useState('device'),[status,setStatus]=useState('Checking BazID…'),[conflicts,setConflicts]=useState<Conflict[]>([]),[changes,setChanges]=useState(0),[syncing,setSyncing]=useState(false),[ready,setReady]=useState(true);
  const state=useRef<State>({scope:'device',user:null,cache:{...fresh(),data:initial.data},sessionOnly:false,ready:true}),busy=useRef(false),mounted=useRef(false);
  function display(cache:Cache){
    const s=state.current;s.cache=cache;
    if(mounted.current){setData(old=>equal(old,cache.data)?old:cache.data);setConflicts(cache.conflicts);}
  }
  function persist(cache:Cache){
    const s=state.current;validCache(cache);display(cache);
    try{localStorage.setItem(cacheKey(s.scope),JSON.stringify(cache));s.sessionOnly=false;setError('');}
    catch{s.sessionOnly=true;setError('Browser storage is unavailable or full. These changes last for this session only until synchronized; export your data to keep a copy.');}
  }
  function latest(){const s=state.current;return s.sessionOnly?s.cache:s.user?readCache(s.scope):{...fresh(),data:guest().data};}
  function load(nextUser:User|null){
    const s=state.current,nextScope=nextUser?.id||'device';
    try{const pushOwner=localStorage.getItem('bz-booking-push-owner');if(pushOwner&&pushOwner!==nextScope){localStorage.removeItem('bz-booking-push-owner');if('serviceWorker' in navigator)void navigator.serviceWorker.getRegistration().then(async reg=>{await (await reg?.pushManager.getSubscription())?.unsubscribe();}).catch(()=>{});}}catch{}
    if(s.scope===nextScope){s.user=nextUser;setUser(nextUser);return;}
    s.scope=nextScope;s.user=nextUser;s.sessionOnly=false;s.ready=true;setUser(nextUser);setScope(nextScope);setReady(true);
    // A previous account's draft must never become the next account's data.
    try{
      if(nextUser){display(readCache(nextScope));setError('');}
      else{const result=guest();display({...fresh(),data:result.data});setError(result.error);}
    }catch{s.ready=false;setReady(false);display(fresh());setError('Saved account data could not be read. Its stored copy was kept. Export or repair that copy before editing.');}
  }
  async function sync(){
    if(busy.current||!mounted.current)return false;busy.current=true;setSyncing(true);
    try{
      const identity=await bookingAPI('session');if(!mounted.current)return false;
      if(identity.unavailable){setStatus(identity.message||'The account service is unavailable. Local changes are preserved.');return false;}
      const u=identity.user as User|null;
      if(u&&(!/^[A-Za-z0-9_-]{1,100}$/.test(u.id)||typeof u.name!=='string'))throw Error('Booking could not verify this account.');
      load(u);if(!u){setStatus('Device records · sign in with BazID to synchronize.');return false;}
      const s=state.current,id=s.scope;if(!s.ready)return false;
      let local=latest();
      if(local.conflicts.length){display(local);setStatus('Review the changes made on two devices before synchronizing.');return false;}
      const remote=validSnapshot(await bookingAPI('records','GET',undefined,id));
      if(!mounted.current||id!==state.current.scope)return false;
      local=latest();
      if(local.conflicts.length||local.revision>remote.revision){display(local);setStatus('Another tab changed the synchronization state. Synchronize again.');return false;}
      const merged=mergeSnapshots(local.base,local.data,remote.data);
      persist({...remote,base:remote.data,data:merged.data,conflicts:merged.conflicts});
      if(merged.conflicts.length){setStatus('Changes on two devices need your review.');return false;}
      if(!equal(merged.data,remote.data)){
        const sent=merged.data,saved=validSnapshot(await bookingAPI('records','PUT',{revision:remote.revision,data:sent},id));
        if(!mounted.current||id!==state.current.scope)return false;
        const current=latest();
        if(current.revision<=saved.revision)persist({...current,revision:saved.revision,base:sent});
      }
      const pending=!equal(state.current.cache.data,state.current.cache.base);
      setStatus(pending?'Saved on this device. Newer changes are waiting to synchronize.':'Account records synchronized.');
      return !pending;
    }catch(cause){
      if(!mounted.current)return false;
      if(cause instanceof APIError&&cause.status===401){load(null);setStatus('Your BazID session changed or expired. Device records are shown; account changes remain in their own cache.');}
      else setStatus(cause instanceof Error?cause.message:'Synchronization is unavailable. Local changes are preserved.');
      return false;
    }finally{busy.current=false;if(mounted.current)setSyncing(false);}
  }
  const syncRef=useRef(sync);syncRef.current=sync;
  useSyncReload(()=>syncRef.current(),['records'],{baseUrl:'',key:'file-records',onAccessLost:()=>{load(null);setStatus('Sign in with BazID to synchronize.');}});
  useEffect(()=>{
    mounted.current=true;void syncRef.current();
    const refresh=()=>void syncRef.current();
    function storage(event:StorageEvent){const s=state.current;if(s.sessionOnly)return;if(event.key===null||event.key===(s.user?cacheKey(s.scope):STORAGE.favorites)||!s.user&&Object.values(STORAGE).includes(event.key||'')){try{const value=latest();display(value);if(!s.user)setError(guest().error);}catch{setError('Booking could not read changes made in another tab. The stored copy was kept.');}}}
    window.addEventListener('online',refresh);window.addEventListener('focus',refresh);window.addEventListener('storage',storage);
    return()=>{mounted.current=false;window.removeEventListener('online',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('storage',storage);};
  },[]);
  useEffect(()=>{if(!changes||!user)return;const timer=setTimeout(()=>void syncRef.current(),800);return()=>clearTimeout(timer);},[changes,user?.id]);
  function update<K extends keyof Data>(kind:K,action:SetStateAction<Data[K]>){
    const s=state.current;if(!s.ready||s.cache.conflicts.length){setError('Review synchronization conflicts before editing these records.');return false;}
    try{
      const current=latest();if(current.conflicts.length){display(current);setError('Another tab has changes to review before editing.');return false;}
      if(!s.user&&!s.sessionOnly){try{const raw=localStorage.getItem(STORAGE[kind]);if(raw!==null&&readStored(localStorage,STORAGE[kind],emptyData()[kind],validators[kind]).error)throw Error('These saved records could not be read. Their stored copy was kept; repair it before adding changes.');}catch(cause){if(cause instanceof Error&&cause.message.includes('stored copy was kept'))throw cause;}}
      const previous=current.data[kind],value=typeof action==='function'?(action as (v:Data[K])=>Data[K])(previous):action;
      if(!validators[kind](value))throw Error('This change could not be saved. Check the fields; each collection supports up to 500 records.');
      const next={...current,data:validData({...current.data,[kind]:value})};
      if(s.user){persist(next);setStatus('Saved on this device. Waiting to synchronize.');setChanges(v=>v+1);}
      else{
        display(next);
        try{localStorage.setItem(STORAGE[kind],JSON.stringify(value));s.sessionOnly=false;setError(guest().error);}
        catch{s.sessionOnly=true;setError('Browser storage is unavailable or full. This change lasts for this session only; export your data to keep it.');}
      }
      return true;
    }catch(cause){setError(cause instanceof Error?cause.message:'Booking could not save this change.');return false;}
  }
  function resolve(key:string,choice:'local'|'remote'){
    try{
      const current=latest(),conflict=current.conflicts.find(c=>c.key===key);if(!conflict)return;
      persist({...current,data:resolveConflict(current.data,conflict,choice),conflicts:current.conflicts.filter(c=>c.key!==key)});
      setChanges(v=>v+1);
    }catch(cause){setError(cause instanceof Error?cause.message:'The conflict could not be resolved.');}
  }
  function previewDevice(){const local=guest();if(local.error)throw Error(local.error);return local.data;}
  function importDevice(reviewed:Data){
    const s=state.current;if(!s.user||!s.ready||s.cache.conflicts.length)return false;
    try{const current=latest();if(current.conflicts.length)throw Error('Review synchronization conflicts before merging device records.');persist({...current,data:importDeviceData(current.data,validData(reviewed))});setChanges(v=>v+1);setStatus('Device records merged into this account. Waiting to synchronize. Your account profile was kept.');return true;}
    catch(cause){setError(cause instanceof Error?cause.message:'Device records could not be merged.');return false;}
  }
  function mergeImported(incoming:ReturnType<typeof parseImport>){
    const s=state.current;if(!s.ready||s.cache.conflicts.length){setError('Review synchronization conflicts before importing records.');return false;}
    try{
      const current=latest();if(current.conflicts.length)throw Error('Another tab has synchronization conflicts to review.');
      if(!s.user&&!s.sessionOnly&&guest().error)throw Error('Saved device records need attention before importing. Their stored copy was kept.');
      const next={...current,data:validData(mergeData(current.data,incoming))};
      if(s.user){persist(next);setStatus('Import merged into this account. Waiting to synchronize.');setChanges(v=>v+1);}
      else{display(next);try{for(const kind of ['favorites','reservations','notes'] as const)localStorage.setItem(STORAGE[kind],JSON.stringify(next.data[kind]));s.sessionOnly=false;setError('');}catch{s.sessionOnly=true;setError('Browser storage is unavailable or full. This merge lasts for this session only; export your data to keep it.');}}
      return true;
    }catch(cause){setError(cause instanceof Error?cause.message:'The import could not be completed.');return false;}
  }
  return {data,update,error,user,scope,status,conflicts,sync,resolve,previewDevice,importDevice,mergeImported,syncing,ready};
}
export type BookingVault=ReturnType<typeof useBookingData>;
