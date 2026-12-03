export type Point = {latitude: number; longitude: number};
export type Food = {id: string; orderNumber: string; status: string; currency: string; restaurant: {name: string}; pickup?: Point | null; dropoff?: Point | null; pickupDistanceMeters?: number | null; deliveryPinVerified?: boolean; economics?: {courierPayoutMinor: number} | null};
export type Parcel = {id: string; publicCode: string; status: string; currency: string; pickup: unknown; dropoff: unknown; pickupDistanceMeters?: number | null; economics?: {courierPayoutMinor: number}};
export type Job = {id: string; kind: 'food' | 'parcel'; ref: string; title: string; status: string; currency: string; payout?: number; pickup: string; dropoff: string; pickupPoint: Point | null; dropoffPoint: Point | null; distance?: number | null; pinVerified: boolean};
export type Summary = {todayPayoutMinor: number; recentPayoutMinor: number; todayDeliveredCount: number; deliveredCount: number};
export function point(value: unknown): Point | null {
  if (!value || typeof value !== 'object') return null;
  const p = value as Partial<Point>;
  return typeof p.latitude === 'number' && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 && typeof p.longitude === 'number' && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180 ? {latitude:p.latitude, longitude:p.longitude} : null;
}
export function place(value: unknown, fallback: string) {
  return value && typeof value === 'object' && 'label' in value && typeof value.label === 'string' ? value.label : fallback;
}
export function foodJob(f: Food): Job {return {id:f.id,kind:'food',ref:f.orderNumber,title:f.restaurant.name,status:f.status,currency:f.currency,payout:f.economics?.courierPayoutMinor,pickup:f.restaurant.name,dropoff:'Customer drop-off',pickupPoint:point(f.pickup),dropoffPoint:point(f.dropoff),distance:f.pickupDistanceMeters,pinVerified:Boolean(f.deliveryPinVerified)};}
export function parcelJob(p: Parcel): Job {return {id:p.id,kind:'parcel',ref:p.publicCode,title:'Parcel delivery',status:p.status,currency:p.currency,payout:p.economics?.courierPayoutMinor,pickup:place(p.pickup,'Pickup location'),dropoff:place(p.dropoff,'Delivery location'),pickupPoint:point(p.pickup),dropoffPoint:point(p.dropoff),distance:p.pickupDistanceMeters,pinVerified:false};}
export const human = (s: string) => s.toLowerCase().replace(/_/g,' ');
export const cash = (minor: number | undefined, currency='NGN') => minor === undefined || !Number.isFinite(minor) ? '—' : new Intl.NumberFormat('en-NG',{style:'currency',currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(minor/100);
export function navigation(p: Point | null) {return p ? `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}` : null;}
export function nextAction(job: Job): {status: string; label: string; codeLength?: number; foodPin?: boolean} | null {
  if (job.kind === 'food') {
    if(job.status==='READY')return {status:'PICKED_UP',label:'Confirm pickup'};
    if(job.status==='PICKED_UP')return {status:'ON_THE_WAY',label:'Start delivery'};
    if(job.status==='ON_THE_WAY')return job.pinVerified ? {status:'DELIVERED',label:'Complete delivery'} : {status:'',label:'Verify delivery PIN',codeLength:4,foodPin:true};
  } else {
    if(job.status==='ASSIGNED')return {status:'PICKED_UP',label:'Verify pickup',codeLength:6};
    if(job.status==='PICKED_UP')return {status:'IN_TRANSIT',label:'Start delivery'};
    if(job.status==='IN_TRANSIT')return {status:'DELIVERED',label:'Verify delivery',codeLength:6};
    if(job.status==='FAILED')return {status:'RETURNING',label:'Start return'};
    if(job.status==='RETURNING')return {status:'RETURNED',label:'Confirm returned'};
  }
  return null;
}
