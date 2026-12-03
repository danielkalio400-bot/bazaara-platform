'use client';
import CampaignNotificationViewer from './CampaignNotificationViewer';
import {TripRecoveryScope} from './TripRecoveryScope';
import DriveLoading from './DriveLoading';
import MotionRuntime from './MotionRuntime';
import SeasonalAudio from './SeasonalAudio';
import CampaignPopup from './CampaignPopup';
import {DriveSeasonalProvider} from './SeasonalGreeting';
import RideFlowTools from './RideFlowTools';
import WebsiteLegal from './WebsiteLegal';
import {AppearanceRuntime} from './Appearance';
import {LocalizationProvider,LocalizedText} from './localization';
import './experience.css';
import './activity.css';
import './responsive.css';
import ViewportRuntime from './ViewportRuntime';
import TripAudio from './TripAudio';
import SupportLauncher from './SupportLauncher';
import {DriveAnnouncementsProvider} from './Announcements';
import {useEffect,useState,useRef} from 'react';import {api,DriveError,errorText,signIn,WALLET_OPEN_EVENT,driveSyncOptions} from './client';import type {Role,Settings as Preferences} from './model';import Rider from './Rider';import Driver from './Driver';import Account from './Account';import WalletPanel from './Wallet';import {CancellationNotifications} from './Cancellation';import {Icon,Notice} from './ui';
import {useSyncGuard,useSyncReload} from '../../platform-sync/src/react';
export default function DriveApp({role}:{role:Role}){const[poolOpen,setPoolOpen]=useState(false);useEffect(()=>{const open=()=>{setPoolOpen(true);setTab('account');};window.addEventListener('bazaara-drive:open-pool',open);return()=>window.removeEventListener('bazaara-drive:open-pool',open);},[]);const[account,setAccount]=useState<{id:string;displayName:string|null}|null>(null),[loaded,setLoaded]=useState(false),[tab,setTab]=useState('home'),[settings,setSettings]=useState<Preferences|null>(null),[version,setVersion]=useState(0),[error,setError]=useState(''),[walletOpen,setWalletOpen]=useState(false),[attempt,setAttempt]=useState(0),[connectionError,setConnectionError]=useState(''),[accountNested,setAccountNested]=useState(false),[documentReason,setDocumentReason]=useState('');useEffect(()=>{const open=()=>setWalletOpen(true);window.addEventListener(WALLET_OPEN_EVENT,open);return()=>window.removeEventListener(WALLET_OPEN_EVENT,open);},[]);const accountGuard=useSyncGuard();
async function refreshAccount(){const current=accountGuard();try{const me=await api<{user:{id:string;displayName:string|null}}>('/v1/drive/account');if(!current())return;setAccount(me.user);if(!queued.current){const p=await api<{settings:Preferences;version:number}>('/v1/drive/settings/'+role);if(current()&&!queued.current){setSettings(p.settings);setVersion(p.version);settingsRef.current=p.settings;versionRef.current=p.version;}}if(current()){setConnectionError('');setError('');setLoaded(true);}}catch(e){if(!current())return;if(e instanceof DriveError&&e.status===401){setAccount(null);setSettings(null);setLoaded(true);setConnectionError('');setTab('home');setWalletOpen(false);}else{setConnectionError(errorText(e));if(loaded)setError(errorText(e));}}}
useSyncReload(() => {
  if (loaded) return refreshAccount();
}, ['account', 'drive.account', 'access'], {
  ...driveSyncOptions(),
  onAccessLost: () => {
    if (!loaded) return;
    accountGuard();
    setAccount(null);
    setSettings(null);
    setLoaded(true);
    setTab('home');
    setWalletOpen(false);
  },
});
useEffect(() => {
  setConnectionError('');
  const startupTimeout = setTimeout(() => {
    accountGuard();
    setConnectionError('Drive did not finish loading your account and settings. Try again.');
  }, 50000);
  void refreshAccount().finally(() => clearTimeout(startupTimeout));
  return () => clearTimeout(startupTimeout);
}, [role, attempt, accountGuard]);
const settingsRef=useRef(settings),versionRef=useRef(version),saveQueue=useRef(Promise.resolve()),queued=useRef(0);settingsRef.current=settings;versionRef.current=version;
async function save(changes:Partial<Preferences>){queued.current++;const optimistic={...settingsRef.current,...changes} as Preferences;settingsRef.current=optimistic;setSettings(optimistic);
 const request=saveQueue.current.catch(()=>{}).then(async()=>{try{const p=await api<{settings:Preferences;version:number}>('/v1/drive/settings/'+role,'PATCH',{version:versionRef.current,changes});versionRef.current=p.version;setVersion(p.version);if(queued.current===1){settingsRef.current=p.settings;setSettings(p.settings);}}catch(e){try{const p=await api<{settings:Preferences;version:number}>('/v1/drive/settings/'+role);versionRef.current=p.version;settingsRef.current=p.settings;setVersion(p.version);setSettings(p.settings);}catch{}throw e;}finally{queued.current--;}});saveQueue.current=request;return request;}
useEffect(()=>{const refresh=()=>void refreshAccount();window.addEventListener('bazaara-drive:profile-refresh',refresh);return()=>window.removeEventListener('bazaara-drive:profile-refresh',refresh);},[role]);useEffect(()=>{const unavailable=()=>setError('Sign-in is currently unavailable.');window.addEventListener('bazaara-drive:sign-in-unavailable',unavailable);return()=>window.removeEventListener('bazaara-drive:sign-in-unavailable',unavailable);},[]);const onSettings=()=>{if(!account){void signIn();return;}setPoolOpen(false);setDocumentReason('');setTab('account');};const name=account?.displayName?.trim()||'Your account';return <TripRecoveryScope accountId={account?.id??null} role={role}><LocalizationProvider language={settings?.language??'en-NG'}><ViewportRuntime/><AppearanceRuntime settings={settings}/><DriveAnnouncementsProvider key={role+':'+(account?.id||'signed-out')} role={role} accountId={account?.id??null}><main className={'d-app'+(settings?.largeText?' d-large-text':'')+(settings?.reducedMotion?' d-reduced-motion':'')} data-theme={settings?.appearance?.toLowerCase()||'light'} data-role={role.toLowerCase()}><DriveSeasonalProvider cacheScope={role+':'+(account?.id??'signed-out')}><MotionRuntime/><CampaignPopup role={role} accountId={account?.id??''} enabled={loaded&&!walletOpen&&(tab==='home'||tab==='account'&&!accountNested)}/><SeasonalAudio role={role} signed={Boolean(account)} enabled={loaded&&tab==='home'&&!walletOpen}/><RideFlowTools role={role}/>{error&&<div className="d-global-error"><Notice error>{error}</Notice></div>}{!loaded?(connectionError?<section className="d-connection-error" role="alert"><h1>Cannot connect to Drive</h1><p>{connectionError}</p><button className="d-button" type="button" onClick={()=>setAttempt(a=>a+1)}>Try again</button></section>:<DriveLoading showOpening={attempt===0}/>):<><div hidden={tab==='account'||tab==='website'}>{role==='RIDER'?<Rider key={account?.id||'signed-out'} signed={Boolean(account)} name={name} settings={settings} tab={tab} setTab={setTab} onSettings={onSettings}/>:<Driver key={account?.id||'signed-out'} signed={Boolean(account)} name={name} settings={settings} tab={tab} setTab={setTab} onSettings={onSettings} onDocuments={reason=>{setDocumentReason(reason);setTab('account');}}/>}</div>{tab==='website'&&<section className="d-settings"><div className="d-settings-body"><h1>Drive website and policies</h1><WebsiteLegal role={role}/></div></section>}{tab==='account'&&<Account initialPool={poolOpen} accountId={account?.id??''} key={(account?.id??'')+String(poolOpen)} initialDocumentsReason={documentReason} role={role} name={name} settings={settings} save={save} onBack={()=>setTab('home')} onPlanRide={()=>setTab('home')} onNestedChange={setAccountNested} onEarnings={()=>setTab(role==='DRIVER'?'earnings':'home')}/>}</>}{loaded&&!(tab==='account'&&accountNested)&&<nav className="d-bottom-nav" aria-label={role==='DRIVER'?'Driver navigation':'Rider navigation'}>{[{key:'home',icon:role==='DRIVER'?'car':'home',label:role==='DRIVER'?'Drive':'Home'},{key:role==='DRIVER'?'earnings':'trips',icon:role==='DRIVER'?'chart':'trip',label:role==='DRIVER'?'Earnings':'Trips'},...(!account&&role==='DRIVER'?[{key:'website',icon:'legal',label:'Website'}]:[]),{key:'account',icon:'user',label:account?'Account':'Sign in'}].map(item=><button key={item.key} className={tab===item.key?'active':''} onClick={()=>item.key==='account'?onSettings():setTab(item.key)} aria-current={tab===item.key?'page':undefined}><Icon name={item.icon}/><span><LocalizedText text={item.label}/></span></button>)}</nav>}{loaded&&account&&<><TripAudio key={'audio:'+account.id+role} role={role}/><CancellationNotifications key={account.id+role} role={role}/><CampaignNotificationViewer key={'campaign-notification:'+account.id+role} role={role} accountId={account.id}/><SupportLauncher key={'support:'+account.id+role} role={role} accountId={account.id}/></>}{walletOpen&&<WalletPanel key={'wallet:'+(account?.id||'signed-out')} signed={Boolean(account)} onClose={()=>setWalletOpen(false)} onEarnings={role==='DRIVER'?()=>{setWalletOpen(false);setTab('earnings');}:undefined}/>}</DriveSeasonalProvider></main></DriveAnnouncementsProvider></LocalizationProvider></TripRecoveryScope>;}
