'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {api,isNative,nativeCall} from './client';
import type {Role} from './model';
import {Icon,Notice} from './ui';
import Support from './Support';
import {SUPPORT_OPEN,SUPPORT_REFRESH,supportEntry,supportEntryKey,requestCaseSupport,SUPPORT_VISIBILITY,supportVisible,type SupportEntry} from './support-links';
import './support.css';

type OpenView={key:string;entry:SupportEntry};
export default function SupportLauncher({role,accountId}:{role:Role;accountId:string}){
 const [views,setViews]=useState<OpenView[]>([]),[limit,setLimit]=useState(false),dialog=useRef<HTMLDialogElement>(null),locks=useRef(new Map<string,boolean>()),previousFocus=useRef<Element|null>(null),alive=useRef(true);
 const current=useRef<OpenView[]>([]);current.current=views;
 const open=views.length>0,activeKey=views.at(-1)?.key;
 useEffect(()=>{alive.current=true;const receive=(event:Event)=>{
  const entry=supportEntry((event as CustomEvent<unknown>).detail);if(!entry)return;const key=supportEntryKey(entry);
  const old=current.current,previous=old.find(view=>view.key===key);if(!previous&&old.length>=8){setLimit(true);return;}const next=previous?old.at(-1)?.key===key?old:[...old.filter(v=>v.key!==key),previous]:[...old,{key,entry}];current.current=next;setViews(next);
  window.dispatchEvent(new Event(SUPPORT_REFRESH));
 };
 window.addEventListener(SUPPORT_OPEN,receive);
 async function ready(){if(!isNative()||!supportVisible())return;try{const result=await nativeCall<{targets:{caseId:string}[]}>('supportReady',{accountId});if(alive.current)for(const target of result.targets)requestCaseSupport(target.caseId);}catch{/* Account and API screens show authentication/connectivity failures. */}}
 const foreground=()=>{if(supportVisible()){void ready();window.dispatchEvent(new Event(SUPPORT_REFRESH));}};void ready();window.addEventListener('focus',foreground);window.addEventListener(SUPPORT_VISIBILITY,foreground);document.addEventListener('visibilitychange',foreground);
 return()=>{alive.current=false;window.removeEventListener(SUPPORT_OPEN,receive);window.removeEventListener('focus',foreground);window.removeEventListener(SUPPORT_VISIBILITY,foreground);document.removeEventListener('visibilitychange',foreground);};
 },[accountId]);
 useEffect(()=>{
  const host=dialog.current;if(!host)return;
  if(open&&!host.open){previousFocus.current=document.activeElement;host.showModal();}
  if(!open&&host.open){host.close();if(previousFocus.current instanceof HTMLElement&&document.contains(previousFocus.current))previousFocus.current.focus();}
 },[open]);
 useEffect(()=>()=>{dialog.current?.close();},[]);
 function close(){if(activeKey&&locks.current.get(activeKey))return;const closed=current.current.at(-1);if(closed?.entry.kind==='case'&&isNative())void nativeCall('supportOpened',{caseId:closed.entry.caseId}).catch(()=>undefined);const next=current.current.slice(0,-1);current.current=next;setViews(next);if(activeKey)locks.current.delete(activeKey);setLimit(false);}
 return <><SupportReplies/><dialog ref={dialog} className="ds-support-dialog" aria-label="Drive help and support" onCancel={event=>{event.preventDefault();close();}}>{limit&&<Notice>Close a support screen before opening another case.</Notice>}{views.map(view=><div key={view.key} hidden={view.key!==activeKey}><Support role={role} entry={view.entry} active={view.key===activeKey} onLockChange={locked=>locks.current.set(view.key,locked)} onExit={close}/></div>)}</dialog></>;
}
function SupportReplies(){
 const [items,setItems]=useState<{id:string;caseId:string}[]>([]),[host,setHost]=useState<HTMLElement|null>(null),hidden=useRef(new Set<string>());
 useEffect(()=>{
  let stopped=false,running=false,again=false;
  async function load(){if(!supportVisible()||stopped)return;if(running){again=true;return;}running=true;try{const result=await api<{notifications:{id:string;caseId:string}[]}>('/v1/drive/support/notifications');if(!stopped)setItems(result.notifications);}catch{/* Case history remains available when the inbox cannot be reached. */}finally{running=false;if(again&&!stopped){again=false;void load();}}}
  const refresh=()=>void load();void load();const timer=setInterval(refresh,15000);window.addEventListener(SUPPORT_REFRESH,refresh);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{stopped=true;clearInterval(timer);window.removeEventListener(SUPPORT_REFRESH,refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 useEffect(()=>{const choose=()=>setHost(Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)??document.querySelector<HTMLElement>('.d-app'));choose();const observer=new MutationObserver(choose);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});return()=>observer.disconnect();},[]);
 const item=items.find(item=>!hidden.current.has(item.id));if(!item||!host)return null;
 return createPortal(<aside className="ds-reply-banner" role="status" aria-label="Drive support reply"><Icon name="message"/><span><strong>Support replied</strong><small>Open your Drive case to read the reply.</small></span><button type="button" className="ds-exit" onClick={()=>requestCaseSupport(item.caseId)}>View case</button><button type="button" className="d-icon-button" aria-label="Dismiss support reply" onClick={()=>{hidden.current.add(item.id);setItems(old=>[...old]);}}><Icon name="close"/></button></aside>,host);
}
