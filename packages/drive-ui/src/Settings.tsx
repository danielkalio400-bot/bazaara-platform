'use client';
import DriverDuty from './DriverDuty';
import CostumeCentre from './CostumeCentre';
import SeasonalGreeting from './SeasonalGreeting';
import Appearance from './Appearance';
import Language from './Language';
import Permissions from './Permissions';
import Privacy from './Privacy';
import Communication from './Communication';
import {AnnouncementSettings} from './Announcements';
import WebsiteLegal from './WebsiteLegal';
import SafetySettings from './SafetySettings';
import Profile from './Profile';
import DocumentVault from './DocumentVault';
import RatingExplanation from './RatingExplanation';
import {LANGUAGES} from './localization';
import RiderPlus from './RiderPlus';
import ProfilePhoto from './ProfilePhoto';
import FamilyProfile from './FamilyProfile';
import {PlusPage,PromotionsPage} from './AccountPrograms';
import PickupNotes from './PickupNotes';
import AccountPages from './AccountPages';
import Support from './Support';
import SavedPlaces from './SavedPlaces';
import type {SupportTopic} from './support-content';
import {openAccountProfile} from './account-data';
import {AccountHeader,AccountRow} from './account-ui';
import './account.css';
import {useEffect,useState} from 'react';import {api,errorText,openService,signOut,isNative,nativeCall} from './client';import type {Role,Settings as Preferences} from './model';import {Avatar,Button,Group,Header,Icon,Notice,Row,Toggle} from './ui';import Vehicle from './Vehicle';
export default function Settings({role,name,settings,save,onBack,onEarnings,initialPage='main',documentReason,onPlanRide=onBack}:{role:Role;name:string;settings:Preferences|null;save:(changes:Partial<Preferences>)=>Promise<void>;onBack:()=>void;onEarnings:()=>void;initialPage?:string;documentReason?:string;onPlanRide?:()=>void}){
 const[stack,setStack]=useState([initialPage]);const page=stack[stack.length-1]??initialPage;const setPage=(value:string)=>setStack(old=>[...old,value]);const back=()=>stack.length>1?setStack(old=>old.slice(0,-1)):onBack();const[native,setNative]=useState(false);useEffect(()=>setNative(isNative()),[]);const[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[contacts,setContacts]=useState<{id:string;name:string;phone:string}[]>([]),[contactName,setContactName]=useState(''),[phone,setPhone]=useState(''),[helpTopic,setHelpTopic]=useState<SupportTopic>('other'),[notes,setNotes]=useState(settings?.pickupNotes??'');
 const title:Record<string,string>={main:'Settings',lilly:'Lilly voice controls',achievements:'Achievements',rating:'Your ride score',notifications:'Communication preferences',profile:'Profile',permissions:'Permissions',privacy:'Privacy',appearance:'Appearance',language:'Language','pickup-notes':'Pickup notes',photo:'Profile photo',plus:role==='RIDER'?'Bazaara Plus':'Driver plans',promotions:'Promotions',preferences:role==='RIDER'?'Pickup notes':'Driving preferences',safety:'Safety',help:'Help & support',places:'Saved places',vehicle:'Vehicles & documents',family:'Family profile',work:'Work profile',history:'Trip history',calendar:'Calendar',legal:'Legal',earn:'Earn with Bazaara'};
 async function perform(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 const change=(key:keyof Preferences,value:any)=>void perform(()=>save({[key]:value}));
 const toggle=(key:keyof Preferences,label:string,subtitle?:string)=><Toggle key={key} title={label} subtitle={subtitle} checked={Boolean(settings?.[key])} disabled={busy||!settings} onChange={()=>change(key,!settings?.[key])}/>;
 useEffect(()=>{setError('');setNotice('');},[page]);
 if(page==='photo')return <ProfilePhoto onExit={back}/>;
 if(page==='documents'&&role==='DRIVER')return <DocumentVault reason={documentReason} onExit={back} onRenew={()=>setPage('vehicle')} onSupport={()=>{setHelpTopic('safety');setPage('help');}}/>;
 if(page==='family')return <FamilyProfile onExit={back}/>;
 if(page==='plus')return role==='RIDER'?<RiderPlus onExit={back}/>:<PlusPage role={role} onExit={back}/>;
 if(page==='promotions')return <PromotionsPage onExit={back}/>;
 if(page==='pickup-notes'||(page==='preferences'&&role==='RIDER'))return <PickupNotes settings={settings} save={save} onExit={back}/>;
 if(page==='help')return <Support role={role} initialTopic={helpTopic} onExit={back}/>;
 if(page==='costumes')return <CostumeCentre onExit={back}/>;
 if(page==='duty'&&role==='DRIVER')return <DriverDuty onExit={back}/>;
 if(page==='places')return <SavedPlaces onExit={back} onPlanRide={onPlanRide}/>;
 return <section className="da-page da-settings" data-settings-page={page}><AccountHeader title={title[page]||'Settings'} onBack={back}/><div className="da-body"><SeasonalGreeting/>{error&&<Notice error>{error}</Notice>}{notice&&<Notice>{notice}</Notice>}
 {page==='main'&&<div className="drive-settings-groups">
   <div className="drive-settings-quick" role="group" aria-label="Quick settings">
     <button type="button" onClick={()=>setPage('appearance')}><Icon name="sun"/><strong>Appearance</strong><small>{settings?.appearance==='DARK'?'Dark':settings?.appearance==='SYSTEM'?'System':'Light'}</small></button>
     <button type="button" onClick={()=>setPage('language')}><Icon name="globe"/><strong>Language</strong><small>{LANGUAGES.find(language=>language.code===settings?.language)?.nativeName??'English · Nigeria'}</small></button>
   </div>
   {role==='DRIVER'&&<section className="drive-account-section"><h2>Driver controls</h2><div className="da-card">
     <AccountRow icon="lock" title="My Documents" onClick={()=>setPage('documents')}/>
     <AccountRow icon="clock" title="Duty and breaks" onClick={()=>setPage('duty')}/>
   </div></section>}
   <section className="drive-account-section"><h2>App preferences</h2><div className="da-card">
     <AccountRow icon="message" title="Lilly voice controls" onClick={()=>setPage('lilly')}/>
     <AccountRow icon="bell" title="Communication" onClick={()=>setPage('notifications')}/>
     {role==='RIDER'&&<AccountRow icon="calendar" title="Calendar" onClick={()=>setPage('calendar')}/>}
     <AccountRow icon="pin" title="Permissions" onClick={()=>setPage('permissions')}/>
   </div></section>
   <section className="drive-account-section"><h2>Privacy &amp; security</h2><div className="da-card">
     <AccountRow icon="shield" title="Sign-in & security" value="BazID" onClick={()=>void perform(()=>openAccountProfile('/account/security'))}/>
     <AccountRow icon="lock" title="Privacy" onClick={()=>setPage('privacy')}/>
     <AccountRow icon="legal" title="Legal" onClick={()=>setPage('legal')}/>
   </div></section>
   <div className="da-card"><AccountRow icon="logout" title="Log out" danger onClick={()=>void perform(signOut)}/></div>
 </div>}
 {['work','history','calendar','legal','earn'].includes(page)&&<AccountPages key={page} page={page} role={role} settings={settings} save={save} onPlanRide={onPlanRide}/>}
 {page==='lilly'&&<AnnouncementSettings/>}
 {page==='achievements'&&<WebsiteLegal role={role} only="achievements"/>}
 {page==='notifications'&&<Communication role={role} settings={settings} save={save}/>}
 {page==='appearance'&&<Appearance settings={settings} save={save}/>}
 {page==='language'&&<Language settings={settings} save={save}/>}
 {page==='privacy'&&<Privacy role={role}/>}
 {page==='permissions'&&<Permissions/>}
 {page==='profile'&&<><Profile role={role} onPhoto={()=>setPage('photo')} onRating={()=>setPage('rating')}/>{role==='DRIVER'&&<div className="da-card"><AccountRow icon="lock" title="My Documents" subtitle="Open your private driving documents" onClick={()=>setPage('documents')}/></div>}</>}
 {page==='rating'&&<RatingExplanation role={role}/>}
 {page==='preferences'&&<><Group title="Accessibility">{toggle('largeText','Larger text','Increase text size throughout Drive')}{toggle('reducedMotion','Reduce motion','Reduce interface transitions')}</Group>{role==='DRIVER'?<Group title="Navigation">{toggle('navigationVoice','Navigation voice','Spoken trip navigation instructions')}<Row icon="navigation" title="Navigation app" value={settings?.navigationApp==='GOOGLE_MAPS'?'Google Maps':'System'} onClick={()=>change('navigationApp',settings?.navigationApp==='SYSTEM'?'GOOGLE_MAPS':'SYSTEM')}/></Group>:<form className="d-form d-group" onSubmit={e=>{e.preventDefault();void perform(async()=>{await save({pickupNotes:notes});setNotice('Pickup preferences saved.');});}}><label>Default pickup notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={500}/></label><Button type="submit" disabled={busy}>Save pickup notes</Button></form>}</>}
 {page==='safety'&&<SafetySettings role={role} settings={settings} save={save} onSupport={()=>{setHelpTopic('safety');setPage('help');}}/>}
 {page==='vehicle'&&<Vehicle/>}</div></section>;
}
