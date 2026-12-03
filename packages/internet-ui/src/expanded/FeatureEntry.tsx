'use client';
import {useEffect,useState,lazy,Suspense} from 'react';
import {createPortal} from 'react-dom';
import './styles.css';
const Workbench=lazy(()=>import('./Workbench'));
const selectors:Record<string,string[]>={search:['.bzs-header-actions'],maps:['.bm17-tools header','.bs-head'],news:['.ig5-top-actions'],translate:['.ig5-top-actions'],lens:['.ig5-top-actions'],files:['.top-right'],drive:['.dv14-app'],browser:['.bz-browser-top']};
export default function FeatureEntry({product}:{product:string}){
 const [host,setHost]=useState<HTMLElement|null>(null),[open,setOpen]=useState(false);
 useEffect(()=>{let slot:HTMLSpanElement|null=null;const attach=()=>{const targets=selectors[product]||['.internet-header'];const parent=targets.map(s=>document.querySelector<HTMLElement>(s)).find(el=>el&&el.getClientRects().length);if(!parent||slot?.isConnected&&slot.parentElement===parent)return;slot?.remove();slot=document.createElement('span');slot.className='if-entry';parent.append(slot);setHost(slot);};attach();const observer=new MutationObserver(attach);observer.observe(document.body,{childList:true,subtree:true});window.addEventListener('resize',attach);return()=>{observer.disconnect();window.removeEventListener('resize',attach);slot?.remove()};},[product]);
 return <>{host&&createPortal(<button className="if-entry-button" aria-label={'Open '+(product==='keyboard'?'Bboard':product)+' feature tools'} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><span aria-hidden="true">☷</span><span className="if-entry-label">Tools</span></button>,host)}{open&&<Suspense fallback={null}><Workbench product={product} close={()=>setOpen(false)}/></Suspense>}</>;
}
