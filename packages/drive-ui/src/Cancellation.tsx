'use client';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {api, command, DriveError, errorText} from './client';
import {money, type Detail, type Role} from './model';
import {Button, Icon, Modal, Notice} from './ui';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../platform-sync/src/react";
import {driveSyncOptions} from './client';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect} from "../../platform-sync/src/react";



type Review = {plusWaiver?:boolean;plusCancellationsRemaining?:number;codeLockedUntil?:string|null;role:Role;serverTime:string;startsAt:string|null;graceEndsAt:string|null;graceMinutes:number;feeBps:number;feeMinor:number;fareMinor:number;currency:string;riderReturnedMinor:number;driverAssessment:boolean;legacy:boolean;reasons:{code:string;label:string}[]};
type Challenge = {challengeId:string;expiresAt:string;resendAt:string;review:Review};
export const NOTIFICATION_REFRESH='bazaara-drive:notification-refresh';

export default function Cancellation({detail,onClose,onCancelled}:{detail:Detail;onClose:()=>void;onCancelled:(ride:Detail['ride'])=>Promise<void>}) {
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>refresh(),["drive.rides","notifications","drive.verification","drive.catalog","drive.account","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzSyncGuard0();setReview(null);setReasonCode('');setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');}});

  const [review,setReview]=useState<Review|null>(null), [step,setStep]=useState<'reasons'|'confirm'>('reasons'), [reasonCode,setReasonCode]=useState(''), [reason,setReason]=useState(''), [code,setCode]=useState(''), [challenge,setChallenge]=useState<Challenge|null>(null), [busy,setBusy]=useState(false), [error,setError]=useState(''), [notice,setNotice]=useState(''), [clock,setClock]=useState(0);
  const offset=useRef(0), refreshBusy=useRef(false), mounted=useRef(true);
  const base='/v1/drive/rides/'+detail.ride.id;
  async function refresh() {
const __bzSyncCurrent0=__bzSyncGuard0();

    if(refreshBusy.current)return;refreshBusy.current=true;
    try {const next=await api<Review>(base+'/cancellation');if(mounted.current){offset.current=Date.parse(next.serverTime)-Date.now();((value:Parameters<typeof setReview>[0])=>__bzSyncCurrent0()?setReview(value):undefined)(old=>{if(old&&old.feeMinor!==next.feeMinor){setChallenge(null);setCode('');setNotice('The cancellation fee or Plus allowance changed. Review the updated amount.');}return next;});((value:Parameters<typeof setClock>[0])=>__bzSyncCurrent0()?setClock(value):undefined)(Date.now()+offset.current);}}
    catch(e){if(mounted.current)((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)(errorText(e));}finally{refreshBusy.current=false;}
  }
  useEffect(()=>{mounted.current=true;void refresh();const t=setInterval(()=>setClock(Date.now()+offset.current),1000);return()=>{mounted.current=false;clearInterval(t);};},[base]);
  useEffect(()=>{if(review&&!review.legacy&&!review.plusWaiver&&review.feeBps===0&&review.graceEndsAt&&clock>=Date.parse(review.graceEndsAt))void refresh();},[clock,review?.graceEndsAt,review?.feeBps]);
  async function perform(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError(errorText(e));if(e instanceof DriveError&&[409,423,429].includes(e.status))await refresh();}finally{if(mounted.current)setBusy(false);}}
  const selected=review?.reasons.find(x=>x.code===reasonCode);
  const validReason=Boolean(selected&&(reasonCode!=='OTHER'||reason.trim().length>=3));
  const remaining=review?.graceEndsAt?Math.max(0,Math.ceil((Date.parse(review.graceEndsAt)-clock)/1000)):0;
  const time=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
  const canResend=!challenge||clock>=Date.parse(challenge.resendAt),expired=Boolean(challenge&&clock>=Date.parse(challenge.expiresAt));
  const lockedSeconds=review?.codeLockedUntil?Math.max(0,Math.ceil((Date.parse(review.codeLockedUntil)-clock)/1000)):0;
  function choose(value:string){setReasonCode(value);setChallenge(null);setCode('');}
  return <Modal title={step==='reasons'?'Why are you cancelling?':'Cancel ride?'} onClose={onClose}>
    {review?.plusWaiver&&<Notice>Rider Plus covers this cancellation fee. {review.plusCancellationsRemaining} waiver(s) remain before confirming.</Notice>}{error&&<Notice error>{error}</Notice>}{notice&&<Notice>{notice}</Notice>}
    {!review?<div className="d-loading" role="status">Checking cancellation terms…</div>:<>
      {step==='reasons'?<><p className="d-muted">Select one reason to continue.</p><fieldset className="d-cancel-reasons"><legend className="d-sr-only">Reason for cancellation</legend>{review.reasons.map(item=><label key={item.code}><span>{item.label}</span><input type="radio" name="cancellation-reason" value={item.code} checked={reasonCode===item.code} onChange={()=>choose(item.code)}/></label>)}</fieldset>{reasonCode==='OTHER'&&<label className="d-field">Tell us why<textarea minLength={3} maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);setChallenge(null);setCode('');}}/></label>}</>:<><p className="d-muted">Review the fee before confirming.</p></>}
      <div className={'d-cancel-fee'+(review.feeBps?' charge':'')}><Icon name={review.feeBps?'info':'clock'}/><div><strong>{review.feeBps?'20% breaking fee':'No breaking fee'}</strong><small>{review.legacy?'Your original booking terms are retained.':review.feeBps?'The 10-minute grace period has ended.':remaining>0?time+' left in your cancellation grace period.':'Your cancellation grace period has not started.'}</small></div></div>
      <p className="d-policy-note">The 10-minute grace period starts when {review.role==='RIDER'?'you book the ride':'you accept the ride'}.</p>
      {lockedSeconds>0&&<p role="status" className="d-policy-note">Code verification locked. Try again in {Math.floor(lockedSeconds/60)}m {lockedSeconds%60}s.</p>}
      {step==='confirm'&&<><div className="d-receipt-card d-cancel-summary"><div><span>Confirmed trip fare</span><strong>{money(review.fareMinor,review.currency)}</strong></div><div><span>Breaking fee{review.feeBps?' (20%)':''}</span><strong>{money(review.feeMinor,review.currency)}</strong></div>{review.role==='RIDER'&&<div><span>Refund / released funds</span><strong>{money(review.riderReturnedMinor,review.currency)}</strong></div>}</div>{review.driverAssessment&&<p className="d-muted">The driver fee is recorded for review. The rider receives the full fare back.</p>}<button className="d-cancel-selected" onClick={()=>setStep('reasons')} disabled={busy}><span><small>Reason for cancellation</small><strong>{selected?.label}</strong></span><Icon name="chevron"/></button>
      <div className="d-cancel-code"><div><Icon name="lock"/><strong>Cancellation verification</strong></div><p>Your code appears in your Bazaara Drive app notifications.</p><Button secondary disabled={busy||lockedSeconds>0||!canResend||!validReason} onClick={()=>void perform(async()=>{const result=await command<Challenge>(base+'/cancellation-code',{reasonCode,...(reasonCode==='OTHER'?{reason:reason.trim()}:{}),expectedFeeMinor:review.feeMinor});setChallenge(result);setCode('');setReview({...result.review,codeLockedUntil:null});window.dispatchEvent(new Event(NOTIFICATION_REFRESH));setNotice('Cancellation code sent to your app notifications.');})}>{!challenge?'Send cancellation code':canResend?'Resend cancellation code':'Resend in '+Math.max(0,Math.ceil((Date.parse(challenge.resendAt)-clock)/1000))+'s'}</Button>{challenge&&<button className="d-text-button" onClick={()=>window.dispatchEvent(new Event(NOTIFICATION_REFRESH))}><Icon name="bell"/>View code notification</button>}<label className="d-field"><span className="d-sr-only">Cancellation code</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="Enter cancellation code"/></label><small>{expired?'This code expired. Request another code.':'Enter the code to confirm cancellation.'}</small></div></>}
      <div className="d-cancel-buttons"><Button disabled={busy} onClick={onClose}>Keep ride</Button>{step==='reasons'?<Button secondary disabled={busy||!validReason} onClick={()=>setStep('confirm')}>Continue</Button>:<Button danger disabled={busy||lockedSeconds>0||!challenge||expired||!validReason||code.length!==6} onClick={()=>void perform(async()=>{const result=await command<{ride:Detail['ride']}>(base+'/status',{status:'CANCELLED',challengeId:challenge!.challengeId,cancellationCode:code},'PATCH');if(result?.ride?.id!==detail.ride.id||result.ride.status!=='CANCELLED')throw new Error('Drive has not confirmed cancellation. Check your trip before retrying.');window.dispatchEvent(new Event(NOTIFICATION_REFRESH));await onCancelled(result.ride);onClose();})}>{busy?'Verifying…':'Verify & cancel ride'}</Button>}</div>
    </>}
  </Modal>;
}

