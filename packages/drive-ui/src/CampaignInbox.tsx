'use client';
import {DriveSkeleton} from './DriveSkeleton';

import {DRIVE_CELEBRATIONS,driveSeasonalSurfaceURL,type DriveCelebration} from '@bazaara/contracts';
import {readCampaigns} from './campaign-context';


import {useCallback,useEffect,useRef,useState} from 'react';
import {AccountHeader} from './account-ui';
import {Button,Notice} from './ui';
import {useProgramLoad} from './AccountPrograms';
import type {Role} from './model';
type Campaign={id:string;event:DriveCelebration;kind?:string;title:string;body:string;terms:string;endsAt:string;version:number};

export default function CampaignInbox({role,accountId,onExit}:{role:Role;accountId:string;onExit:()=>void}){
 const read=useCallback(()=>readCampaigns<{campaigns:Campaign[]}>(role),[role]);
 const load=useProgramLoad<{campaigns:Campaign[]}>('/v1/drive/campaigns',true,read);
 const reload=useRef(load.reload);reload.current=load.reload;
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')reload.current();};const timer=setInterval(refresh,30000);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};},[role,accountId]);
 const [dismissed,setDismissed]=useState<string[]>([]),[expanded,setExpanded]=useState('');
 const key='bazaara:drive:campaign-dismissals:'+accountId+':'+role;
 useEffect(()=>{try{const saved=JSON.parse(sessionStorage.getItem(key)??'[]');setDismissed(Array.isArray(saved)?saved.filter(value=>typeof value==='string').slice(0,200):[]);}catch{setDismissed([]);}},[key]);
 function dismiss(campaign:Campaign){const next=[...dismissed,campaign.id+':'+campaign.version].slice(-200);setDismissed(next);try{sessionStorage.setItem(key,JSON.stringify(next));}catch{}}
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const visible=load.data?.campaigns.filter(campaign=>Date.parse(campaign.endsAt)>now&&!dismissed.includes(campaign.id+':'+campaign.version))??[];
 return <section className="da-page da-settings">
  <AccountHeader title="Celebration updates" onBack={onExit}/>
  <div className="da-body">
   {load.loading&&!load.data&&<DriveSkeleton label="Loading approved updates"/>}
   {load.error&&<><Notice error>{load.error}</Notice><Button secondary onClick={load.reload}>Retry updates</Button></>}
   {load.data&&!visible.length&&<p>No current celebration updates. You can manage Promotions in Communication settings. Updates are suppressed during an active booking or trip.</p>}
   {visible.map(campaign=><article className="da-card" key={campaign.id} style={{padding:16,marginBlock:12}}>
    {DRIVE_CELEBRATIONS.includes(campaign.event)&&<div aria-hidden="true" style={{height:80,backgroundImage:driveSeasonalSurfaceURL(campaign.event),backgroundRepeat:"no-repeat",backgroundPosition:"right"}}/>}
    <h2>{campaign.title}</h2><p>{campaign.body}</p><p>Ends {new Date(campaign.endsAt).toLocaleString()}</p>
    <Button secondary onClick={()=>setExpanded(expanded===campaign.id?'':campaign.id)}>View published terms</Button>
    {expanded===campaign.id&&<p style={{whiteSpace:'pre-wrap'}}>{campaign.terms}</p>}
    {campaign.kind==='GAME'&&<Button onClick={()=>window.dispatchEvent(new Event('bazaara-drive:open-pool'))}>Open Celebration Pool</Button>}<Button secondary onClick={()=>dismiss(campaign)}>Dismiss this update</Button>
   </article>)}
  </div>
 </section>;
}
