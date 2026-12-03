'use client';
import {useEffect,useState} from 'react';
import {api,BASE} from "../../lib/client";
import {useBChat} from "../../state/BChatContext";
import {SettingRow} from "../../components/ui";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../../../packages/platform-sync/src/react";

const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
type PushInfo={configured:boolean;publicKey:string|null;subscriptions:string[]};
export default function BackgroundNotifications(){
const __bzEffectGuard0=useSyncGuard();

 const c=useBChat(),[info,setInfo]=useState<PushInfo|null>(null),[enabled,setEnabled]=useState(false),[otherAccount,setOtherAccount]=useState(false),[busy,setBusy]=useState(false);
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
let active=true;void(async()=>{const i=await api.get<PushInfo>(BASE+'/push'),r='serviceWorker' in navigator?await navigator.serviceWorker.getRegistration('/'):null,s=await r?.pushManager.getSubscription();if(active){((value:Parameters<typeof setInfo>[0])=>__bzEffectCurrent0()?setInfo(value):undefined)(i);((value:Parameters<typeof setEnabled>[0])=>__bzEffectCurrent0()?setEnabled(value):undefined)(!!s&&i.subscriptions.includes(s.endpoint));((value:Parameters<typeof setOtherAccount>[0])=>__bzEffectCurrent0()?setOtherAccount(value):undefined)(!!s&&!i.subscriptions.includes(s.endpoint));}})().catch(()=>{});return()=>{active=false;};},[c.user.id],["account","chat","notifications"],{...({}),onAccessLost:()=>{__bzEffectGuard0();setInfo(null);setEnabled(false);setOtherAccount(false);}});
 async function change(){setBusy(true);try{
  if(!('serviceWorker' in navigator)||!('PushManager' in window))throw Error('This browser does not support background notifications');
  if(enabled||otherAccount){const r=await navigator.serviceWorker.ready,s=await r.pushManager.getSubscription();if(s){await api.request(BASE+'/push/subscriptions',{method:'DELETE',body:{endpoint:s.endpoint}});await s.unsubscribe();}setEnabled(false);setOtherAccount(false);return;}
  if(!info?.publicKey)throw Error('The background notification service is not enabled for this workspace');
  if(await Notification.requestPermission()!=='granted')throw Error('Allow notifications in your browser settings to enable background alerts');await navigator.serviceWorker.register('/bchat-worker.js',{updateViaCache:'none'});const r=await navigator.serviceWorker.ready,s=await r.pushManager.getSubscription()??await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(info.publicKey)});await api.post(BASE+'/push/subscriptions',s.toJSON());await c.savePrefs({desktopNotifications:true});setEnabled(true);
 }catch(e){c.notice(e instanceof Error?e.message:'Could not update browser notifications');}finally{setBusy(false);}}
 return <SettingRow title="Background browser alerts" detail={otherAccount?'This browser has a subscription linked to another account. Reset it before enabling alerts for this account.':!info?.configured?'Background alerts are not enabled for this workspace. Ask your administrator to enable the service.':enabled?'Enabled · Generic alerts protect chat previews when BChat is closed':'Available · Your browser permission is required'} icon="bell"><button disabled={busy||!enabled&&!otherAccount&&!info?.configured} onClick={()=>void change()}>{otherAccount?'Reset browser link':enabled?'Disable':'Enable'}</button></SettingRow>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