type CodeNotification={id:string;title:string;body:string;rideId:string;challengeId:string;expiresAt:string};
export function CancellationNotifications({role}:{role:Role}) {
const __bzEffectGuard0=useSyncGuard();

  const [items,setItems]=useState<CodeNotification[]>([]),[message,setMessage]=useState(''),[host,setHost]=useState<HTMLElement|null>(null);const hidden=useRef(new Set<string>()),stopped=useRef(false);
  useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
stopped.current=false;let loading=false;async function poll(){if(loading||document.visibilityState==='hidden')return;loading=true;try{const result=await api<{notifications:CodeNotification[]}>('/v1/drive/notifications?role='+role);if(!stopped.current&&!document.hidden)((value:Parameters<typeof setItems>[0])=>__bzEffectCurrent0()?setItems(value):undefined)(result.notifications);}catch{if(!stopped.current)((value:Parameters<typeof setItems>[0])=>__bzEffectCurrent0()?setItems(value):undefined)([]);}finally{loading=false;}}
    const force=()=>{hidden.current.clear();((value:Parameters<typeof setMessage>[0])=>__bzEffectCurrent0()?setMessage(value):undefined)('');void poll();};const visibility=()=>{if(document.visibilityState==='hidden')((value:Parameters<typeof setItems>[0])=>__bzEffectCurrent0()?setItems(value):undefined)([]);else void poll();};window.addEventListener(NOTIFICATION_REFRESH,force);document.addEventListener('visibilitychange',visibility);void poll();const t=setInterval(()=>void poll(),2500);return()=>{stopped.current=true;clearInterval(t);window.removeEventListener(NOTIFICATION_REFRESH,force);document.removeEventListener('visibilitychange',visibility);};},[role],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard0();setItems([]);setMessage('');setHost(null);}});
  useEffect(()=>{const chooseHost=()=>setHost(Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)??document.querySelector<HTMLElement>('.d-app')??document.body);chooseHost();const observer=new MutationObserver(chooseHost);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});return()=>observer.disconnect();},[]);
  const item=items.find(x=>!hidden.current.has(x.id));if(!item)return null;const code=item.body.match(/\b\d{6}\b/)?.[0];
  if(!host)return null;return createPortal(<aside className="d-code-notification" role="status" aria-label="Bazaara Drive cancellation code"><span className="d-notification-mark"><Icon name="lock"/></span><div><small>Bazaara Drive</small><strong>{item.title}</strong>{code?<><output aria-label="Your cancellation code">{code}</output><small>Use this code to confirm cancellation.</small></>:<p>{item.body}</p>}{message&&<small>{message}</small>}</div>{code&&<button className="d-button d-copy-code" onClick={()=>void (async()=>{try{if(navigator.clipboard)await navigator.clipboard.writeText(code);else{const el=document.createElement('textarea');el.value=code;el.style.position='fixed';el.style.opacity='0';host.appendChild(el);el.select();const ok=document.execCommand('copy');el.remove();if(!ok)throw Error();}setMessage('Code copied.');}catch{setMessage('Copy unavailable. Enter the code shown here.');}})()}>Copy code</button>}<button className="d-icon-button d-notification-close" aria-label="Dismiss code notification" onClick={()=>{hidden.current.add(item.id);setItems([...items]);}}><Icon name="close"/></button></aside>,host);
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
