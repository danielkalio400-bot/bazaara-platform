'use client';
import {useEffect,useState} from 'react';
import {openService} from './client';
import {money,type Wallet} from './model';
import {Icon} from './ui';
const preference='bazaara-drive:hide-wallet-balance';
export default function WalletChip({wallet,signed}:{wallet:Wallet|null;signed:boolean}) {
 const [hidden,setHidden]=useState(true);
 useEffect(()=>{try{setHidden(localStorage.getItem(preference)==='true');}catch{setHidden(true);}},[]);
 function toggle(){setHidden(old=>{const next=!old;try{localStorage.setItem(preference,String(next));}catch{}return next;});}
 return <div className="d-wallet-controls"><button type="button" className="d-wallet-chip" aria-label="Open Bazaara Wallet" onClick={()=>void openService('WALLET')}><Icon name="wallet"/><span><small>Wallet</small><strong>{wallet?(hidden?'••••':money(wallet.wallet.availableMinor,wallet.wallet.currency)):signed?'Loading…':'Sign in'}</strong></span></button>{signed&&<button type="button" className="d-balance-toggle" aria-label={hidden?'Show wallet balance':'Hide wallet balance'} aria-pressed={hidden} onClick={toggle}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{hidden&&<path d="m3 3 18 18"/>}</svg></button>}</div>;
}
