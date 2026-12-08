'use client';

import {DriveSkeleton,SkeletonBlock} from './DriveSkeleton';
import WalletAddress from './WalletAddress';
import {useEffect,useRef,useState,type MouseEvent,type ReactNode} from 'react';
import {api,DriveError,errorText,signIn,driveSyncOptions} from './client';
import {money,type Wallet} from './model';
import {Button,Icon,Notice} from './ui';
import {openNativeWallet,walletHref,type WalletAction} from './wallet-links';
import './wallet.css';

import {useSyncReload} from '../../platform-sync/src/react';
type Activity={id:string;reference:string;kind:string;direction:'IN'|'OUT';amountMinor:number;currency:string;description:string|null;createdAt:string};
type Overview=Wallet&{activeRideCount?:number;completedRideCount?:number;recentActivity?:Activity[];driver?:{payoutAvailableMinor:number;reconciled:boolean}|null};

const glyphs={
 refresh:'M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1',
 eye:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12m13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 hidden:'m3 3 18 18M10 5a12 12 0 0 1 2 0c7 0 10 7 10 7a17 17 0 0 1-3 4M6 6a22 22 0 0 0-4 6s3 7 10 7c2 0 4-1 5-2M10 10a3 3 0 0 0 4 4',
 withdraw:'M7 17 18 6M8 6h10v10M4 16v5h16',
 link:'m10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
};
function Glyph({name}:{name:keyof typeof glyphs}){return <svg viewBox="0 0 24 24" className="d-icon" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyphs[name]}/></svg>;}
function label(value:string){return value.replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase());}

