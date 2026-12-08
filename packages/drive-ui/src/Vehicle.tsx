'use client';
import {DriveSkeleton} from './DriveSkeleton';
import {useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import {DRIVER_CATEGORIES,DRIVE_COUNTRIES,EVIDENCE_LABELS,VEHICLE_PHOTO_KINDS,requiredEvidence,minimumVehicleModelYear,vehicleModelYearIssue,formatPlate,plateLimit,plateIssue,selectionIssue,evidenceIssues,needsDocumentSelfieCheck,type VehicleMake,type VehicleModel,type VehicleCatalogEntry,type VehicleSelection,type DriverVerificationCase,type VerificationKind} from '@bazaara/contracts';
import {api,command,errorText,isNative,nativeCall} from './client';import VehicleArt from './VehicleArt';import VerificationCamera from './VerificationCamera';import './driver-verification.css';
import driveBrand from '../../../apps/drive-site-web/public/bazaara-mark.png';
import DriverOperatingArea, {type OperatingArea} from './DriverOperatingArea';
import ProfilePhoto, {type PhotoStatus} from './ProfilePhoto';
import {useProgramLoad} from './AccountPrograms';
import type {ProfileSummary} from './Profile';
import licenceGuide from './onboarding-guides/driver-licence.jpg';
import vehicleLicenceGuide from './onboarding-guides/vehicle-licence.jpg';
import roadworthinessGuide from './onboarding-guides/roadworthiness.jpg';
import ownershipGuide from './onboarding-guides/ownership.jpg';
import insuranceGuide from './onboarding-guides/insurance.jpg';

const documentGuides = {
  DRIVER_LICENCE: licenceGuide.src,
  VEHICLE_REGISTRATION: vehicleLicenceGuide.src,
  VEHICLE_INSPECTION: roadworthinessGuide.src,
  OWNERSHIP_PROOF: ownershipGuide.src,
  VEHICLE_INSURANCE: insuranceGuide.src,
} as const;
const steps = ["Profile Setup", "Driver’s Licence", "Roadworthiness Certificate", "Vehicle Insurance", "Vehicle Licence", "Proof of Ownership", "Driver Profile Photograph", "Vehicle Photographs", "Live Face Verification", "Review & Submit"] as const;
const evidenceByStage: Record<number, readonly VerificationKind[]> = {
  2: ['DRIVER_LICENCE', 'DRIVER_LICENCE_BACK'],
  3: ['VEHICLE_INSPECTION'],
  4: ['VEHICLE_INSURANCE'],
  5: ['VEHICLE_REGISTRATION'],
  6: ['OWNERSHIP_PROOF', 'OWNERSHIP_REVERSE', 'VEHICLE_USE_AUTHORIZATION', 'ADDITIONAL_DOCUMENT'],
  8: VEHICLE_PHOTO_KINDS,
};
function stageEvidence(step: number, identityType: DriverVerificationCase["identityType"]): readonly VerificationKind[] {
  if (step === 9) return identityType === 'PASSPORT' ? ['GOVERNMENT_ID_FRONT'] : ['GOVERNMENT_ID_FRONT', 'GOVERNMENT_ID_BACK'];
  return evidenceByStage[step] ?? [];
}
function resumeStep(application: DriverVerificationCase) {
  if (!canEdit(application)) return 10;
  if (!application.operatingArea && !application.vehicle) return 1;
  const missing = requiredEvidence(application.identityType).filter(kind => !application.evidence.some(item => item.kind === kind));
  for (const step of [2, 3, 4, 5, 6]) {
    if (step === 5 && !application.vehicle || stageEvidence(step, application.identityType).some(kind => missing.includes(kind))) return step;
  }
  return 7;
}
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../platform-sync/src/react";
import {driveSyncOptions} from './client';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect} from "../../platform-sync/src/react";


const canEdit=(c:DriverVerificationCase|null)=>!c||['DRAFT','NEEDS_CHANGES','CATALOG_REVIEW','REJECTED'].includes(c.status);
const initial:VehicleSelection={makeId:'',modelId:'',year:0,market:'US',catalogId:null,paintId:null,registrationCountry:'NG',plateType:'STANDARD',plateJurisdiction:'',plateNumber:'',rideClass:'GO',capacity:4};
const countryName=(s:string)=>s==='US-HI'?'United States · Hawaii':DRIVE_COUNTRIES.find(c=>c.code===s)?.name||s;
const searchKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
async function fileData(f:File){return new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]||'');r.onerror=()=>reject(Error('The file could not be read.'));r.readAsDataURL(f);});}
export default function Vehicle({onAccount,onSubmitted,initialStage}:{onAccount?:()=>void;onSubmitted?:()=>void;initialStage?:number}={}){
const __bzEffectGuard2=useSyncGuard();

const __bzEffectGuard1=useSyncGuard();

const __bzEffectGuard0=useSyncGuard();

const __bzSyncGuard1=useSyncGuard();
useSyncReload(()=>refreshCatalog(),["drive.verification","drive.catalog","drive.rides","drive.account","wallet","notifications"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();__bzSyncGuard1();__bzSyncGuard0();setApplication(null);setLoaded(false);setEditing(false);setMakes([]);setCatalogLoading(false);setCatalogError('Your access changed. Sign in again or contact an authorized administrator.');setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setProviderConfigured(false);}});

