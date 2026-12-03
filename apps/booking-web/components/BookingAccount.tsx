'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Cloud,Bell,Check,RefreshCw,ExternalLink,Trash2} from 'lucide-react';
import type {Data} from '../lib/booking.mjs';
import {bookingAPI,APIError} from '../lib/api';
import type {BookingVault} from './useBookingData';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../packages/platform-sync/src/react";


type Reminder={id:string;title:string;at:number;created:number;fired:number|null;paused:number;read:number|null};
type Push={configured:boolean;publicKey:string|null;subscriptions:string[]};
function clockInput(){const d=new Date(Date.now()+3600000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}

export default function BookingAccount({vault,bazidURL}:{vault:BookingVault;bazidURL:string}){
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>refresh(),["records"],{...({baseUrl:'',key:'file-records'}),onAccessLost:()=>{__bzSyncGuard0();setReview(null);setNotice('');setReminders([]);setPush(null);setDeleteID(null);setSubscribed(false);setRemoveAll(false);}});

  const [review,setReview]=useState<Data|null>(null),[notice,setNotice]=useState(''),[reminders,setReminders]=useState<Reminder[]>([]),[push,setPush]=useState<Push|null>(null),[busy,setBusy]=useState(false),[title,setTitle]=useState(''),[at,setAt]=useState(clockInput),[deleteID,setDeleteID]=useState<string|null>(null),[subscribed,setSubscribed]=useState(false),[removeAll,setRemoveAll]=useState(false);
  const mounted=useRef(false),account=vault.user?.id;
  async function refresh(){
const __bzSyncCurrent0=__bzSyncGuard0();

    if(!account)return;
    try{
      const [r,p]=await Promise.all([bookingAPI('reminders','GET',undefined,account),bookingAPI('push','GET',undefined,account)]);
      if(!mounted.current)return;((value:Parameters<typeof setReminders>[0])=>__bzSyncCurrent0()?setReminders(value):undefined)(r.reminders);((value:Parameters<typeof setPush>[0])=>__bzSyncCurrent0()?setPush(value):undefined)(p);
      if('serviceWorker' in navigator){const reg=await navigator.serviceWorker.getRegistration(),subscription=await reg?.pushManager.getSubscription();if(mounted.current)((value:Parameters<typeof setSubscribed>[0])=>__bzSyncCurrent0()?setSubscribed(value):undefined)(!!subscription&&p.subscriptions.includes(subscription.endpoint));}
    }catch(error){if(mounted.current){((value:Parameters<typeof setNotice>[0])=>__bzSyncCurrent0()?setNotice(value):undefined)(error instanceof Error?error.message:'Reminders could not load.');if(error instanceof APIError&&error.status===401){((value:Parameters<typeof setReminders>[0])=>__bzSyncCurrent0()?setReminders(value):undefined)([]);void vault.sync();}}}
  }
  useEffect(()=>{mounted.current=true;void refresh();const timer=undefined;return()=>{mounted.current=false;clearInterval(timer);};},[account]);
  async function action(fn:()=>Promise<void>){if(busy)return;setBusy(true);setNotice('');try{await fn();if(mounted.current)await refresh();}catch(error){if(mounted.current)setNotice(error instanceof Error?error.message:'This action could not be completed.');if(error instanceof APIError&&error.status===401)void vault.sync();}finally{if(mounted.current)setBusy(false);}}
  async function schedule(event:FormEvent){
    event.preventDefault();if(!account)return;
    const timestamp=new Date(at).getTime();if(!title.trim()||!Number.isSafeInteger(timestamp)||timestamp<=Date.now()){setNotice('Add a title and choose a future date and time.');return;}
    await action(async()=>{if(!await vault.sync())throw Error('Synchronize your account and review any conflicts before scheduling a reminder.');await bookingAPI('reminders','POST',{id:crypto.randomUUID(),title:title.trim(),at:timestamp},account);if(mounted.current){setTitle('');setNotice('Reminder scheduled on the server. It will appear in this inbox when due.');}});
  }
  async function enablePush(){
    if(!account)return;
    if(!push?.configured){setNotice('Browser push needs VAPID keys on the Booking server. Scheduled reminders still appear in your inbox.');return;}
    if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)||!window.isSecureContext){setNotice('Browser push is unavailable here. Use a supported browser over HTTPS or localhost.');return;}
    // Start the permission request directly in the button gesture.
    const permission=Notification.requestPermission();
    await action(async()=>{
      if(await permission!=='granted')throw Error('Notification permission was not granted. Your reminder inbox remains available.');
      if(!await vault.sync())throw Error('Synchronize your account before enabling browser push.');
      const cfg=await bookingAPI('push','GET',undefined,account);
      if(!cfg.configured||!cfg.publicKey)throw Error('The server is not configured for browser push.');
      await navigator.serviceWorker.register('/booking-sw.js',{scope:'/'});
      const reg=await navigator.serviceWorker.ready;
      const key=Uint8Array.from(atob(cfg.publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      let subscription=await reg.pushManager.getSubscription();
      if(subscription?.options.applicationServerKey){const old=new Uint8Array(subscription.options.applicationServerKey);if(old.length!==key.length||old.some((v,i)=>v!==key[i])){await bookingAPI('push','DELETE',{endpoint:subscription.endpoint},account);await subscription.unsubscribe();subscription=null;}}
      subscription??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      await bookingAPI('push','POST',subscription.toJSON(),account);
      try{localStorage.setItem('bz-booking-push-owner',account);}catch{}
      if(mounted.current)setNotice('Browser push is enabled. Reminders can arrive while the Booking tab is closed, subject to browser and network availability.');
    });
  }
  async function disablePush(all=false){await action(async()=>{
    const reg=await navigator.serviceWorker?.getRegistration(),sub=await reg?.pushManager.getSubscription();
    if(sub)await sub.unsubscribe();if(account&&(all||sub))await bookingAPI('push','DELETE',all?{all:true}:{endpoint:sub!.endpoint},account);
    try{localStorage.removeItem('bz-booking-push-owner');}catch{}
    if(mounted.current){setSubscribed(false);setRemoveAll(false);setNotice(all?'All browser subscriptions for this account were removed. Scheduled reminders remain in your inbox.':'Browser push is disabled on this browser.');}
  });}
  const unread=reminders.filter(r=>r.fired&&!r.paused&&!r.read);
  return <>
    <section className="data-card booking-account" aria-labelledby="account-heading">
      <div className="inner-toolbar"><div><span className="section-eyebrow"><Cloud size={15}/> YOUR ACCOUNT</span><h2 id="account-heading">{vault.user?'Connected with BazID':'Take your plans with you.'}</h2></div><button className="secondary-btn" type="button" disabled={vault.syncing} onClick={()=>void vault.sync()}><RefreshCw size={16}/>{vault.syncing?'Synchronizing…':'Synchronize now'}</button></div>
      <p>{vault.user?<>Verified account: <strong>{vault.user.name}</strong>. Account records synchronize through your Booking server. Device records stay separate until you choose to merge them.</>:'Sign in with your existing BazID account, then synchronize Booking. Your local profile and its contact email do not sign you in.'}</p>
      <p className="account-status" role="status">{vault.status}</p>
      <div className="note-actions">{bazidURL&&<a className="secondary-btn" target="_blank" rel="noopener noreferrer" href={bazidURL}>Open BazID <ExternalLink size={15}/></a>}{vault.user&&<button type="button" className="secondary-btn" disabled={!vault.ready||!!vault.conflicts.length} onClick={()=>{try{setReview(vault.previewDevice());setNotice('');}catch(error){setNotice(error instanceof Error?error.message:'Device records could not load.');}}}>Review device records</button>}</div>
      {review&&<div className="import-review" aria-label="Review device records" role="region"><h3>Merge into this account?</h3><p>{review.favorites.length} saved ideas · {review.reservations.length} demo reservations · {review.notes.length} reservation notes. Matching IDs and your account profile are kept. The device copy stays available.</p><div className="note-actions"><button type="button" className="secondary-btn" onClick={()=>setReview(null)}>Close review</button><button type="button" className="primary-btn" onClick={()=>{if(vault.importDevice(review)){setReview(null);setNotice('Device records merged. Their synchronization status is shown above.');}}}>Merge device records</button></div></div>}
      {vault.conflicts.length>0&&<div className="sync-conflicts" role="region" aria-label="Synchronization conflicts"><h3>Review changes from two devices</h3><p>Editing is paused until each difference is resolved. A deleted record is shown as null.</p>{vault.conflicts.map(c=><article className="sync-conflict" key={c.key}><h4>{c.kind==='preferences'?'Profile: '+c.id:(c.local as {title?:string}|null)?.title||(c.remote as {title?:string}|null)?.title||c.id}</h4><div className="conflict-values"><div><strong>This device</strong><pre>{JSON.stringify(c.local,null,2)}</pre></div><div><strong>Server</strong><pre>{JSON.stringify(c.remote,null,2)}</pre></div></div><div className="note-actions"><button type="button" className="secondary-btn" onClick={()=>vault.resolve(c.key,'local')}>Keep this device</button><button type="button" className="primary-btn" onClick={()=>vault.resolve(c.key,'remote')}>Use server version</button></div></article>)}</div>}
    </section>
    {vault.user&&<section className="data-card booking-reminders" aria-labelledby="reminders-heading">
      <div className="inner-toolbar"><div><span className="section-eyebrow"><Bell size={15}/> PLANNING REMINDERS</span><h2 id="reminders-heading">A little nudge for your next trip.</h2></div>{unread.length>0&&<button className="secondary-btn" disabled={busy} type="button" onClick={()=>void action(async()=>{await bookingAPI('notifications','PATCH',{ids:unread.slice(0,100).map(r=>r.id)},account);})}><Check size={16}/>Mark reminders read</button>}</div>
      <p>{vault.data.preferences.notifications?'Schedule a reminder for a reservation note or something you need to do. Your server keeps the schedule when this tab closes.':'Planning reminders are paused. Enable the preference above and save changes to resume future delivery.'} All times use {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
      <form className="reminder-form" onSubmit={e=>void schedule(e)}><label>Reminder title<input required value={title} maxLength={160} onChange={e=>setTitle(e.target.value)} placeholder="Check in for my flight"/></label><label>Remind me at<input required type="datetime-local" value={at} onChange={e=>setAt(e.target.value)}/></label><button type="submit" className="primary-btn" disabled={busy||!vault.data.preferences.notifications||!!vault.conflicts.length||!vault.ready}>Schedule reminder</button></form>
      <div className="reminder-list">{reminders.length?reminders.map(r=><article key={r.id} className={'reminder-item'+(r.fired&&!r.read&&!r.paused?' unread':'')}><div><strong>{r.title}</strong><span>{new Date(r.at).toLocaleString()} · {r.paused?'Skipped while paused':r.fired?r.read?'Read':'Due':'Scheduled'}</span></div><button type="button" aria-label={'Delete reminder '+r.title} onClick={()=>setDeleteID(r.id)} disabled={busy}><Trash2 size={17}/></button>{deleteID===r.id&&<div className="note-delete"><p>Delete this reminder and cancel any pending delivery?</p><button type="button" onClick={()=>setDeleteID(null)}>Keep reminder</button><button type="button" disabled={busy} onClick={()=>void action(async()=>{await bookingAPI('reminders','DELETE',{id:r.id},account);if(mounted.current)setDeleteID(null);})}>Yes, delete reminder</button></div>}</article>):<p className="notes-empty">Your scheduled and due reminders will appear here.</p>}</div>
      <div className="push-status"><h3>Browser notifications</h3><p>{push?.configured?'The server supports browser push. Enable it on each browser you want to notify.':'The server needs VAPID keys to send browser push. Your scheduled reminder inbox works without them.'} Push messages show a generic reminder, keeping trip details out of your lock screen. Confirmation emails are not connected.</p><div className="note-actions"><button type="button" className="secondary-btn" disabled={busy||!push?.configured||!vault.data.preferences.notifications} onClick={()=>void enablePush()}>{subscribed?'Reconnect browser push':'Enable browser push'}</button><button type="button" className="secondary-btn" disabled={busy} onClick={()=>void disablePush(false)}>Disable browser push</button><button type="button" className="secondary-btn" disabled={busy} onClick={()=>void refresh()}>Refresh inbox</button>{!!push?.subscriptions.length&&<button type="button" className="secondary-btn" disabled={busy} onClick={()=>setRemoveAll(true)}>Remove all browser subscriptions ({push.subscriptions.length})</button>}</div>{removeAll&&<div className="note-delete" role="group" aria-label="Remove browser subscriptions confirmation"><p>Disable browser push on every browser registered to this account? Scheduled reminders will stay in the inbox.</p><button type="button" onClick={()=>setRemoveAll(false)}>Keep subscriptions</button><button type="button" disabled={busy} onClick={()=>void disablePush(true)}>Yes, remove all subscriptions</button></div>}</div>
    </section>}
    <section className="data-card service-connections" aria-labelledby="connections-heading"><h2 id="connections-heading">Travel service connections</h2><p>Saved plans and account records are separate from supplier bookings.</p><dl><div><dt>Live inventory</dt><dd>Not connected · listings and prices are samples</dd></div><div><dt>Payments</dt><dd>Not connected · no money is collected</dd></div><div><dt>Supplier fulfillment</dt><dd>Not connected · demo references do not issue bookings or tickets</dd></div><div><dt>Confirmation emails</dt><dd>Not connected · the contact email is for your records</dd></div></dl></section>
    {notice&&<p className="account-notice" role="status">{notice}</p>}
  </>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
