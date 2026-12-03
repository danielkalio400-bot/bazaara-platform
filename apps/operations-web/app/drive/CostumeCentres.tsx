"use client";

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { driveRegionalInstant, type DriveSeasonalMarket, DRIVE_CELEBRATIONS, DRIVE_SEASONAL_PRESENTATION } from '@bazaara/contracts';
import CostumeCatalogue from './CostumeCatalogue';
import CostumeSupplierPayments from './CostumeSupplierPayments';
import CostumeEvidence from './CostumeEvidence';
import CostumeLogistics from './CostumeLogistics';
import CostumeFitments from './CostumeFitments';
import CostumePurchases from './CostumePurchases';
import CostumeRecalls from './CostumeRecalls';
import CostumeReconciliation from './CostumeReconciliation';
import { createApiClient } from '../../lib/operations-api';
const api = createApiClient({baseUrl:'http://operations.invalid'});
const base = '/v1/admin/drive/costumes';
type Kit = {requiresVehicleFitment?:boolean;id:string;name:string;tier:string;totalMinor:number;event:string;approved:boolean;version:number};
type Centre = {id:string;name:string;address:string;market:DriveSeasonalMarket;stock:{id:string;size:string;available:number;package:Kit}[];slots:{id:string;startsAt:string;capacity:number;reserved:number}[]};
type Booking = {removal?:{status:string}|null;id:string;status:string;version:number;package:Kit;totalMinor:number;slot:{startsAt:string};stock:{size:string;centre:Centre}};
type Data = {centres:Centre[];packages:Kit[];bookings:Booking[]};
const transitions:Record<string,string[]>={PAID_RESERVED:['CHECKED_IN','REFUNDED'],CHECKED_IN:['KIT_ISSUED','REFUNDED'],KIT_ISSUED:['INSTALLED','DEFECT_REVIEW'],INSTALLED:['INSPECTED','DEFECT_REVIEW'],INSPECTED:['REMOVAL_DUE','DEFECT_REVIEW'],DEFECT_REVIEW:['INSTALLED','REFUNDED'],REMOVAL_DUE:['CLOSED']};
const money=(minor:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(minor/100);
function text(form:FormData,key:string){return String(form.get(key)??'').trim();}
function minor(form:FormData,key:string){const raw=text(form,key);if(!/^\d+(\.\d{1,2})?$/.test(raw))throw Error('Enter a naira amount with at most two decimal places.');return Math.round(Number(raw)*100);}

export default function CostumeCentres() {
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [photos,setPhotos]=useState<Record<string,Record<string,string[]>>>({});
 const keys=useRef(new Map<string,string>());
 const alive=useRef(true),running=useRef(false);
 async function load(){const response=await api.get<Data>(base,{cache:'no-store'});if(alive.current)setData(response);}
 useEffect(()=>{alive.current=true;void load().catch(cause=>{if(alive.current)setError(cause instanceof Error?cause.message:'Could not load centres.');});return()=>{alive.current=false;};},[]);
 function submit(path:string,build:(form:FormData)=>unknown){
  return (event:FormEvent<HTMLFormElement>)=>{
   event.preventDefault();if(running.current)return;
   const form=new FormData(event.currentTarget);
   running.current=true;setBusy(true);setError('');setNotice('');
   void(async()=>{try{
    const body=build(form),identity=path+JSON.stringify(body);
    let key=keys.current.get(identity);if(!key){key=crypto.randomUUID();keys.current.set(identity,key);}
    await api.post(base+path,body,{idempotencyKey:key,maxRetries:0});
    await load();keys.current.delete(identity);if(alive.current)setNotice('The action is saved and audited.');
   }catch(cause){if(alive.current)setError(cause instanceof Error?cause.message:'The action could not be completed.');}
   finally{running.current=false;if(alive.current)setBusy(false);}})();
  };
 }
 const centres=(name='centreId')=><label>Official centre<select name={name} required><option value="">Choose centre</option>{data?.centres.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
 const kits=<label>Package<select name="packageId" required><option value="">Choose package</option>{data?.packages.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
 return <section aria-label="Seasonal costume centre management">
  <h2>Costume centres</h2><p>Approved clothing and safe vehicle decorations. Participation is voluntary. Driver and Bazaara each fund 50%.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <button type="button" disabled={busy} onClick={()=>void load().catch(cause=>setError(String(cause)))}>Refresh centres</button>
  <fieldset disabled={busy}>
   <details><summary>Add an official centre</summary>
    <form onSubmit={submit('/centres',form=>({name:text(form,'name'),address:text(form,'address'),contactPhone:text(form,'phone'),openingHours:text(form,'hours'),market:text(form,'market')}))}>
     <label>Name<input name="name" required minLength={2}/></label><label>Address<textarea name="address" required minLength={5}/></label>
     <label>Centre phone<input name="phone" type="tel" required placeholder="+234…"/></label><label>Opening hours and timezone<input name="hours" minLength={5} required/></label><label>Market<select name="market"><option value="NG">Nigeria</option><option value="GH">Ghana</option></select></label><button>Save centre</button>
    </form>
   </details>
   <details><summary>Approve a supplier-validated package</summary>
    <p>NGN packages must cost ₦4,000–₦10,000 in total. The driver pays ₦2,000–₦5,000. Ghana pricing needs its separate approval.</p>
    <form onSubmit={submit('/packages',form=>({name:text(form,'name'),contents:text(form,'contents').split('\n').map(value=>value.trim()).filter(Boolean),terms:text(form,'terms'),tier:text(form,'tier'),event:text(form,'event'),totalMinor:minor(form,'price'),currency:'NGN',vehicleClasses:form.getAll('classes'),requiresVehicleFitment:form.get('requiresVehicleFitment')==='on',safetyApproved:form.get('safety')==='on',supplierValidated:form.get('supplier')==='on'}))}>
     <label>Package name<input name="name" minLength={2} required/></label>
     <label>Included items and services (one per line)<textarea name="contents" required/></label><label>Ownership, cancellation, refund and removal terms<textarea name="terms" minLength={30} required/></label><label>Tier<select name="tier">{['BASIC','STANDARD','PREMIUM'].map(tier=><option key={tier}>{tier}</option>)}</select></label>
     <label>Celebration<select name="event">{DRIVE_CELEBRATIONS.map(event=><option key={event} value={event}>{DRIVE_SEASONAL_PRESENTATION[event].label}</option>)}</select></label>
     <label>Full package price in naira<input name="price" type="number" min="4000" max="10000" step=".02" required/></label>
     <fieldset><legend>Approved vehicle classes</legend>{['GO','COMFORT','XL','PREMIUM','TRAVELLERS'].map(item=><label key={item}><input name="classes" value={item} type="checkbox"/>{item}</label>)}</fieldset>
     <label><input name="requiresVehicleFitment" type="checkbox" defaultChecked/>This package includes vehicle decorations. Require separate make/model/year fitment approval before payment and installation.</label>
     <label><input name="safety" type="checkbox" required/>Materials and fitment have passed the required safety review.</label>
     <label><input name="supplier" type="checkbox" required/>Supplier price and included services have been validated.</label>
     <button>Approve package</button>
    </form>
   </details>
   <details><summary>Receive inspected stock</summary>
    <form onSubmit={submit('/stock',form=>({centreId:text(form,'centreId'),packageId:text(form,'packageId'),size:text(form,'size'),quantity:Number(form.get('quantity')),reason:text(form,'reason')}))}>
     {centres()}{kits}<label>Size<input name="size" required maxLength={20}/></label>
     <label>Complete kit quantity<input name="quantity" type="number" min="1" max="1000" required/></label><label>Receiving reason<input name="reason" required minLength={10}/></label><button>Record stock receipt</button>
    </form>
   </details>
   <details><summary>Add an installation appointment</summary>
    <form onSubmit={submit('/slots',form=>({centreId:text(form,'centreId'),startsAt:driveRegionalInstant(text(form,'startsAt'),data!.centres.find(item=>item.id===text(form,'centreId'))!.market),capacity:Number(form.get('capacity'))}))}>
     {centres()}<label>Appointment time in the centre’s timezone (NG: Africa/Lagos; GH: Africa/Accra)<input type="datetime-local" name="startsAt" required/></label><label>Capacity<input type="number" name="capacity" min="1" max="100" required/></label><button>Add appointment</button>
    </form>
   </details>
   <details><summary>Fund Bazaara's contribution</summary>
    <form onSubmit={submit('/fund',form=>({amountMinor:minor(form,'amount'),reason:text(form,'reason')}))}>
     <label>Transfer from available Drive platform funds (naira)<input type="number" name="amount" step=".01" min=".01" required/></label>
     <label>Approval reference and reason<input name="reason" required minLength={10}/></label><button>Authorize budget transfer</button>
    </form>
   </details>
  </fieldset>
  <CostumeSupplierPayments/>
  {data&&<CostumeCatalogue packages={data.packages.filter(p=>p.approved)} refresh={load}/>}
  {data&&<CostumePurchases centres={data.centres} packages={data.packages} refresh={load}/>}
  <CostumeReconciliation/><CostumeRecalls/>
  <h3>Package availability and emergency recall</h3>
  {data?.packages.map(kit=><form key={kit.id} onSubmit={submit('/packages/'+kit.id+'/availability',form=>({version:kit.version,approved:!kit.approved,reason:text(form,'reason')}))}>
   <p>{kit.name} · {kit.approved?'Approved':'Withdrawn'}</p><label>Reason and review reference<input name="reason" minLength={10} required/></label><button disabled={busy}>{kit.approved?'Withdraw and stop issue':'Reapprove reviewed package'}</button>
  </form>)}
  {data&&<CostumeFitments packages={data.packages}/>}
  {data&&<CostumeLogistics centres={data.centres} onChange={load}/>}
  <h3>Inventory and capacity</h3>
  {data?.centres.map(centre=><details key={centre.id}><summary>{centre.name}</summary><p>{centre.address}</p>
   <ul>{centre.stock.map(item=><li key={item.id}>{item.package.name} · {item.size} · {item.available} available</li>)}</ul>
   <ul>{centre.slots.map(slot=><li key={slot.id}>{new Date(slot.startsAt).toLocaleString()} · {slot.reserved}/{slot.capacity} reserved</li>)}</ul>
  </details>)}
  <h3>Driver participation and inspections</h3>
  {data?.bookings.map(booking=><article key={booking.id}>
   <h4>{booking.package.name} · {booking.stock.size}</h4>
   <p>{booking.id} · {booking.stock.centre.name} · {booking.status}</p><p>Driver {money(booking.totalMinor/2)} / Bazaara {money(booking.totalMinor/2)}</p>
   <CostumeEvidence bookingId={booking.id} onUploaded={(stage,id)=>setPhotos(old=>({...old,[booking.id]:{...old[booking.id],[stage]:Array.from(new Set([...(old[booking.id]?.[stage]??[]),id])).slice(-6)}}))}/>
   {(!booking.removal||booking.removal.status==='CANCELLED')&&(transitions[booking.status]?.length ?? 0)>0&&<form onSubmit={submit('/bookings/'+booking.id+'/status',form=>{
    let token:string|undefined;
    const raw=text(form,'pass');
    if(raw){const parsed=JSON.parse(raw);if(parsed.bookingId!==booking.id||parsed.version!==booking.version)throw Error('Scan the current pass for this booking.');token=parsed.token;}
    const next=text(form,'status');return {version:booking.version,status:next,...(['INSTALLED','INSPECTED'].includes(next)?{evidenceAssetIds:photos[booking.id]?.[next==='INSTALLED'?'INSTALLATION':'INSPECTION']??[]}:{}),...(next==='KIT_ISSUED'?{issuedItems:text(form,'issuedItems').split('\n').filter(Boolean).map(line=>{const [sku,lot,quantity]=line.split('|').map(v=>v.trim());return {sku,lot,quantity:Number(quantity)};})}:{}),...(next==='INSPECTED'?{inspectionChecklist:Object.fromEntries(['edges','visibility','sensors','paint','identification'].map(k=>[k,form.get(k)==='on']))}:{}),reason:text(form,'reason'),...(token?{token}:{}),safetyConfirmed:form.get('inspection')==='on',...(text(form,'status')==='CLOSED'?{removalConfirmed:form.get('removal')==='on',returnDisposition:text(form,'returns')}:{})};
   })}>
    <label>Next status<select name="status">{(transitions[booking.status] ?? []).map(status=><option key={status}>{status}</option>)}</select></label>
    {booking.status==='PAID_RESERVED'&&<label>Scanned private collection pass JSON<textarea name="pass" autoComplete="off"/></label>}
    {booking.status==='CHECKED_IN'&&<><label>Issued SKU, lot and quantity · one line per component<textarea name="issuedItems" required placeholder="SKU | LOT | QUANTITY"/></label></>}
    {booking.status==='INSTALLED'&&<fieldset><legend>Vehicle release checklist</legend>{['edges','visibility','sensors','paint','identification'].map(k=><label key={k}><input type="checkbox" name={k} required/>{k} checked and safe</label>)}</fieldset>}
    <label>Reason / inspection reference<input name="reason" minLength={10} required/></label>
    <label><input type="checkbox" name="inspection"/>I independently inspected the installation and confirmed safe fitment.</label>
    {booking.status==='REMOVAL_DUE'&&<><label><input name="removal" type="checkbox" required/>Safe removal has been completed.</label><label>Returned, retained and quarantined items; inspection reference<textarea name="returns" minLength={15} required/></label><p>Returned items stay out of available stock until inspected and separately received as validated complete kits.</p></>}
    <button disabled={busy}>Save status</button>
   </form>}
  </article>)}
 </section>;
}