const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>load(),["drive.verification","drive.catalog","drive.rides","drive.account","wallet","notifications"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();__bzSyncGuard1();__bzSyncGuard0();setApplication(null);setLoaded(false);setEditing(false);setMakes([]);setCatalogLoading(false);setCatalogError('Your access changed. Sign in again or contact an authorized administrator.');setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setProviderConfigured(false);}});

 const [application,setApplication]=useState<DriverVerificationCase|null>(null),[loaded,setLoaded]=useState(false),[step,setStep]=useState(1),[editing,setEditing]=useState(false),[selection,setSelection]=useState<VehicleSelection>(initial),[identityType,setIdentityType]=useState<DriverVerificationCase['identityType']>('PASSPORT'),[identityCountry,setIdentityCountry]=useState('NG');
 const [makes,setMakes]=useState<VehicleMake[]>([]),[models,setModels]=useState<VehicleModel[]>([]),[entries,setEntries]=useState<VehicleCatalogEntry[]>([]),[makeText,setMakeText]=useState(''),[makeOpen,setMakeOpen]=useState(false),[activeMake,setActiveMake]=useState(0),[catalogReview,setCatalogReview]=useState(false),[catalogLoading,setCatalogLoading]=useState(false),[catalogError,setCatalogError]=useState('');
 const [area,setArea]=useState<OperatingArea>({label:'',coordinates:null}),[photoOpen,setPhotoOpen]=useState(false),[declaration,setDeclaration]=useState(false);
 const account = useProgramLoad<ProfileSummary>('/v1/drive/profile/summary?role=DRIVER',step===1||step===10);
 const photo = useProgramLoad<{photo:PhotoStatus}>('/v1/drive/profile/photo',step>=7);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[providerConfigured,setProviderConfigured]=useState(false);
 const restorePortraitStage=useRef(false),alive=useRef(true),dirty=useRef(false),pending=useRef(false),initialized=useRef(false),modelEpoch=useRef(0),optionEpoch=useRef(0),heading=useRef<HTMLHeadingElement>(null),makeBox=useRef<HTMLDivElement>(null),makeList=useId(),current=useRef<DriverVerificationCase|null>(null);current.current=application;
 const apply=useCallback((c:DriverVerificationCase|null)=>{if(alive.current){setApplication(c);if(c)setProviderConfigured(c.providerConfigured);}},[]);
 const load=useCallback(async()=>{
const __bzSyncCurrent0=__bzSyncGuard0();
const r=await api<{case:DriverVerificationCase|null;providerConfigured:boolean}>('/v1/drive/driver/verification');if(!alive.current||!__bzSyncCurrent0())return;apply(r.case);((value:Parameters<typeof setProviderConfigured>[0])=>__bzSyncCurrent0()?setProviderConfigured(value):undefined)(r.providerConfigured);if(!initialized.current){initialized.current=true;if(r.case?.operatingArea)setArea(r.case.operatingArea);if(r.case){const resumed=initialStage??resumeStep(r.case);restorePortraitStage.current=initialStage===undefined&&resumed===7;((value:Parameters<typeof setStep>[0])=>__bzSyncCurrent0()?setStep(value):undefined)(resumed);}if(r.case?.vehicle&&!dirty.current){((value:Parameters<typeof setSelection>[0])=>__bzSyncCurrent0()?setSelection(value):undefined)(r.case.vehicle);((value:Parameters<typeof setIdentityType>[0])=>__bzSyncCurrent0(true)?setIdentityType(value):undefined)(r.case.identityType);((value:Parameters<typeof setIdentityCountry>[0])=>__bzSyncCurrent0(true)?setIdentityCountry(value):undefined)(r.case.identityCountry);((value:Parameters<typeof setCatalogReview>[0])=>__bzSyncCurrent0(true)?setCatalogReview(value):undefined)(!r.case.vehicle.catalogId);}}((value:Parameters<typeof setLoaded>[0])=>__bzSyncCurrent0()?setLoaded(value):undefined)(true);},[apply,initialStage]);
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
alive.current=true;void load().catch(e=>{if(alive.current){if(__bzEffectCurrent0())setError(errorText(e));}});void api<{makes:VehicleMake[]}>('/v1/drive/vehicle-catalog/makes').then(r=>{if(alive.current)((value:Parameters<typeof setMakes>[0])=>__bzEffectCurrent0()?setMakes(value):undefined)(r.makes);}).catch(e=>{if(alive.current)((value:Parameters<typeof setCatalogError>[0])=>__bzEffectCurrent0()?setCatalogError(value):undefined)(errorText(e));});const refresh=()=>{if(document.visibilityState==='visible'&&!pending.current&&!dirty.current)void load().catch(e=>{if(alive.current)((value:Parameters<typeof setError>[0])=>__bzEffectCurrent0()?setError(value):undefined)(errorText(e));});};window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{alive.current=false;window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[load],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();__bzSyncGuard1();__bzSyncGuard0();setApplication(null);setLoaded(false);setEditing(false);setMakes([]);setCatalogLoading(false);setCatalogError('Your access changed. Sign in again or contact an authorized administrator.');setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setProviderConfigured(false);}});
 useEffect(() => {
   if (application?.providerStatus !== 'PENDING') return;
   const timer = window.setInterval(() => {
     if (document.visibilityState === 'visible' && !pending.current && !dirty.current) {
       void load().catch(() => undefined);
     }
   }, 30_000);
   return () => window.clearInterval(timer);
 }, [application?.providerStatus, load]);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!makeBox.current?.contains(e.target as Node))setMakeOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
 useEffect(()=>{const m=makes.find(m=>m.id===selection.makeId);if(m)setMakeText(m.name);},[makes,selection.makeId]);
 useSyncEffect(()=>{
const __bzEffectCurrent1=__bzEffectGuard1();
const epoch=++modelEpoch.current;if(!selection.makeId){((value:Parameters<typeof setModels>[0])=>__bzEffectCurrent1(true)?setModels(value):undefined)([]);return;}((value:Parameters<typeof setCatalogLoading>[0])=>__bzEffectCurrent1()?setCatalogLoading(value):undefined)(true);((value:Parameters<typeof setCatalogError>[0])=>__bzEffectCurrent1()?setCatalogError(value):undefined)('');void api<{models:VehicleModel[]}>('/v1/drive/vehicle-catalog/models?makeId='+encodeURIComponent(selection.makeId)).then(r=>{if(alive.current&&modelEpoch.current===epoch)((value:Parameters<typeof setModels>[0])=>__bzEffectCurrent1(true)?setModels(value):undefined)(r.models);}).catch(e=>{if(alive.current&&modelEpoch.current===epoch)((value:Parameters<typeof setCatalogError>[0])=>__bzEffectCurrent1()?setCatalogError(value):undefined)(errorText(e));}).finally(()=>{if(alive.current&&modelEpoch.current===epoch)((value:Parameters<typeof setCatalogLoading>[0])=>__bzEffectCurrent1()?setCatalogLoading(value):undefined)(false);});},[selection.makeId],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();__bzSyncGuard1();__bzSyncGuard0();setApplication(null);setLoaded(false);setEditing(false);setMakes([]);setCatalogLoading(false);setCatalogError('Your access changed. Sign in again or contact an authorized administrator.');setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setProviderConfigured(false);}});
 useSyncEffect(()=>{
const __bzEffectCurrent2=__bzEffectGuard2();
const epoch=++optionEpoch.current;if(!selection.makeId||!selection.modelId){((value:Parameters<typeof setEntries>[0])=>__bzEffectCurrent2(true)?setEntries(value):undefined)([]);return;}((value:Parameters<typeof setCatalogLoading>[0])=>__bzEffectCurrent2()?setCatalogLoading(value):undefined)(true);((value:Parameters<typeof setCatalogError>[0])=>__bzEffectCurrent2()?setCatalogError(value):undefined)('');void api<{entries:VehicleCatalogEntry[]}>('/v1/drive/vehicle-catalog/options?makeId='+encodeURIComponent(selection.makeId)+'&modelId='+encodeURIComponent(selection.modelId)).then(r=>{if(alive.current&&optionEpoch.current===epoch)((value:Parameters<typeof setEntries>[0])=>__bzEffectCurrent2(true)?setEntries(value):undefined)(r.entries);}).catch(e=>{if(alive.current&&optionEpoch.current===epoch)((value:Parameters<typeof setCatalogError>[0])=>__bzEffectCurrent2()?setCatalogError(value):undefined)(errorText(e));}).finally(()=>{if(alive.current&&optionEpoch.current===epoch)((value:Parameters<typeof setCatalogLoading>[0])=>__bzEffectCurrent2()?setCatalogLoading(value):undefined)(false);});},[selection.makeId,selection.modelId],["account","drive.account","drive.rides","drive.verification","notifications","wallet"],{...(driveSyncOptions()),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();__bzSyncGuard1();__bzSyncGuard0();setApplication(null);setLoaded(false);setEditing(false);setMakes([]);setCatalogLoading(false);setCatalogError('Your access changed. Sign in again or contact an authorized administrator.');setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice('');setProviderConfigured(false);}});
 const filtered=useMemo(()=>makes.filter(m=>searchKey(m.name).includes(searchKey(makeText))).slice(0,40),[makes,makeText]),entry=entries.find(e=>e.id===selection.catalogId)??null,paint=entry?.paints.find(p=>p.id===selection.paintId),make=makes.find(m=>m.id===selection.makeId),model=models.find(m=>m.id===selection.modelId),options=entries.filter(e=>e.year===selection.year&&e.market===selection.market),markets=Array.from(new Set([...DRIVE_COUNTRIES.map(c=>c.code),...entries.map(e=>e.market)]));
 function change(p:Partial<VehicleSelection>){dirty.current=true;setSelection(v=>({...v,...p}));setError('');}
 function chooseMake(m:VehicleMake){change({makeId:m.id,modelId:'',catalogId:null,paintId:null});setModels([]);setEntries([]);setMakeText(m.name);setMakeOpen(false);}
 async function run(fn:()=>Promise<void>){if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');try{await fn();}catch(e){if(alive.current)setError(errorText(e));await load().catch(()=>undefined);}finally{pending.current=false;if(alive.current)setBusy(false);}}
 async function refreshCatalog(){
const __bzSyncCurrent1=__bzSyncGuard1();
const r=await api<{makes:VehicleMake[]}>('/v1/drive/vehicle-catalog/makes');((value:Parameters<typeof setMakes>[0])=>__bzSyncCurrent1()?setMakes(value):undefined)(r.makes);if(selection.makeId){const m=await api<{models:VehicleModel[]}>('/v1/drive/vehicle-catalog/models?makeId='+encodeURIComponent(selection.makeId));((value:Parameters<typeof setModels>[0])=>__bzSyncCurrent1(true)?setModels(value):undefined)(m.models);}if(selection.modelId){const o=await api<{entries:VehicleCatalogEntry[]}>('/v1/drive/vehicle-catalog/options?makeId='+encodeURIComponent(selection.makeId)+'&modelId='+encodeURIComponent(selection.modelId));((value:Parameters<typeof setEntries>[0])=>__bzSyncCurrent1(true)?setEntries(value):undefined)(o.entries);}((value:Parameters<typeof setCatalogError>[0])=>__bzSyncCurrent1()?setCatalogError(value):undefined)('');}
 async function save(){if(!make||!model)throw Error('Choose a suggested make and one of its listed models.');if(!selection.year)throw Error('Choose the actual vehicle model year from its documents.');const issue=entry?selectionIssue(selection,entry):plateIssue(selection)||vehicleModelYearIssue(selection.rideClass,selection.year);if(issue)throw Error(issue);if(!entry&&!catalogReview)throw Error('Choose a sourced trim or request factory-options review.');const r=await command<{case:DriverVerificationCase}>('/v1/drive/driver/verification/draft',{version:application?.version??0,vehicle:selection,identityType,identityCountry});apply(r.case);dirty.current=false;setEditing(false);goTo(5);}
 async function upload(kind:VerificationKind,file?:File,data?:string,at?:string){const c=current.current;if(!c)throw Error('Save vehicle details first.');if(file&&(file.size>4*1024*1024||!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)))throw Error('Choose a JPEG, PNG, WebP or PDF up to 4 MB.');const r=await command<{case:DriverVerificationCase}>('/v1/drive/driver/verification/evidence',{version:c.version,kind,uploadId:crypto.randomUUID(),contentType:file?.type||'image/jpeg',data:data??await fileData(file!),expiresAt:null,capturedAt:at??null,challengeId:c.challengeId});apply(r.case);setNotice(EVIDENCE_LABELS[kind]+' saved privately.');}
 async function liveCheck(){if(!application)return;const r=await command<{url:string;case:DriverVerificationCase}>('/v1/drive/driver/verification/presence',{version:application.version});apply(r.case);if(isNative())await nativeCall('driverPresence');else{const u=new URL(r.url);if(u.protocol!=='https:'||u.username||u.password||!['magic.veriff.me','magic.veriff.com'].includes(u.hostname))throw Error('Invalid verification link.');window.location.assign(u.href);}}
 const minimumYear = minimumVehicleModelYear(selection.rideClass);
 const yearIssue = selection.year ? vehicleModelYearIssue(selection.rideClass, selection.year) : null;
 const documentSelfieRequired = application?.requiredProviderSolution === 'DOCUMENT_SELFIE';
 const needsNewCheck = application ? needsDocumentSelfieCheck(application) : false;
 const status=application?.status||'DRAFT',locked=!(canEdit(application)||editing),humanBound=Boolean(application&&(application.providerName||application.providerStatus==='STARTING')),missing=application?evidenceIssues(application.evidence,application.identityType,Date.now(),false):[];
 const stageKinds = stageEvidence(step, identityType);
 const stageIncomplete = Boolean(application && stageKinds.some(kind => requiredEvidence(application.identityType).includes(kind) && !application.evidence.some(item => item.kind === kind)));
 const resume = application ? resumeStep(application) : 1;
 const activeResume = resume === 7 && (photo.data?.photo.hasApprovedPhoto || photo.data?.photo.hasPendingPhoto) ? (VEHICLE_PHOTO_KINDS.some(kind => !application?.evidence.some(item => item.kind === kind)) ? 8 : missing.length || providerConfigured && application?.providerStatus !== 'PASSED' ? 9 : 10) : resume;
 useEffect(()=>{
   if (!restorePortraitStage.current || step!==7 || !photo.data) return;
   restorePortraitStage.current=false;
   setStep(activeResume);
 },[activeResume,photo.data,step]);
 const accountName = [account.data?.user.firstName, account.data?.user.lastName].filter(Boolean).join(" ") || account.data?.user.displayName;
 function goTo(next: number) {
   restorePortraitStage.current=false;
   setPhotoOpen(false);
   setStep(next);
   requestAnimationFrame(() => heading.current?.focus());
 }
 async function saveProfile() {
   const label = area.label.trim();
   if (label.length < 3) throw Error('Enter a readable operating area.');
   const result = await command<{case: DriverVerificationCase}>('/v1/drive/driver/verification/profile',{version:current.current?.version??0,operatingArea:{...area,label}});
   apply(result.case);
   goTo(2);
 }
 return <div className="dv-onboarding"><header className="dv-heading"><div><span className="dv-brand"><img src={driveBrand.src} alt="" width="28" height="28"/>Bazaara Drive</span><h1 tabIndex={-1} ref={heading}>{steps[step-1]}</h1><p>{!loaded?'Your saved application will appear here.':locked?'Review status · '+status.toLowerCase().replaceAll('_',' '):'Stage '+step+' of '+steps.length+' · '+(step<steps.length?'Next: '+steps[step]:'Review your details before submitting')}</p></div><div className="dv-heading-actions"><span>{step} / {steps.length}</span>{onAccount&&<button type="button" className="dv-link" onClick={onAccount}>Account &amp; help</button>}</div></header><progress className="dd-application-progress" max={steps.length} value={step} aria-label="Current application stage"/><ol className="dv-stepper" aria-label="Registration progress">{steps.map((label,index)=><li key={label}><button type="button" aria-current={step===index+1?'step':undefined} disabled={busy || index+1>Math.max(step,activeResume) || (dirty.current && index+1!==5)} onClick={()=>goTo(index+1)} aria-label={`Stage ${index+1}: ${label}`} title={label}><span aria-hidden="true">{index+1}</span><small>{label}</small></button></li>)}</ol><div aria-live="polite">{error&&<div className="dv-error" role="alert">{error}<button type="button" onClick={()=>void run(load)}>Retry connection</button></div>}{notice&&<p className="dv-notice">{notice}</p>}</div>
 {!loaded?(!error&&<DriveSkeleton label="Loading your application" rows={4}/>):step===1?<section className="dv-card dv-single-stage">
 <h2>Your BazID profile</h2>
 <p>{accountName || (account.loading ? "Loading account details…" : "Confirm your name in BazID.")}</p>
 {account.error && <p role="status">{account.error}</p>}
 {onAccount&&<button type="button" className="dv-link" onClick={onAccount}>Manage your name and verified contact details</button>}
 <p role="status">NIN verification · {(application?.ninStatus ?? "NOT_CONFIGURED").replaceAll("_", " ").toLowerCase()}</p>
 {!canEdit(application) ? <p>Operating area · {application?.operatingArea?.label || "Unavailable"}</p> : <form onSubmit={event=>{event.preventDefault();void run(saveProfile);}}>
 <DriverOperatingArea area={area} change={setArea} disabled={busy}/>
 <button type="submit" className="dv-primary" disabled={busy}>{busy?"Saving…":"Confirm location and continue"}</button>
 </form>}
 </section>:step===5&&(!application?.vehicle||editing)?<form className="dv-grid" onSubmit={e=>{e.preventDefault();void run(save);}}><section className="dv-card"><h2>Meet your vehicle</h2><p>Factory colours vary by year, original sales market and trim. Use your vehicle documents, not its registration date, for the model year.</p>{application&&<p className="dv-notice">Changing vehicle or ID details resets linked uploads and face checks. Completing previously missing catalog choices keeps the saved evidence.</p>}
 <div className="dv-field-pair"><div className="dv-make" ref={makeBox}><label htmlFor="dv-make">Make</label><input id="dv-make" role="combobox" aria-expanded={makeOpen} aria-controls={makeList} aria-autocomplete="list" aria-activedescendant={makeOpen&&filtered[activeMake]?makeList+'-'+activeMake:undefined} maxLength={100} autoComplete="off" placeholder="Start typing · Toyota, BYD, Tesla…" disabled={busy||locked} value={makeText} onFocus={()=>setMakeOpen(true)} onChange={e=>{setMakeText(e.target.value);change({makeId:'',modelId:'',catalogId:null,paintId:null});setModels([]);setEntries([]);setMakeOpen(true);setActiveMake(0);}} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setMakeOpen(true);setActiveMake(i=>makeOpen?Math.min(i+1,filtered.length-1):0);}if(e.key==='ArrowUp'){e.preventDefault();setActiveMake(i=>Math.max(0,i-1));}if(e.key==='Escape')setMakeOpen(false);if(e.key==='Enter'&&makeOpen&&filtered[activeMake]){e.preventDefault();chooseMake(filtered[activeMake]!);}}}/>{makeOpen&&<ul role="listbox" id={makeList} aria-label="Vehicle makes">{filtered.map((m,i)=><li key={m.id} role="option" id={makeList+'-'+i} aria-selected={i===activeMake}><button type="button" tabIndex={-1} onPointerDown={e=>e.preventDefault()} onClick={()=>chooseMake(m)}><strong>{m.name}</strong><small>{m.source}</small></button></li>)}{!filtered.length&&<li role="option" aria-selected="false">No listed make matches. Operations can add it from manufacturer documentation.</li>}</ul>}</div>
 <label>Model<select required value={selection.modelId} disabled={busy||locked||!selection.makeId} onChange={e=>{change({modelId:e.target.value,catalogId:null,paintId:null});setEntries([]);}}><option value="">{catalogLoading?'Loading models…':'Choose model'}</option>{models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label></div>
 {catalogError&&<p className="dv-error" role="alert">{catalogError}<button type="button" onClick={()=>void run(refreshCatalog)}>Retry catalog</button></p>}
 <div className="dv-field-pair"><label>Actual model year<select required value={selection.year||''} disabled={busy||locked} onChange={e=>change({year:Number(e.target.value),catalogId:null,paintId:null})}><option value="">Choose model year</option>{Array.from({length:new Date().getFullYear()+2-1900},(_,i)=>new Date().getFullYear()+1-i).map(y=><option key={y} value={y}>{y}</option>)}</select><small>Comfort and Premium require 2005 or newer. Operations verifies the year against vehicle documents.</small></label><label>Original sales market<select value={selection.market} disabled={busy||locked} onChange={e=>change({market:e.target.value,catalogId:null,paintId:null})}>{markets.sort((a,b)=>countryName(a).localeCompare(countryName(b))).map(c=><option key={c} value={c}>{countryName(c)}</option>)}</select></label></div>
 <label>Trim / variant<select value={selection.catalogId||''} disabled={busy||locked||!selection.modelId} onChange={e=>{change({catalogId:e.target.value||null,paintId:null});setCatalogReview(false);}}><option value="">{options.length?'Choose exact trim':'No verified factory options for this combination'}</option>{options.map(e=><option key={e.id} value={e.id}>{e.trim} · {e.powertrain==='PETROL'?'Petrol':e.powertrain}</option>)}</select></label>
 {selection.modelId&&!options.length&&!catalogLoading&&<label className="dv-check dv-notice"><input type="checkbox" checked={catalogReview} onChange={e=>{setCatalogReview(e.target.checked);change({catalogId:null,paintId:null});}}/><span>Request factory-options review. Upload vehicle documents on the next step; Operations must add verified options before approval.</span></label>}
 <fieldset><legend>Factory exterior colour</legend>{entry?<><div className="dv-swatches">{entry.paints.map(p=><label key={p.id} data-selected={selection.paintId===p.id}><input type="radio" name="factory-paint" checked={selection.paintId===p.id} value={p.id} onChange={()=>change({paintId:p.id})}/><span className="dv-swatch" style={{background:p.swatch}} aria-hidden="true"/><span>{p.name}{p.code&&<small>Code {p.code}</small>}</span></label>)}</div><small>Swatches are approximate screen colours. {entry.sources.map((s,i)=><a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" onClick={ev=>{if(isNative()){ev.preventDefault();void run(async()=>{await nativeCall('vehicleSource',{makeId:entry.makeId,modelId:entry.modelId,catalogId:entry.id,sourceIndex:i});});}}}>{i?' · ':''}Manufacturer source ↗</a>)}</small></>:<p>Choose a sourced trim first. Missing options go to review rather than receiving guessed colours.</p>}</fieldset>
 <h3>A plate that matches your papers</h3><div className="dv-field-pair"><label>Registration country<select value={selection.registrationCountry} onChange={e=>change({registrationCountry:e.target.value,plateNumber:''})}>{DRIVE_COUNTRIES.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label><label>Plate format<select value={selection.plateType} onChange={e=>change({plateType:e.target.value as 'STANDARD'|'OTHER',plateNumber:''})}><option value="STANDARD">{selection.registrationCountry==='NG'?'Nigeria · standard':selection.registrationCountry==='GB'?'Great Britain · current style':'Standard / local format'}</option><option value="OTHER">Personalised, historic or other</option></select></label></div><label>State / registration authority<input required value={selection.plateJurisdiction} maxLength={60} placeholder="e.g. Rivers State" onChange={e=>change({plateJurisdiction:e.target.value})}/></label>
 <label htmlFor="dv-plate">Plate number<span className="dv-number-plate"><small>{countryName(selection.registrationCountry)}</small><input id="dv-plate" required value={selection.plateNumber} maxLength={plateLimit(selection.registrationCountry,selection.plateType)} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder={selection.registrationCountry==='NG'&&selection.plateType==='STANDARD'?'ABC-123DE':selection.registrationCountry==='GB'&&selection.plateType==='STANDARD'?'AB12 CDE':'ENTER PLATE'} onChange={e=>change({plateNumber:formatPlate(e.target.value,selection.registrationCountry,selection.plateType)})}/><small>{selection.plateJurisdiction||'Registration authority'}</small></span></label><small>Copy the actual plate. Special formats and other countries require Operations format checks.</small>
 </section><aside className="dv-card"><span className="dv-eyebrow">FIND YOUR LANE</span><h2>How will you ride?</h2><p>Choose your category. Operations confirms vehicle eligibility and local availability.</p><fieldset><legend>Ride category</legend><div className="dv-categories">{DRIVER_CATEGORIES.map(c=>{const impossible=Boolean(entry&&entry.maxTotalSeats<c.passengers+1)||Boolean(vehicleModelYearIssue(c.id,selection.year));return <label key={c.id} data-selected={selection.rideClass===c.id} data-disabled={impossible}><input name="ride-category" type="radio" checked={selection.rideClass===c.id} disabled={impossible||busy||locked} onChange={()=>change({rideClass:c.id,capacity:c.passengers})}/><VehicleArt kind={c.id==='TRAVELLERS'?'XL':c.id}/><span><strong>{c.name}</strong><small>{c.tagline}</small></span><b>{c.passengers}<small> people</small></b></label>;})}</div></fieldset><fieldset className="dv-passengers"><legend>Passenger capacity · excluding you</legend><div>{([4,6,8] as const).map(n=><button type="button" key={n} aria-pressed={selection.capacity===n} disabled={busy||locked||Boolean(entry&&entry.maxTotalSeats<n+1)} onClick={()=>change({capacity:n,rideClass:n===8?'TRAVELLERS':n===6?'XL':['COMFORT','PREMIUM'].includes(selection.rideClass)?selection.rideClass:'GO'})}>{n}<small>{n===8?'Travellers':'passengers'}</small></button>)}</div><small>Each passenger needs an installed seat and seat belt. Eight passengers require at least nine total seats.</small></fieldset>
 {yearIssue&&<p className="dv-error" role="alert">{yearIssue}</p>}<div className="dv-vehicle-preview"><VehicleArt kind={selection.rideClass==='TRAVELLERS'?'XL':selection.rideClass} vehicle={{make:entry?.make,model:entry?.model,color:paint?.family}}/><strong>{make?.name||'Your make'} {model?.name||'and model'}</strong><span>{paint?.name||'Choose your factory colour'}</span><small>Representative vehicle artwork</small></div>
 <label>Government ID type<select value={identityType} onChange={e=>{dirty.current=true;setIdentityType(e.target.value as typeof identityType);}}><option value="PASSPORT">International passport</option><option value="NATIONAL_ID">Government national ID</option><option value="RESIDENCE_PERMIT">Residence permit</option><option value="DRIVERS_LICENSE">Government driving licence</option></select></label><label>ID issuing country<select value={identityCountry} onChange={e=>{dirty.current=true;setIdentityCountry(e.target.value);}}>{DRIVE_COUNTRIES.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label><button className="dv-primary" type="submit" disabled={busy||locked||catalogLoading||Boolean(yearIssue)}>{busy?'Saving vehicle…':'Save vehicle details'}</button><small>Factory data currently covers selected variants. Other vehicles enter catalog review. Travellers bookings also require an approved regional tariff.</small></aside></form>:application?<div className="dv-grid"><div><section className="dv-card"><span className="dv-status" data-status={status}>{status.replaceAll('_',' ')}</span><h2>{entry?.make||make?.name||'Your vehicle'} {entry?.model||model?.name||''}</h2>{application.vehicle&&<><p>{selection.year} · {entry?.trim||'Factory options under review'} · {paint?.name||'Colour pending review'}</p><strong className="dv-summary-plate">{selection.plateNumber}</strong><p>{selection.capacity} passengers · {DRIVER_CATEGORIES.find(c=>c.id===selection.rideClass)?.name}</p>{minimumYear!==null&&<p>Model year {minimumYear} or newer. Operations verifies the model year.</p>}</>}{application.reviewNote&&<p className="dv-notice"><strong>From Operations: </strong>{application.reviewNote}</p>}{(canEdit(application)||status==='APPROVED')&&<button className="dv-secondary" type="button" disabled={busy} onClick={()=>{setEditing(true);goTo(5);}}>Update vehicle and government ID details</button>}{status==='CATALOG_REVIEW'&&<p>After Operations adds verified options, select your exact trim and colour and resubmit. Your evidence stays saved for this mapping step.</p>}{locked&&<p>{status==='APPROVED'?'Your driver and vehicle application is approved.':'Operations is reviewing your application. This page updates automatically.'}</p>}</section>
 {stageKinds.length>0&&<section className="dv-card">
   <h2>{step===9?"Government identity document":steps[step-1]}</h2>
   <p>{step===8?"Take a clear, separate photo of each view with the whole vehicle in frame.":"Upload clear, complete images or PDFs up to 4 MB. Expiry is checked during document review."}</p>
   {step===6&&<p>If someone else owns the vehicle, include their signed authorization with the ownership evidence.</p>}
   <div className="dv-documents">{stageKinds.map(kind=><FileField key={kind} kind={kind} application={application} busy={busy||humanBound||!canEdit(application)} upload={(kind,file)=>run(()=>upload(kind,file))}/>)}</div>
 </section>}
 {step===7&&<section className="dv-card">
   <h2>Driver Profile Photograph</h2>
   {photoOpen ? <ProfilePhoto onExit={()=>{setPhotoOpen(false);photo.reload();}}/> : <>
     <p>Take a clear portrait for your Drive profile. Live identity verification happens at Stage 9.</p>
     <p role="status">{photo.data?.photo.hasPendingPhoto?"Portrait submitted for review":photo.data?.photo.hasApprovedPhoto?"Profile photograph approved":photo.data?.photo.status==="REJECTED"?"Retake your portrait":photo.loading?"Checking your portrait status…":"Ready to take your portrait"}</p>
     <button type="button" className="dv-secondary" onClick={()=>setPhotoOpen(true)}>Open portrait camera</button>
   </>}
 </section>}
 {step===10&&<section className="dv-card"><h2>Application checklist</h2>
   <progress aria-label="Evidence submitted" max={requiredEvidence(application.identityType).length} value={requiredEvidence(application.identityType).filter(kind=>application.evidence.some(item=>item.kind===kind)).length}/>
   <ul className="dv-checklist">{requiredEvidence(application.identityType).map(kind=><li key={kind}><span>{EVIDENCE_LABELS[kind]}</span><strong>{application.evidence.some(item=>item.kind===kind)?'Submitted':'Not submitted'}</strong></li>)}</ul>
   <p>{accountName || "BazID account"} · {application.operatingArea?.label || "Operating area unavailable"}</p><p>NIN verification · {(application.ninStatus ?? "NOT_CONFIGURED").replaceAll("_"," ").toLowerCase()}</p>
   {onAccount&&<button type="button" className="dv-secondary" onClick={onAccount}>Review account profile</button>}
 </section>}
 </div><aside>{step===9&&canEdit(application)&&<VerificationCamera application={application} busy={busy} onChallenge={async()=>{await run(async()=>{const r=await command<{case:DriverVerificationCase}>('/v1/drive/driver/verification/challenge',{version:application.version,consent:true});apply(r.case);});}} onCapture={async(k,data,at)=>{await run(()=>upload(k,undefined,data,at));}}/>}{(step===9||step===10)&&<section className="dv-card"><span className="dv-eyebrow">{documentSelfieRequired ? "DOCUMENT & SELFIE" : "LIVE PRESENCE"}</span><h3>{needsNewCheck ? 'Verify your ID and selfie' : application.providerStatus==='PASSED'?(documentSelfieRequired?'Document and selfie verified':'Live presence confirmed'):application.providerStatus==='PENDING'?'Live check in progress':'One final camera check'}</h3><p>Return to Drive after the check; the result updates automatically. {documentSelfieRequired ? "Use the same ID you uploaded to Drive. Veriff checks your document and selfie. Operations reviews the result with your application." : "Veriff checks live presence. Operations compares the live capture with your ID and face photos."}</p><p role="status">{application.providerStatus.replaceAll('_',' ')}</p>{application.providerNotice&&<p className="dv-notice">{application.providerNotice}</p>}
 {!providerConfigured?<p className="dv-notice">Live verification is temporarily unavailable. Submit documents for preliminary review; final approval waits for a trusted result.</p>:['DRAFT','NEEDS_CHANGES','CATALOG_REVIEW','SUBMITTED'].includes(status)&&(needsNewCheck||application.providerStatus!=='PASSED')&&<button className="dv-primary" type="button" disabled={busy||Boolean(missing.length)||!application.consentedAt||!needsNewCheck&&application.providerStatus==='FAILED'} onClick={()=>void run(liveCheck)}>{needsNewCheck?'Start document and selfie check ↗':application.providerStatus==='PENDING'?'Continue live check ↗':application.providerStatus==='FAILED'?'Retake face sequence before retrying':'Start live check ↗'}</button>}
 {humanBound&&canEdit(application)&&<p>Restart the face-capture sequence before replacing an upload linked to a live check.</p>}{step===10&&canEdit(application)&&<><div className="dv-ready"><h3>Ready for review?</h3><p>{missing.length?missing.length+' required item(s) remaining.':'✓ Required documents and face photos saved.'}</p><ul>{missing.map(s=><li key={s}>{s}</li>)}</ul><p>Operations reviews the vehicle, model year, plate, papers and identity together.</p></div><label className="dv-check"><input type="checkbox" checked={declaration} onChange={event=>setDeclaration(event.target.checked)}/>I confirm that the information and evidence in this application are current and accurate.</label><button className="dv-primary" type="button" disabled={busy||Boolean(missing.length)||!application.consentedAt||!declaration} onClick={()=>void run(async()=>{const r=await command<{case:DriverVerificationCase}>('/v1/drive/driver/verification/submit',{version:application.version,declaration:true});apply(r.case);setNotice('Application submitted. Its status updates automatically.');onSubmitted?.();})}>{busy?'Submitting…':selection.catalogId?'Submit to Operations':'Submit for factory-options review'}</button></>}
 </section>}</aside></div>:<section className="dv-card"><p>Your application could not be loaded.</p><button type="button" className="dv-secondary" onClick={()=>void run(load)}>Try again</button></section>}
 {loaded&&application&&<nav className="dv-navigation" aria-label="Application stage navigation">
   <button type="button" className="dv-secondary" disabled={step===1||busy||dirty.current} onClick={()=>goTo(step-1)}>Back</button>
   {step>1&&step<10&&<button type="button" className="dv-primary" disabled={busy||dirty.current||!locked&&(stageIncomplete||step===9&&(!application.consentedAt||Boolean(missing.length))||step===5&&!application.vehicle||step===7&&(photoOpen||!photo.data?.photo.hasApprovedPhoto&&!photo.data?.photo.hasPendingPhoto))} onClick={()=>goTo(step+1)}>Continue</button>}
 </nav>}
 </div>;
}
function FileField({ kind, application, busy, upload }: {
  kind: VerificationKind;
  application: DriverVerificationCase;
  busy: boolean;
  upload: (kind: VerificationKind, file: File) => Promise<void>;
}) {
  const evidence = application.evidence.find(item => item.kind === kind);
  const id = useId();
  const cameraId = useId();
  const photo = (VEHICLE_PHOTO_KINDS as readonly string[]).includes(kind);
  const optional = !requiredEvidence(application.identityType).includes(kind);
  const guide = (application.vehicle?.registrationCountry ?? application.identityCountry) === 'NG' || (kind === 'DRIVER_LICENCE' && application.identityCountry === 'NG')
    ? documentGuides[kind as keyof typeof documentGuides] : undefined;
  const [preview, setPreview] = useState('');
  const [problem, setProblem] = useState('');
  const [opening, setOpening] = useState(false);
  const [uploading, setUploading] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    setPreview('');
    setOpening(false);
    return () => { generation.current++; };
  }, [evidence?.id, evidence?.createdAt]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  async function open() {
    if (!evidence) return;
    const ticket = ++generation.current;
    setOpening(true);
    setProblem('');
    try {
      const file = await api<{contentType:string;data:string}>('/v1/drive/driver/verification/evidence/'+evidence.id);
      if (generation.current !== ticket) return;
      if (!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.contentType)) throw Error('This file cannot be previewed.');
      const bytes = Uint8Array.from(atob(file.data), character => character.charCodeAt(0));
      setPreview(URL.createObjectURL(new Blob([bytes], { type: file.contentType })));
    } catch (cause) { if (generation.current === ticket) setProblem(errorText(cause)); }
    finally { if (generation.current === ticket) setOpening(false); }
  }
  async function selectFile(file: File | undefined) {
    if (!file) return;
    setPreview('');
    setUploading(true);
    try { await upload(kind, file); }
    finally { setUploading(false); }
  }
  return <div className="dv-document">
    <div><strong>{EVIDENCE_LABELS[kind]}</strong><span>{evidence ? 'Submitted privately' : optional ? 'If applicable' : 'Required'}</span></div>
    {kind==='VEHICLE_USE_AUTHORIZATION'&&<p>Upload the owner’s authorization if you are driving a vehicle you do not own.</p>}
    {guide&&<details className="dv-guide"><summary>View Nigerian submission guide</summary><p>Illustrative sample. Upload your own complete, current document. Keep all edges and text visible and avoid glare.</p><img src={guide} alt={EVIDENCE_LABELS[kind]+' submission guide with a sample marked not valid'} loading="lazy"/></details>}
    <label className="dv-upload" htmlFor={id}>{evidence?'Replace':'Upload'} {photo?'photo':'document'}
      <input id={id} type="file" accept={photo?'image/jpeg,image/png,image/webp':'application/pdf,image/jpeg,image/png,image/webp'} disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';void selectFile(file);}}/>
    </label>
    <label className="dv-upload" htmlFor={cameraId}>Use device camera
      <input id={cameraId} type="file" capture="environment" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';void selectFile(file);}}/>
    </label>
    {uploading&&<p role="status">Saving privately…</p>}
    {evidence&&<button className="dv-secondary" type="button" disabled={opening} onClick={()=>preview?setPreview(''):void open()}>{opening?'Opening…':preview?'Close preview':'Preview saved file'}</button>}
    {preview&&(photo?<img className="dv-file-preview" src={preview} alt={EVIDENCE_LABELS[kind]}/>:<iframe className="dv-file-preview" sandbox="" src={preview} title={EVIDENCE_LABELS[kind]}/>)}
    {problem&&<p role="alert">{problem}</p>}
  </div>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
