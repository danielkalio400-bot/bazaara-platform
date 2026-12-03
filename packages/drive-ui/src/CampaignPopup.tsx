'use client';
import {readCampaigns,campaignPickup} from './campaign-context';

import {useEffect,useRef,useState} from 'react';
import {driveSeasonalSurfaceURL,DRIVE_CELEBRATIONS,type DriveCelebration} from '@bazaara/contracts';
import {api,command} from './client';
import {useDriveAnnouncements} from './Announcements';
import {Button,Modal} from './ui';
import type {Role} from './model';
type Campaign={event?:DriveCelebration;kind?:string;id:string;title:string;body:string;terms:string;endsAt:string;version:number;websitePath:string};
export default function CampaignPopup({role,accountId,enabled}:{role:Role;accountId:string;enabled:boolean}){
 const audio=useDriveAnnouncements(),current=useRef(audio);current.current=audio;
 const [campaign,setCampaign]=useState<Campaign|null>(null),[terms,setTerms]=useState(false);
 const showing=useRef<Campaign|null>(null),generation=useRef(0);showing.current=campaign;
 useEffect(()=>{
  if(!enabled||!accountId){setCampaign(null);return;}
  let stopped=false,busy=false;
  const valid=()=>!stopped&&(window as Window&{__DRIVE_FOREGROUND__?:boolean}).__DRIVE_FOREGROUND__!==false&&navigator.onLine&&document.visibilityState==='visible'&&!current.current.isTripActive()&&(showing.current?document.querySelectorAll('dialog[open]').length<=1:!document.querySelector('dialog[open]'));
  async function refresh(){
   if(!valid()||busy)return;busy=true;const request=++generation.current;
   try{
    const result=await readCampaigns<{campaigns:Campaign[]}>(role,true);
    if(!valid()||request!==generation.current)return;
    if(showing.current){const active=await readCampaigns<{campaigns:Campaign[]}>(role);if(valid()&&request===generation.current&&!active.campaigns.some(row=>row.id===showing.current?.id&&row.version===showing.current.version))setCampaign(null);return;}
    const candidate=result.campaigns[0];if(!candidate)return;
    const claim=await command<{granted:boolean;campaign:Campaign|null}>('/v1/drive/campaigns/'+candidate.id+'/interaction',{role,event:'CLAIMED',point:role==='RIDER'?campaignPickup():undefined});
    if(valid()&&request===generation.current&&claim.granted&&claim.campaign&&Date.parse(claim.campaign.endsAt)>Date.now()){setTerms(false);setCampaign(claim.campaign);}
   }catch{if(!stopped)setCampaign(null);}finally{busy=false;}
  }
  const foreground=()=>{if(!valid()){generation.current++;setCampaign(null);}else void refresh();};
  const timer=setInterval(()=>void refresh(),30000),guard=setInterval(()=>{if(showing.current&&(!valid()||Date.parse(showing.current.endsAt)<=Date.now())){generation.current++;setCampaign(null);}},250);
  window.addEventListener('bazaara-drive:audio-visibility',foreground);window.addEventListener('online',foreground);document.addEventListener('visibilitychange',foreground);void refresh();
  return()=>{stopped=true;generation.current++;clearInterval(timer);clearInterval(guard);window.removeEventListener('bazaara-drive:audio-visibility',foreground);window.removeEventListener('online',foreground);document.removeEventListener('visibilitychange',foreground);};
 },[role,accountId,enabled]);
 useEffect(()=>{if(campaign)void command('/v1/drive/campaigns/'+campaign.id+'/interaction',{role,event:'VIEWED',point:role==='RIDER'?campaignPickup():undefined}).catch(()=>{});},[campaign?.id,role]);
 function dismiss(){const row=showing.current;setCampaign(null);if(row)void command('/v1/drive/campaigns/'+row.id+'/interaction',{role,event:'DISMISSED'}).catch(()=>{});}
 if(!enabled||!campaign)return null;
 return <Modal title={campaign.title} onClose={dismiss}>{campaign.event&&DRIVE_CELEBRATIONS.includes(campaign.event)&&<div aria-hidden="true" style={{height:80,backgroundImage:driveSeasonalSurfaceURL(campaign.event),backgroundRepeat:'no-repeat',backgroundPosition:'right'}}/>}<p>{campaign.kind==='PROMOTION'?'Promotional offer':campaign.kind==='GAME'?'Game invitation':campaign.kind==='PROGRAMME'?'Programme update':'Celebration greeting'}</p><p>{campaign.body}</p><Button secondary onClick={()=>{setTerms(!terms);void command('/v1/drive/campaigns/'+campaign.id+'/interaction',{role,event:'CLICKED',point:role==='RIDER'?campaignPickup():undefined}).catch(()=>{});}}>Read published terms</Button>{terms&&<p style={{whiteSpace:'pre-wrap'}}>{campaign.terms}</p>}<p>This update does not book a ride or authorize payment. Updates remain in Account → Celebration updates.</p>{campaign.kind==='GAME'&&<Button onClick={()=>{dismiss();window.dispatchEvent(new Event('bazaara-drive:open-pool'));}}>Open Celebration Pool</Button>}<Button onClick={dismiss}>Dismiss</Button></Modal>;
}
