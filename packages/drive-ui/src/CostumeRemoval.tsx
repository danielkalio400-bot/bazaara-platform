'use client';
import {useEffect,useState} from 'react';
import QRCode from 'qrcode';
import {api} from './client';
import {useProgramAction} from './program-client';
import {Button,Notice} from './ui';
export type Removal={id:string;status:string;version:number;disposition:string|null;inventoryCredited:boolean;slot:{id:string;startsAt:string;centre:{name:string;address:string;market:string;contactPhone:string}}};
type Booking={id:string;version:number;status:string;package:{terms:string};removal?:Removal|null};
type Centre={name:string;market:string;slots:{id:string;startsAt:string;capacity:number;reserved:number}[]};
const time=(date:string,market:string)=>new Date(date).toLocaleString('en-NG',{timeZone:market==='GH'?'Africa/Accra':'Africa/Lagos'});
export default function CostumeRemoval({booking,centres,onChange}:{booking:Booking;centres:Centre[];onChange:()=>void}){
 const action=useProgramAction(),[pass,setPass]=useState(''),removal=booking.removal;
 useEffect(()=>setPass(''),[removal?.version]);
 const eligible=['INSTALLED','INSPECTED','DEFECT_REVIEW','REMOVAL_DUE'].includes(booking.status)&&(!removal||['REQUESTED','CANCELLED'].includes(removal.status));
 if(!eligible&&(!removal||removal.status==='CANCELLED'))return null;
 return <section className="da-costume-removal" aria-label="Removal and returns">
  {action.error&&<Notice error>{action.error}</Notice>}{action.notice&&<Notice>{action.notice}</Notice>}
  {removal&&removal.status!=='CANCELLED'&&<><h4>Removal appointment</h4><p>{removal.slot.centre.name} · {removal.slot.centre.address}<br/>{time(removal.slot.startsAt,removal.slot.centre.market)} ({removal.slot.centre.market==='GH'?'Africa/Accra':'Africa/Lagos'})</p><p>Status: {removal.status.toLowerCase().replaceAll('_',' ')}</p>{removal.disposition&&<p>Property disposition: {removal.disposition.toLowerCase().replaceAll('_',' ')}</p>}
   {removal.status==='REQUESTED'&&<Button secondary disabled={action.busy} onClick={()=>void action.run(async()=>{const value=await api<{version:number}>('/v1/drive/costumes/'+booking.id+'/removal/pass');if(value.version!==removal.version){onChange();action.setNotice('Your appointment changed. Open a fresh removal pass.');return;}const image=await QRCode.toDataURL(JSON.stringify(value),{width:280,margin:2,errorCorrectionLevel:'M'});if(action.alive.current)setPass(image);})}>Show removal check-in pass</Button>}
   {pass&&removal.status==='REQUESTED'&&<img src={pass} width={280} height={280} style={{maxWidth:'100%',height:'auto'}} alt="Private single-use removal check-in pass"/>}
  </>}
  {eligible&&<details><summary>{removal?.status==='REQUESTED'?'Change removal appointment':'Schedule safe removal or return'}</summary><form className="d-form" onSubmit={event=>{
   event.preventDefault();const form=new FormData(event.currentTarget);void action.run(async()=>{await action.write('/v1/drive/costumes/'+booking.id+'/removal',{bookingVersion:booking.version,slotId:String(form.get('slotId')),reason:String(form.get('reason')),consent:form.get('consent')==='on'});if(action.alive.current){setPass('');action.setNotice('Removal appointment reserved. No Wallet payment was taken.');onChange();}});
  }}>
   <label>Official centre appointment<select name="slotId" defaultValue={removal?.status==='REQUESTED'?removal.slot.id:''} required><option value="">Choose a future appointment</option>{centres.flatMap(centre=>centre.slots.filter(slot=>new Date(slot.startsAt)>new Date()&&(slot.reserved<slot.capacity||slot.id===removal?.slot.id&&removal.status==='REQUESTED')).map(slot=><option key={slot.id} value={slot.id}>{centre.name} · {time(slot.startsAt,centre.market)}</option>))}</select></label>
   <label>Removal or return reason<textarea name="reason" minLength={10} maxLength={500} required/></label><p>{booking.package.terms}</p>
   <label><input type="checkbox" name="consent" required/>I request this appointment. Clothing ownership follows my package terms. This does not authorize a payment.</label><Button type="submit" disabled={action.busy}>Reserve removal appointment</Button>
  </form></details>}
  {removal?.status==='REQUESTED'&&<details><summary>Cancel removal appointment</summary><form className="d-form" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void action.run(async()=>{await action.write('/v1/drive/costumes/'+booking.id+'/removal/cancel',{version:removal.version,reason:String(form.get('reason'))});if(action.alive.current){setPass('');action.setNotice('Unstarted removal appointment cancelled. No payment was taken.');onChange();}});}}><label>Cancellation reason<input name="reason" minLength={10} maxLength={500} required/></label><Button type="submit" secondary disabled={action.busy}>Cancel this removal appointment</Button></form></details>}
 </section>;
}