// Keep Rider/Driver mounted underneath this dialog, including an unfinished booking.
export default function WalletPanel({signed,onClose,onEarnings}:{signed:boolean;onClose:()=>void;onEarnings?:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),close=useRef(onClose);close.current=onClose;
 const [data,setData]=useState<Overview|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(signed),[updatedAt,setUpdatedAt]=useState<Date|null>(null);
 const [hidden,setHidden]=useState(false),[authExpired,setAuthExpired]=useState(false),[linkError,setLinkError]=useState('');
 const refresh=useRef<()=>void>(()=>{}),alive=useRef(false);
 useSyncReload(()=>refresh.current(),['wallet','drive.rides'],driveSyncOptions());
 const needsSignIn=!signed||authExpired;
 useEffect(()=>{
  alive.current=true;
  const element=dialog.current,previousFocus=document.activeElement;
  const cancel=(event:Event)=>{event.preventDefault();close.current();};
  element?.addEventListener('cancel',cancel);element?.showModal();
  return()=>{alive.current=false;element?.removeEventListener('cancel',cancel);element?.close();if(previousFocus instanceof HTMLElement&&document.contains(previousFocus))previousFocus.focus();};
 },[]);
 useEffect(()=>{
  let stopped=false,running=false,unauthorized=false;
  setData(null);setError('');setUpdatedAt(null);setAuthExpired(false);setHidden(false);setLinkError('');
  const controller=new AbortController();
  async function load(){
   if(!signed||running||stopped||unauthorized)return;
   running=true;setLoading(true);
   try{const value=await api<Overview>('/v1/drive/wallet','GET',undefined,undefined,controller.signal);if(!stopped){setData(value);setUpdatedAt(new Date());setError('');}}
   catch(cause){if(!stopped){if(cause instanceof DriveError&&cause.status===401){unauthorized=true;setData(null);setUpdatedAt(null);setAuthExpired(true);}else setError(errorText(cause));}}
   finally{running=false;if(!stopped)setLoading(false);}
  }
  refresh.current=()=>void load();void load();
  const visible=()=>{if(document.visibilityState==='visible')void load();};
  document.addEventListener('visibilitychange',visible);
  window.addEventListener('online',visible);
  return()=>{stopped=true;controller.abort();window.removeEventListener('online',visible);document.removeEventListener('visibilitychange',visible);refresh.current=()=>{};};
 },[signed]);
 function follow(event:MouseEvent<HTMLAnchorElement>,action:WalletAction){
  setLinkError('');
  // In a browser, let the real anchor open its tab during this user gesture.
  const request=openNativeWallet(action);
  if(request){event.preventDefault();void request.catch(cause=>{if(alive.current)setLinkError(errorText(cause));});}
 }
 async function login(){try{setLinkError('');await signIn();}catch(cause){if(alive.current)setLinkError(errorText(cause));}}
 function walletLink(action:WalletAction,children:ReactNode,className='dw-link'){
  return <a className={className} href={walletHref(action)} target="_blank" rel="noopener noreferrer" aria-label={action==='fund'?'Add money in Bazaara Wallet':action==='withdraw'?'Withdraw in Bazaara Wallet':action==='history'?'View all Wallet history':'Get Wallet help'} onClick={event=>follow(event,action)}>{children}</a>;
 }
 const amount=(value:number,currency:string)=>hidden?'••••••':money(value,currency);
 return <dialog ref={dialog} className="d-wallet-dialog d-wallet-v25" aria-labelledby="drive-wallet-title">
  <header className="dw-header"><button type="button" className="dw-icon-button" aria-label="Back to Drive" onClick={onClose} autoFocus><Icon name="back"/></button><h1 id="drive-wallet-title">Bazaara Wallet</h1>{!needsSignIn&&<button type="button" className="dw-icon-button dw-refresh" aria-label={loading?'Refreshing Wallet':'Refresh Wallet'} disabled={loading} onClick={()=>refresh.current()}><Glyph name="refresh"/></button>}</header>
  <div className="dw-body">
   {linkError&&<div className="dw-wide"><Notice error>{linkError}</Notice></div>}
   {needsSignIn?<section className="dw-state dw-wide"><Icon name="wallet"/><h2>{authExpired?'Sign in again':'Your Bazaara Wallet'}</h2><p>Sign in with BazID to view your shared balance and Drive activity.</p><Button onClick={()=>void login()}>Sign in with BazID</Button></section>:<>
    {error&&<div className="dw-wide"><Notice error>{error}{data?' Showing your last confirmed balance. Changes synchronize when the connection returns.':''}</Notice></div>}
    {!data?<section className="dw-wide" aria-busy={loading}>{loading?<div className="drive-wallet-skeleton" role="status" aria-label="Loading your Wallet">
     <div className="dw-card" aria-hidden="true">
      <div className="dw-card-top">Available balance</div>
      <SkeletonBlock width="70%" height={36}/>
      <div className="dw-card-bottom"><SkeletonBlock width="45%" height={12}/></div>
     </div>
     <section className="dw-activity"><h2>Drive activity</h2><DriveSkeleton label="Loading Wallet activity" rows={3}/></section>
    </div>:<div className="dw-state"><Icon name="wallet"/><h2>Wallet is unavailable</h2><p>Check your connection and try again.</p><Button secondary onClick={()=>refresh.current()}>Try again</Button></div>}</section>:<>
     {data.wallet.status!=='ACTIVE'&&<div className="dw-wide"><Notice error>Wallet status: {label(data.wallet.status)}. Contact Wallet help for assistance.</Notice></div>}
     <div className="dw-overview">
      <section className="dw-card" aria-label="Shared Wallet balance">
       <div className="dw-card-top"><span>Available balance</span><button type="button" className="dw-icon-button" aria-label={hidden?'Show amounts':'Hide amounts'} aria-pressed={hidden} onClick={()=>setHidden(value=>!value)}><Glyph name={hidden?'hidden':'eye'}/></button></div>
       <strong className="dw-balance" aria-label={hidden?'Balance hidden':undefined}>{amount(data.wallet.availableMinor,data.wallet.currency)}</strong>
       <div className="dw-card-bottom"><span className="dw-currency">{data.wallet.currency}</span><span className="dw-shared"><Glyph name="link"/>Shared across Bazaara</span></div>
      </section>
      <nav className="dw-actions" aria-label="Shared Wallet actions">
       {walletLink('fund',<><Icon name="plus"/><span>Add money</span></>,'dw-action primary')}
       {walletLink('withdraw',<><Glyph name="withdraw"/><span>Withdraw</span></>,'dw-action')}
       {walletLink('history',<><Icon name="clock"/><span>History</span></>,'dw-action')}
      </nav>
      <WalletAddress/><p className="dw-service-note">Opens Bazaara Wallet. Your Drive trip stays open.</p>
      <details className="dw-funds">
       <summary><span className="dw-fund"><span><Icon name="lock"/>Held for rides</span><strong>{amount(data.heldFareMinor,data.wallet.currency)}</strong><small>View details</small></span><span className="dw-fund"><span><Icon name="trip"/>Active trips</span><strong>{data.activeRideCount??'—'}</strong><small>Ride funds</small></span></summary>
       <div className="dw-funds-copy"><p>Held funds cover your booked rides and are separate from your available balance. The amount is settled or released according to the trip outcome.</p><p>{data.activeRideCount===0?'No funds are currently held for active rides.':'Open Trips in Drive to see your ride details.'}</p></div>
      </details>
      <p className="dw-info"><Icon name="info"/><span>Held funds are separate from your available balance.</span></p>
      {data.driver&&<section className="dw-earnings"><h2>Drive earnings</h2><p>{data.driver.reconciled?<>{amount(data.driver.payoutAvailableMinor,data.wallet.currency)} available to move to Wallet</>:'Your Drive earnings need a balance review.'}</p>{onEarnings&&<Button secondary onClick={onEarnings}>View earnings</Button>}</section>}
     </div>
     <section className="dw-activity" aria-labelledby="drive-wallet-activity-title"><div className="dw-section-title"><h2 id="drive-wallet-activity-title">Drive activity</h2>{walletLink('history','View all')}</div>
      {data.recentActivity?.length?<div className="dw-receipts">{data.recentActivity.map(item=><details className="dw-receipt" key={item.id}><summary><span className="dw-receipt-icon"><Icon name={item.direction==='IN'?'plus':'trip'}/></span><span className="dw-receipt-name"><strong>{item.description||label(item.kind)}</strong><small>{new Date(item.createdAt).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</small></span><span className={'dw-amount'+(item.direction==='IN'?' in':'')}>{hidden?'••••••':(item.direction==='IN'?'+':'−')+money(item.amountMinor,item.currency)}</span></summary><dl><dt>Reference</dt><dd>{item.reference}</dd><dt>Type</dt><dd>{label(item.kind)}</dd><dt>Time</dt><dd>{new Date(item.createdAt).toLocaleString('en-NG')}</dd></dl></details>)}</div>:<div className="dw-empty"><span className="dw-empty-icon"><Icon name="trip"/></span><h3>No ride payments yet</h3><p>Trip charges and refunds will appear here.</p></div>}
     </section>
     {updatedAt&&<p className="dw-updated dw-wide" role="status">{loading?'Refreshing Wallet…':'Last refreshed '+updatedAt.toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit'})}</p>}
    </>}
   </>}
   <footer className="dw-footer">{walletLink('help',<><Icon name="help"/>Wallet help</>)}<Button secondary onClick={onClose}>Back to Drive</Button></footer>
  </div>
 </dialog>;
}
