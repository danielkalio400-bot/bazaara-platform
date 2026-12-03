'use client';
import {useEffect,useRef,useState} from 'react';
import {campaignNotice,type CampaignNotice} from '../../contracts/src/drive-campaign-notifications';
import {api,errorText,isNative,nativeCall} from './client';
import {useDriveAnnouncements} from './Announcements';
import {Button,Modal,Notice} from './ui';
import type {Role} from './model';
type Published={kind?:string;id:string;title:string;body:string;terms:string;state:string;startsAt:string;endsAt:string};
type View={target:CampaignNotice;campaign:Published|null;error:string};
export default function CampaignNotificationViewer({role,accountId}:{role:Role;accountId:string}){
 const audio=useDriveAnnouncements(),audioRef=useRef(audio);audioRef.current=audio;
 const [view,setView]=useState<View|null>(null),pending=useRef<CampaignNotice|null>(null),shown=useRef<View|null>(null),retry=useRef<()=>void>(()=>{});shown.current=view;
 useEffect(()=>{
  let alive=true,busy=false,generation=0,lastAttempt=0;
  const visible=()=>document.visibilityState==='visible'&&(window as Window&{__DRIVE_FOREGROUND__?:boolean}).__DRIVE_FOREGROUND__!==false&&!audioRef.current.isTripActive();
  function accept(target:CampaignNotice){if(pending.current?.notificationId===target.notificationId)return;pending.current=target;generation++;lastAttempt=0;setView(null);void refresh();}
  async function refresh(){
   const target=pending.current;if(!alive||!target||!visible()||busy||shown.current)return;
   if(document.querySelector('dialog[open]'))return;
   const attempt=++generation;busy=true;lastAttempt=Date.now();
   try{
    const result=await api<{deferred:boolean;campaign:Published|null;acceptsNewBookings:false}>('/v1/drive/campaigns/'+target.campaignId+'/destination?role='+role+'&notificationId='+target.notificationId);
    if(!alive||attempt!==generation||!visible())return;
    if(result.deferred)return;
    if(!result.campaign||result.campaign.id!==target.campaignId||typeof result.campaign.terms!=='string'||result.acceptsNewBookings!==false)throw Error('Published update could not be verified.');
    setView({target,campaign:result.campaign,error:''});
   }catch(e){if(alive&&attempt===generation&&visible())setView({target,campaign:null,error:errorText(e)});}
   finally{busy=false;}
  }
  async function ready(){if(!isNative())return;try{const result=await nativeCall<{targets:CampaignNotice[]}>('campaignReady',{accountId});if(alive)for(const value of result.targets){const target=campaignNotice({resourceType:'DriveCampaign',resourceId:value.campaignId,notificationId:value.notificationId,driveRole:value.role},role);if(target)accept(target);}}catch{/* Authentication and connectivity stay recoverable through the existing app. */}}
  const receive=(event:Event)=>{const value=(event as CustomEvent<CampaignNotice>).detail,target=campaignNotice({resourceType:'DriveCampaign',resourceId:value?.campaignId,notificationId:value?.notificationId,driveRole:value?.role},role);if(target)accept(target);};
  const foreground=()=>{void ready();if(!visible()){generation++;setView(null);}else void refresh();};
  retry.current=()=>{shown.current=null;setView(null);lastAttempt=0;void refresh();};
  const timer=setInterval(()=>{if(!visible()||(shown.current&&document.querySelectorAll('dialog[open]').length>1)){if(shown.current){generation++;setView(null);}return;}if(pending.current&&!shown.current&&Date.now()-lastAttempt>=5000)void refresh();},250);
  window.addEventListener('bazaara-drive:campaign-open',receive);window.addEventListener('online',foreground);window.addEventListener('focus',foreground);document.addEventListener('visibilitychange',foreground);void ready();
  return()=>{alive=false;generation++;pending.current=null;shown.current=null;clearInterval(timer);window.removeEventListener('bazaara-drive:campaign-open',receive);window.removeEventListener('online',foreground);window.removeEventListener('focus',foreground);document.removeEventListener('visibilitychange',foreground);};
 },[role,accountId]);
 useEffect(()=>{audioRef.current.revalidate();},[view]);
 function close(){const target=pending.current;pending.current=null;shown.current=null;setView(null);if(target&&isNative())void nativeCall('campaignOpened',{notificationId:target.notificationId}).catch(()=>{});}
 if(!view)return null;
 return <Modal title={view.campaign?.title??'Celebration update'} onClose={close}>{view.error?<><Notice error>{view.error}</Notice><Button secondary onClick={()=>retry.current()}>Retry published update</Button></>:view.campaign&&<><p>{view.campaign.body}</p><h2>Published terms</h2><p style={{whiteSpace:'pre-wrap'}}>{view.campaign.terms}</p><p>{view.campaign.state==='APPROVED'&&Date.parse(view.campaign.endsAt)>Date.now()?'Published update':'Expired or withdrawn update'} · Ends {new Date(view.campaign.endsAt).toLocaleString()}</p><p>Reading this update does not book a ride, claim a prize or authorize payment.</p>{view.campaign.kind==='GAME'&&view.campaign.state==='APPROVED'&&Date.parse(view.campaign.startsAt)<=Date.now()&&Date.parse(view.campaign.endsAt)>Date.now()&&<Button onClick={()=>{close();window.dispatchEvent(new Event('bazaara-drive:open-pool'));}}>Open Celebration Pool</Button>}</>}<Button secondary onClick={close}>Close update</Button></Modal>;
}
