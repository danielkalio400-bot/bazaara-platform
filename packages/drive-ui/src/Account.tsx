'use client';
import CelebrationPool from './CelebrationPool';
import DriversDay from './DriversDay';
import PreviousDriversDay from './PreviousDriversDay';
import CampaignInbox from './CampaignInbox';
import {useEffect,useState} from 'react';
import {api,errorText,openService} from './client';
import type {Role,Settings as Preferences} from './model';
import {Avatar,Icon,Notice} from './ui';
import Settings from './Settings';
import SeasonalGreeting from './SeasonalGreeting';
import {AccountHeader,AccountRow} from './account-ui';
import {openAccountProfile} from './account-data';
import {useProgramLoad} from './AccountPrograms';
import type {ProfileSummary} from './Profile';
import type {PhotoStatus} from './ProfilePhoto';
import './account.css';
import './programs.css';
type Props={initialPool?:boolean;accountId:string;initialDocumentsReason?:string;role:Role;name:string;settings:Preferences|null;save:(changes:Partial<Preferences>)=>Promise<void>;onBack:()=>void;onEarnings:()=>void;onNestedChange:(nested:boolean)=>void;onPlanRide:()=>void};
export default function Account({accountId,initialDocumentsReason,initialPool,role,name,settings,save,onBack,onEarnings,onNestedChange,onPlanRide}:Props){
 const [page,setPage]=useState(initialDocumentsReason?'documents':initialPool?'pool':'main'),[error,setError]=useState(''),[image,setImage]=useState('');
 const summary=useProgramLoad<ProfileSummary>('/v1/drive/profile/summary?role='+role);
 const photoLoad=useProgramLoad<{photo:PhotoStatus}>('/v1/drive/profile/photo'),photo=photoLoad.data?.photo;
 useEffect(()=>{onNestedChange(page!=='main');return()=>onNestedChange(false);},[page,onNestedChange]);
 useEffect(()=>{if(page==='main')photoLoad.reload();},[page]);
 useEffect(()=>{let stop=false;if(!photo?.hasApprovedPhoto){setImage('');return;}void api<{contentType:string;data:string}>('/v1/drive/profile/photo/image').then(value=>{if(!stop&&/^image\/(jpeg|png|webp)$/.test(value.contentType))setImage('data:'+value.contentType+';base64,'+value.data);}).catch(()=>{});return()=>{stop=true;};},[photo?.version,photo?.hasApprovedPhoto]);
 useEffect(()=>{if(page!=='main'||!photo?.hasPendingPhoto)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')photoLoad.reload();},15000);return()=>clearInterval(timer);},[page,photo?.hasPendingPhoto]);
 async function profile(){try{setError('');await openAccountProfile();}catch(cause){setError(errorText(cause));}}
 function wallet(){void openService('WALLET').catch(cause=>setError(errorText(cause)));}
 if(page==='pool')return <CelebrationPool role={role} onExit={()=>setPage('main')}/>;
 if(page==='previous-drivers-day'&&role==='DRIVER')return <PreviousDriversDay onExit={()=>setPage('main')}/>;
 if(page==='drivers-day')return <DriversDay role={role} onExit={()=>setPage('main')}/>;
 if(page==='campaigns')return <CampaignInbox role={role} accountId={accountId} onExit={()=>setPage('main')}/>;
 if(page!=='main')return <Settings key={page} documentReason={initialDocumentsReason} initialPage={page==='settings'?'main':page} role={role} name={name} settings={settings} save={save} onBack={()=>{if(initialDocumentsReason&&page==='documents')onBack();else setPage('main');}} onEarnings={onEarnings} onPlanRide={onPlanRide}/>;
 return <section className="da-page da-account" aria-label={role==='DRIVER'?'Driver Account':'Rider Account'}>
  <AccountHeader title="Account" action={<button type="button" className="da-settings-button" aria-label="Open Settings" onClick={()=>setPage('settings')}><Icon name="gear"/></button>}/>
  <div className="da-body"><SeasonalGreeting/>{role==='DRIVER'&&<div className="da-card"><AccountRow icon="gift" title="Earlier Drivers’ Day nominations" subtitle="Existing programmes and invitation responses" onClick={()=>setPage('previous-drivers-day')}/></div>}<div className="da-card"><AccountRow icon="gift" title="Celebration Pool" subtitle="Nigeria · free seasonal 8-ball competition" onClick={()=>setPage('pool')}/></div><div className="da-card"><AccountRow icon="gift" title="Bazaara Drivers’ Day" subtitle="September 30 · programme and invitations" onClick={()=>setPage('drivers-day')}/></div><div className="da-card"><AccountRow icon="bell" title="Celebration updates" subtitle="Approved offers, greetings and published terms" onClick={()=>setPage('campaigns')}/></div>{error&&<Notice error>{error}</Notice>}
   <div className="da-account-profile"><button type="button" className="da-photo-avatar" aria-label={photo?.hasApprovedPhoto?'Change profile photo':'Add profile photo'} onClick={()=>setPage('photo')}>{image?<img alt="Your approved profile photo" src={image}/>:<Avatar name={name}/>}<span><Icon name="camera"/></span></button><button type="button" className="da-profile-link" onClick={()=>setPage('profile')}><strong>{name}</strong><small>{role==='DRIVER'?'Driver account':'Personal account'}</small><em>{role==='RIDER'?(summary.data?.reliability?.score!=null?'★ '+summary.data.reliability.score.toFixed(2)+' reliability':'No ride score yet'):(summary.data?.feedback?.count?'★ '+summary.data.feedback.average?.toFixed(2)+' · '+summary.data.feedback.count+' ratings':'No ratings yet')} <Icon name="chevron"/></em><small>{summary.data?.completed??'—'} completed rides · View profile</small></button><button type="button" className="da-rating-info" aria-label={role==='RIDER'?'How your ride score is calculated':'How your driver rating is calculated'} onClick={()=>setPage('rating')}><Icon name="info"/></button></div>
   <button type="button" className={'da-verification-banner'+(photo?.hasApprovedPhoto?' approved':'')} onClick={()=>setPage('photo')}><span className="da-verification-icon"><Icon name="shield"/></span><span><strong>{photo?.hasPendingPhoto?'Selfie awaiting review':photo?.hasApprovedPhoto?'Profile photo verified':'Add a verified profile photo'}</strong><small>{photo?.hasPendingPhoto?'View submission status':photo?.hasApprovedPhoto?'View or update your approved photo':'Take a selfie for private photo review'}</small></span><Icon name="chevron"/></button>
   {role==='DRIVER'&&<div className="da-card"><AccountRow icon="gift" title="Seasonal costume centre" subtitle="Optional kits, appointments and collection passes" onClick={()=>setPage('costumes')}/><AccountRow icon="chart" title="Your earnings" subtitle="View earnings and payouts" onClick={onEarnings}/></div>}
   <div className="da-card"><AccountRow icon="wallet" title="Bazaara Wallet" subtitle="Your shared balance and payments" onClick={wallet}/></div>
   {role==='RIDER'?<>
    <div className="da-card"><AccountRow icon="pin" title="Saved places" subtitle="Home, work and favourites" onClick={()=>setPage('places')}/><AccountRow icon="message" title="Pickup notes" subtitle={settings?.pickupNoteMode==='NONE'?'No pickup note':settings?.pickupNoteMode==='DEFAULT'?'Default pickup note':'Ask when booking'} onClick={()=>setPage('pickup-notes')}/></div>
    <div className="da-card"><AccountRow icon="family" title="Family profile" subtitle="Shared payments, members and trip updates" onClick={()=>setPage('family')}/><AccountRow icon="work" title="Work profile" subtitle="Business details and ride records" onClick={()=>setPage('work')}/></div>
    <div className="da-card"><AccountRow icon="help" title="Help & support" onClick={()=>setPage('help')}/><AccountRow icon="shield" title="Safety" onClick={()=>setPage('safety')}/></div>
   </>:<>
    <div className="da-card"><AccountRow icon="car" title="Vehicles & documents" subtitle="Manage your driving details" onClick={()=>setPage('vehicle')}/><AccountRow icon="history" title="Trip history" subtitle="Completed rides and receipts" onClick={()=>setPage('history')}/></div>
    <div className="da-card"><AccountRow icon="sliders" title="Driving preferences" subtitle="Navigation and ride alerts" onClick={()=>setPage('preferences')}/><AccountRow icon="help" title="Help & support" onClick={()=>setPage('help')}/><AccountRow icon="shield" title="Safety" onClick={()=>setPage('safety')}/></div>
   </>}
   <div className="da-card"><AccountRow icon="plus" title={role==='RIDER'?'Bazaara Plus':'Driver plans'} subtitle={role==='RIDER'?'Rider membership, cashback and perks':'Basic or ₦50,000/month with 0% commission'} onClick={()=>setPage('plus')}/>{role==='RIDER'&&<AccountRow icon="gift" title="Promotions" subtitle="Add a code and view your offers" onClick={()=>setPage('promotions')}/>}</div>
   <div className="da-card"><AccountRow icon="chart" title="Earn with Bazaara" subtitle="Drive or deliver with Logistics" onClick={()=>setPage('earn')}/></div>
  </div>
 </section>;
}
