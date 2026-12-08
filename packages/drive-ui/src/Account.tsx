'use client';
import type { ProfileSummary } from './Profile';
import {SkeletonBlock} from './DriveSkeleton';
import CelebrationPool from './CelebrationPool';
import DriversDay from './DriversDay';
import PreviousDriversDay from './PreviousDriversDay';
import CampaignInbox from './CampaignInbox';
import {useEffect,useRef,useState} from 'react';
import {api,errorText,openService} from './client';
import type {Role,Settings as Preferences} from './model';
import {Avatar,Icon,Notice} from './ui';
import Settings from './Settings';
import SeasonalGreeting from './SeasonalGreeting';
import {AccountHeader,AccountRow} from './account-ui';
import {openAccountProfile} from './account-data';
import {useProgramLoad} from './AccountPrograms';
import type {PhotoStatus} from './ProfilePhoto';
import './account.css';
import './programs.css';
type Props={initialPool?:boolean;accountId:string;initialDocumentsReason?:string;role:Role;name:string;settings:Preferences|null;save:(changes:Partial<Preferences>)=>Promise<void>;onBack:()=>void;onEarnings:()=>void;onNestedChange:(nested:boolean)=>void;onPlanRide:()=>void};
export default function Account({accountId,initialDocumentsReason,initialPool,role,name,settings,save,onBack,onEarnings,onNestedChange,onPlanRide}:Props){
 const [page,setPage]=useState(initialDocumentsReason?'documents':initialPool?'pool':'main'),[error,setError]=useState(''),[image,setImage]=useState('');
 const summary=useProgramLoad<ProfileSummary>('/v1/drive/profile/summary?role='+role);
 const photoLoad=useProgramLoad<{photo:PhotoStatus}>('/v1/drive/profile/photo'),photo=photoLoad.data?.photo;
 useEffect(()=>{onNestedChange(page!=='main');return()=>onNestedChange(false);},[page,onNestedChange]);
 const lastPage=useRef(page);
 useEffect(()=>{
  if(page==='main'&&lastPage.current!=='main')photoLoad.reload();
  lastPage.current=page;
 },[page]);
 useEffect(()=>{let stop=false;if(!photo?.hasApprovedPhoto){setImage('');return;}void api<{contentType:string;data:string}>('/v1/drive/profile/photo/image').then(value=>{if(!stop&&/^image\/(jpeg|png|webp)$/.test(value.contentType))setImage('data:'+value.contentType+';base64,'+value.data);}).catch(()=>{});return()=>{stop=true;};},[photo?.version,photo?.hasApprovedPhoto]);
 useEffect(()=>{if(page!=='main'||!photo?.hasPendingPhoto)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')photoLoad.reload();},15000);return()=>clearInterval(timer);},[page,photo?.hasPendingPhoto]);
 async function profile(){try{setError('');await openAccountProfile();}catch(cause){setError(errorText(cause));}}
 function wallet(){void openService('WALLET').catch(cause=>setError(errorText(cause)));}
 const exitProgramme=()=>setPage(role==='DRIVER'?'driver-programmes':'main');
 if(page==='driver-programmes'&&role==='DRIVER')return <section className="da-page">
  <AccountHeader title="Driver programmes" onBack={()=>setPage('main')}/>
  <div className="da-body"><div className="da-card">
   <AccountRow icon="gift" title="Earlier Drivers’ Day nominations" subtitle="Existing programmes and invitation responses" onClick={()=>setPage('previous-drivers-day')}/>
   <AccountRow icon="gift" title="Celebration Pool" subtitle="Nigeria · free seasonal 8-ball competition" onClick={()=>setPage('pool')}/>
   <AccountRow icon="gift" title="Bazaara Drivers’ Day" subtitle="September 30 · programme and invitations" onClick={()=>setPage('drivers-day')}/>
   <AccountRow icon="bell" title="Celebration updates" subtitle="Approved offers, greetings and published terms" onClick={()=>setPage('campaigns')}/>
   <AccountRow icon="gift" title="Seasonal costume centre" subtitle="Optional kits, appointments and collection passes" onClick={()=>setPage('costumes')}/>
  </div></div>
 </section>;
 if(page==='pool')return <CelebrationPool role={role} onExit={exitProgramme}/>;
 if(page==='previous-drivers-day'&&role==='DRIVER')return <PreviousDriversDay onExit={exitProgramme}/>;
 if(page==='drivers-day')return <DriversDay role={role} onExit={exitProgramme}/>;
 if(page==='campaigns')return <CampaignInbox role={role} accountId={accountId} onExit={exitProgramme}/>;
 if(page!=='main')return <Settings key={page} documentReason={initialDocumentsReason} initialPage={page==='settings'?'main':page} role={role} name={name} settings={settings} save={save} onBack={()=>{if(initialDocumentsReason&&page==='documents')onBack();else if(page==='costumes'&&role==='DRIVER')exitProgramme();else setPage('main');}} onEarnings={onEarnings} onPlanRide={onPlanRide}/>;
 return <section className="da-page da-account" aria-label={role==='DRIVER'?'Driver Account':'Rider Account'}>
  <AccountHeader title="Account" action={<button type="button" className="da-settings-button" aria-label="Open Settings" onClick={()=>setPage('settings')}><Icon name="gear"/></button>}/>
  <div className="da-body">
   <SeasonalGreeting/>
   {error&&<Notice error>{error}</Notice>}
   <div className="drive-account-hero" aria-busy={summary.loading&&!summary.data||photoLoad.loading&&!photoLoad.data}>
    <button type="button" className="da-photo-avatar" aria-label={photo?.hasApprovedPhoto?'Change profile photo':'Add profile photo'} onClick={()=>setPage('photo')}>{photoLoad.loading&&!photoLoad.data?<SkeletonBlock width={48} height={48} round/>:image?<img alt="Your approved profile photo" src={image}/>:<Avatar name={name}/>}<span className="da-photo-camera"><Icon name="camera"/></span></button>
    <button type="button" className="drive-account-profile-link" onClick={()=>setPage('profile')}><strong>{name}</strong><small>{role==='DRIVER'?'Driver account':'Personal account'}</small>{summary.loading&&!summary.data?<span className="drive-account-stat-loading" role="status" aria-label="Loading ride statistics"><SkeletonBlock width="82%" height={14}/><SkeletonBlock width="62%" height={11}/></span>:summary.data?<><em>{role==='RIDER'?(summary.data?.reliability?.score!=null?'★ '+summary.data.reliability.score.toFixed(2)+' reliability':'No ride score yet'):(summary.data?.feedback?.count?'★ '+summary.data.feedback.average?.toFixed(2)+' · '+summary.data.feedback.count+' ratings':'No ratings yet')} <Icon name="chevron"/></em><small>{summary.data?.completed??'—'} completed rides · View profile</small></>:<small>View profile</small>}</button>
    <button type="button" className="drive-account-icon" aria-label={role==='RIDER'?'How your ride score is calculated':'How your driver rating is calculated'} onClick={()=>setPage('rating')}><Icon name="info"/></button>
   </div>
   <div className="drive-account-shortcuts">
    <button type="button" onClick={wallet}><Icon name="wallet"/>Wallet</button>
    {role==='RIDER'
      ? <button type="button" onClick={()=>setPage('places')}><Icon name="pin"/>Saved places</button>
      : <button type="button" onClick={onEarnings}><Icon name="chart"/>Earnings</button>}
    <button type="button" onClick={()=>setPage('help')}><Icon name="help"/>Support</button>
   </div>
   <section className="drive-account-section">
    <h2>{role==='RIDER'?'Riding preferences':'Driving'}</h2>
    <div className="da-card">{role==='RIDER'?<>
      <AccountRow icon="message" title="Pickup notes" subtitle={settings?.pickupNoteMode==='NONE'?'No pickup note':settings?.pickupNoteMode==='DEFAULT'?'Default pickup note':'Ask when booking'} onClick={()=>setPage('pickup-notes')}/>
      <AccountRow icon="family" title="Family profile" subtitle="Shared payments, members and trip updates" onClick={()=>setPage('family')}/>
      <AccountRow icon="work" title="Work profile" subtitle="Business details and ride records" onClick={()=>setPage('work')}/>
    </>:<>
      <AccountRow icon="car" title="Vehicles & documents" subtitle="Manage your driving details" onClick={()=>setPage('vehicle')}/>
      <AccountRow icon="history" title="Trip history" subtitle="Completed rides and receipts" onClick={()=>setPage('history')}/>
      <AccountRow icon="sliders" title="Driving preferences" subtitle="Navigation and ride alerts" onClick={()=>setPage('preferences')}/>
    </>}</div>
   </section>
   <section className="drive-account-section">
    <h2>Safety & verification</h2>
   <button type="button" className={'da-verification-banner'+(photo?.hasApprovedPhoto?' approved':'')} onClick={()=>setPage('photo')}><span className="da-verification-icon"><Icon name="shield"/></span><span><strong>{photo?.hasPendingPhoto?'Selfie awaiting review':photo?.hasApprovedPhoto?'Profile photo verified':'Add a verified profile photo'}</strong><small>{photo?.hasPendingPhoto?'View submission status':photo?.hasApprovedPhoto?'View or update your approved photo':'Take a selfie for private photo review'}</small></span><Icon name="chevron"/></button>
    <div className="da-card">
      <AccountRow icon="shield" title="Safety" onClick={()=>setPage('safety')}/>

    </div>
   </section>
   <section className="drive-account-section">
    <h2>Plans & benefits</h2>
    <div className="da-card">
      <AccountRow icon="plus" title={role==='RIDER'?'Bazaara Plus':'Driver plans'} onClick={()=>setPage('plus')}/>
      {role==='DRIVER'&&<AccountRow icon="gift" title="Driver programmes" onClick={()=>setPage('driver-programmes')}/>}
      {role==='RIDER'&&<AccountRow icon="gift" title="Promotions" subtitle="Add a code and view your offers" onClick={()=>setPage('promotions')}/>}
      <AccountRow icon="check" title="Achievements" onClick={()=>setPage('achievements')}/>
      <AccountRow icon="chart" title="Earn with Bazaara" subtitle="Drive or deliver with Logistics" onClick={()=>setPage('earn')}/>
    </div>
   </section>
  </div>
 </section>;
}
