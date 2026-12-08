'use client';
import {DriveSkeleton} from './DriveSkeleton';


import { useState } from 'react';
import QRCode from 'qrcode';
import {driveVehicleFitsCostume,type DrivePublicFitment} from '@bazaara/contracts';
import { AccountHeader } from './account-ui';
import { Button, Notice } from './ui';
import { useProgramAction } from './program-client';
import { useProgramLoad } from './AccountPrograms';
import { api } from './client';
import CostumeReuse from './CostumeReuse';
import CostumeReceipt from './CostumeReceipt';
import CostumeRecallNotices from './CostumeRecallNotices';
import CostumeRemoval, {type Removal} from './CostumeRemoval';

type Kit = { approved?:boolean;requiresVehicleFitment?:boolean;fitments?:DrivePublicFitment[];id: string; name: string; totalMinor: number; version: number; vehicleClasses: string[];contents:string[];terms:string };
type Slot = { id: string; startsAt: string; capacity: number; reserved: number };
type Centre = { id: string; name: string; address: string; market: string;contactPhone:string;openingHours:string; stock: {id:string;size:string;available:number;package:Kit}[]; slots: Slot[] };
type Booking = { catalogueSnapshot?:{reuseEvents:import('@bazaara/contracts').DriveCelebration[];components:{ownership:string;reuseClass:string}[]}|null;  removal?:Removal|null; id: string;version:number;stockId:string;slotId:string; status: string; totalMinor: number; currency: string; package: Kit; slot: Slot; stock: {centre:Centre;size:string} };
type Data = { centres: Centre[]; bookings: Booking[]; vehicles:{id:string;make:string;model:string;modelYear?:number|null;modelYearVerified?:boolean;plateNumber:string;rideClass:string}[] };
const money = (minor: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(minor / 100);

export default function CostumeCentre({ onExit }: { onExit: () => void }) {
  const load = useProgramLoad<Data>('/v1/drive/costumes');
  const action = useProgramAction();
  const [stockId, setStockId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [consent, setConsent] = useState(false);
  const [pass, setPass] = useState<{id:string;image:string}|null>(null);
  const centre = load.data?.centres.find(item => item.stock.some(stock => stock.id === stockId));
  const stock = centre?.stock.find(item => item.id === stockId);
  return <section className="da-page da-settings d-costume-programme">
    <AccountHeader title="Seasonal costume centre" onBack={onExit}/>
    <div className="da-body">
      <p>Participation is voluntary. Bazaara funds 50% of an approved package and you authorize the other 50%. Normal ride matching stays available when you decline a kit.</p>
      {load.loading&&!load.data&&<DriveSkeleton label="Loading centres and bookings"/>}
      {load.error && <><Notice error>{load.error}</Notice><Button secondary onClick={load.reload}>Retry</Button></>}
      {action.error && <Notice error>{action.error}</Notice>}
      {action.notice && <Notice>{action.notice}</Notice>}
      {load.data && <form className="d-form" onSubmit={event => {
        event.preventDefault();
        if (!stock || !consent) return;
        void action.run(async () => {
          await action.write('/v1/drive/costumes/book', {stockId,slotId,vehicleId,consent:true,packageVersion:stock.package.version,totalMinor:stock.package.totalMinor});
          setConsent(false);
          action.setNotice('Your payment and Bazaara contribution are confirmed. Your kit and appointment are reserved.');
          load.reload();
        });
      }}>
        <label>Centre, package and size<select required value={stockId} onChange={event => { setStockId(event.target.value);setSlotId('');setVehicleId('');setConsent(false); }}>
          <option value="">Choose an available package</option>
          {load.data.centres.flatMap(item => item.stock.map(stock => <option key={stock.id} value={stock.id}>{item.name} · {stock.package.name} · {stock.size} · your share {money(stock.package.totalMinor / 2)}</option>))}
        </select></label>
        {centre && <p>{centre.name} · {centre.address}<br/>{centre.openingHours}<br/><a href={'tel:'+centre.contactPhone}>{centre.contactPhone}</a></p>}
        <label>Appointment<select required value={slotId} onChange={event => setSlotId(event.target.value)}>
          <option value="">Choose an appointment</option>
          {centre?.slots.filter(slot => slot.reserved < slot.capacity).map(slot => <option key={slot.id} value={slot.id}>{new Date(slot.startsAt).toLocaleString()}</option>)}
        </select></label>
        <label>Approved vehicle<select required value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
          <option value="">Choose a compatible vehicle</option>
          {load.data.vehicles.filter(vehicle => stock?.package.vehicleClasses.includes(vehicle.rideClass)&&driveVehicleFitsCostume(stock.package,vehicle)).map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.make} {vehicle.model} · {vehicle.plateNumber}</option>)}
        </select></label>
        {stock?.package.requiresVehicleFitment&&<p>Only vehicles with a verified model year and current decoration safety approval appear here. Vehicle visibility, identification and safety systems must remain unobstructed.</p>}
        {stock && <><h3>Included in this package</h3><ul>{stock.package.contents.map((item,index)=><li key={index}>{item}</li>)}</ul><p style={{whiteSpace:'pre-wrap'}}>{stock.package.terms}</p><dl><dt>Complete package</dt><dd>{money(stock.package.totalMinor)}</dd><dt>Bazaara contribution</dt><dd>{money(stock.package.totalMinor / 2)}</dd><dt>Your Wallet payment</dt><dd>{money(stock.package.totalMinor / 2)}</dd></dl>
          <label><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/>I authorize this Wallet payment for the selected kit and appointment.</label></>}
        <Button type="submit" disabled={action.busy || !consent || !stock || !slotId || !vehicleId}>{action.busy ? 'Reserving…' : 'Pay my share and reserve'}</Button>
        {!load.data.centres.some(centre => centre.stock.length) && <p>No approved kits are currently available in your market.</p>}
      </form>}
      <CostumeRecallNotices/>
      <h2>Your bookings</h2>
      {load.data?.bookings.map(booking => <article key={booking.id} className="da-card" style={{padding:16,marginBlock:12}}>
        <h3>{booking.package.name} · {booking.stock.size}</h3>
        {booking.package.approved===false&&<Notice error>This package is withdrawn. Contact your official centre or Drive Help before further use. Do not adjust or remove decorations while driving. Your normal ride eligibility is unchanged.</Notice>}
        <p>{booking.stock.centre.name} · {new Date(booking.slot.startsAt).toLocaleString()}</p>
        <p>{booking.status.replaceAll('_',' ').toLowerCase()}</p>
        <p>Driver share {money(booking.totalMinor / 2)} · Bazaara share {money(booking.totalMinor / 2)}</p>
        {booking.status === 'PAID_RESERVED' && <details><summary>Change appointment or available size</summary><form className="d-form" onSubmit={event=>{
          event.preventDefault();const form=new FormData(event.currentTarget);
          void action.run(async()=>{await action.write('/v1/drive/costumes/'+booking.id+'/appointment',{version:booking.version,stockId:String(form.get('stock')),slotId:String(form.get('slot'))});setPass(null);action.setNotice('Your appointment is updated with no additional charge. Use a new collection pass.');load.reload();});
        }}>
          <label>Size at your centre<select name="stock" defaultValue={booking.stockId}><option value={booking.stockId}>Keep {booking.stock.size}</option>{load.data?.centres.find(item=>item.id===booking.stock.centre.id)?.stock.filter(item=>item.package.id===booking.package.id&&item.id!==booking.stockId).map(item=><option key={item.id} value={item.id}>{item.size}</option>)}</select></label>
          <label>New appointment<select name="slot" required defaultValue=""><option value="">Choose available appointment</option>{load.data?.centres.find(item=>item.id===booking.stock.centre.id)?.slots.filter(item=>item.reserved<item.capacity||item.id===booking.slotId).map(item=><option key={item.id} value={item.id}>{new Date(item.startsAt).toLocaleString()}</option>)}</select></label>
          <Button type="submit" disabled={action.busy}>Update reservation</Button>
        </form></details>}
        {booking.status === 'PAID_RESERVED' && <Button secondary disabled={action.busy} onClick={() => void action.run(async () => {
          const token = await api<{bookingId:string;version:number;token:string}>('/v1/drive/costumes/' + encodeURIComponent(booking.id) + '/pass');
          const image = await QRCode.toDataURL(JSON.stringify(token),{width:280,margin:2,errorCorrectionLevel:'M'});
          setPass({id:booking.id,image});
        })}>Show collection pass</Button>}
        {pass?.id === booking.id && booking.status === 'PAID_RESERVED' && <><img width={280} height={280} style={{maxWidth:'100%',height:'auto'}} src={pass.image} alt="Your single-use seasonal kit collection pass"/><p>Show this pass at your booked centre. Keep it private.</p></>}
        <CostumeRemoval booking={booking} centres={load.data?.centres??[]} onChange={load.reload}/>
        {['INSPECTED','CLOSED'].includes(booking.status)&&booking.catalogueSnapshot&&<CostumeReuse bookingId={booking.id} catalogue={booking.catalogueSnapshot} slots={(load.data?.centres??[]).flatMap(c=>c.slots.filter(s=>s.reserved<s.capacity).map(s=>({id:s.id,label:c.name+' · '+new Date(s.startsAt).toLocaleString()})))}/>}
        <CostumeReceipt bookingId={booking.id}/>
        <small>For cancellation or a defect, contact Drive Help with booking reference {booking.id}.</small>
      </article>)}
    </div>
  </section>;
}
