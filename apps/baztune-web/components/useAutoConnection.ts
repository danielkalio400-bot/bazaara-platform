'use client';
import type {FocusMode} from '../../../packages/media-bridge/audio-focus.mjs';
import {useEffect,useRef,useState} from 'react';
import {APPS,appHref,configuration} from '../../../packages/smart-ui/src/registry';
import {appConnection,type AppLink} from '../../../packages/media-bridge/connection-client';
import {MEDIA_CHANNEL,validNonce,mediaOrigin,validCommand,type MediaState,type MediaAction} from '../../../packages/media-bridge/protocol.mjs';
type Controls={play:()=>void;pause:()=>void;next:()=>void;previous:()=>void;seek:(value:number)=>void;volume:(value:number)=>void;shuffle:(value:boolean)=>void;repeat:(value:'off'|'all'|'one')=>void;focus:(value:FocusMode)=>void;unlock:()=>boolean};
export default function useAutoConnection(state:MediaState,controls:Controls){
 const [request,setRequest]=useState<{origin:string;nonce:string}|null>(null),[connected,setConnected]=useState(false),[notice,setNotice]=useState('');
 const session=useRef<{origin:string;nonce:string;account:string}|null>(null),owner=useRef(''),instance=useRef(''),approved=useRef(false),lastFocus=useRef(0),latest=useRef(state),actions=useRef(controls),sync=useRef<()=>void>(()=>{});latest.current=state;actions.current=controls;
 function publish(type='state'){const s=session.current;if(!s||!approved.current||!window.opener||window.opener.closed)return;window.opener.postMessage({channel:MEDIA_CHANNEL,nonce:s.nonce,type,state:latest.current},s.origin);}
 function apply(m:any){if(!validCommand(m))return;const key=m.action as Exclude<MediaAction,'state'|'disconnect'>;if(key==='focus'){lastFocus.current=Date.now();actions.current.focus(m.value);}else if(key==='shuffle')actions.current.shuffle(m.value);else if(key==='repeat')actions.current.repeat(m.value);else if(key==='seek'||key==='volume')actions.current[key](m.value);else if(['play','pause','next','previous'].includes(key))actions.current[key as 'play'|'pause'|'next'|'previous']();}
 function stop(){actions.current.focus('none');publish('disconnected');approved.current=false;setConnected(false);setRequest(null);}
 async function disconnect(){
  if(owner.current){try{const current=await appConnection<AppLink>('link',owner.current);await appConnection('link',owner.current,'PUT',{revision:current.revision,enabled:false});}catch(e){setNotice(e instanceof Error?e.message:'Disconnect could not be saved.');return;}}
  stop();session.current=null;setNotice('Auto disconnected. Connect again when you choose.');
 }
 useEffect(()=>{
  let alive=true,busy=false;instance.current=crypto.randomUUID();
  const params=new URLSearchParams(location.search),origin=params.get('autoOrigin'),nonce=params.get('autoNonce'),account=params.get('autoAccount')||'';
  const app=APPS.find(a=>a.slug==='auto')!,url=appHref(app,configuration(),window.location),expected=url?mediaOrigin(new URL(url).origin):'';
  if(window.opener&&expected&&origin===expected&&validNonce(nonce))session.current={origin:expected,nonce:nonce!,account};
  if(origin||nonce||account){for(const key of ['autoOrigin','autoNonce','autoAccount'])params.delete(key);history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+location.hash);}
  const restore=async()=>{
   if(!alive||busy)return;busy=true;
   try{
    const identity=await appConnection('session');if(!alive)return;const current=identity.user.id;
    if(owner.current!==current){stop();owner.current=current;instance.current=crypto.randomUUID();}
    const permission=await appConnection<AppLink>('link',current);if(!alive||owner.current!==current)return;
    if(session.current?.account&&session.current.account!==current){stop();setNotice('Sign in to the same BazID account as Auto.');return;}
    if(permission.enabled){approved.current=true;setConnected(true);setRequest(null);setNotice('Auto connection saved with BazID.');}
    else{stop();if(session.current)setRequest(session.current);}
   }catch(e:any){if(!alive)return;if(e.status===401){owner.current='';if(session.current&&!session.current.account){if(!approved.current)setRequest(session.current);}else stop();}else setNotice('Saved approval is retained. '+e.message);}
   finally{busy=false;}
  };
  const exchange=async()=>{
   if(!alive||busy)return;if(!owner.current||!approved.current){await restore();return;}busy=true;
   try{const result=await appConnection('media',owner.current,'POST',{instance:instance.current,state:latest.current});if(alive)for(const m of result.commands||[])if(Date.now()-m.at<10000)apply(m);}
   catch(e:any){if(alive){if([401,403].includes(e.status)){stop();session.current=null;}setNotice(e.message);}}
   finally{busy=false;}
  };
  const onRestore=()=>void restore();sync.current=onRestore;void restore();
  const release=()=>{if(owner.current&&approved.current)void fetch('/api/auto-connection/media',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'content-type':'application/json','x-auto-account':owner.current},body:JSON.stringify({instance:instance.current,release:true})}).catch(()=>{});};
  const receive=(event:MessageEvent)=>{const s=session.current,m=event.data;if(!s||!approved.current||event.origin!==s.origin||event.source!==window.opener||m?.channel!==MEDIA_CHANNEL||m?.nonce!==s.nonce||!validCommand(m))return;if(owner.current){if(m.action==='disconnect')void restore();else if(m.action==='focus')void appConnection<AppLink>('link',owner.current).then(link=>{if(link.enabled&&approved.current)apply(m);}).catch(()=>{});return;}if(m.action==='disconnect'){stop();return;}if(m.action==='state'){publish();return;}apply(m);};
  const timer=setInterval(()=>{if(lastFocus.current&&Date.now()-lastFocus.current>10000){actions.current.focus('none');lastFocus.current=0;}if(owner.current)void exchange();else if(approved.current&&(!window.opener||window.opener.closed)){stop();session.current=null;}else void restore();},2500);
  window.addEventListener('message',receive);window.addEventListener('focus',onRestore);window.addEventListener('online',onRestore);window.addEventListener('pagehide',release);
  return()=>{alive=false;release();actions.current.focus('none');if(!owner.current)publish('disconnected');window.removeEventListener('message',receive);window.removeEventListener('focus',onRestore);window.removeEventListener('online',onRestore);window.removeEventListener('pagehide',release);clearInterval(timer);approved.current=false;};
 },[]);
 useEffect(()=>{if(connected&&!owner.current)publish();},[connected,state.id,state.title,state.artist,state.playing,state.elapsed,state.duration,state.volume,state.shuffle,state.repeat]);
 async function approve(){
  if(!session.current||!actions.current.unlock())return;
  if(owner.current){try{const current=await appConnection<AppLink>('link',owner.current);await appConnection('link',owner.current,'PUT',{revision:current.revision,enabled:true});approved.current=true;setConnected(true);setRequest(null);setNotice('Auto connection saved with BazID.');publish('ready');}catch(e){setNotice(e instanceof Error?e.message:'Approval could not be saved.');}return;}
  if(session.current.account){setNotice('Login with BazID to approve this account connection.');return;}
  approved.current=true;setConnected(true);setRequest(null);publish('ready');
 }
 return {request,connected,approve,disconnect,notice};
}
