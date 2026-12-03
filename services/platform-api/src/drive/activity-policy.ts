import {z} from 'zod';
export const activityQuery=z.object({role:z.enum(['RIDER','DRIVER']).default('RIDER'),limit:z.coerce.number().int().min(1).max(50).default(20),status:z.enum(['ALL','COMPLETED','CANCELLED','ACTIVE']).default('ALL'),purpose:z.enum(['ALL','PERSONAL','WORK']).default('ALL'),from:z.string().datetime({offset:true}).optional(),to:z.string().datetime({offset:true}).optional(),cursor:z.string().max(1000).optional()}).strict().refine(q=>!q.from||!q.to||+new Date(q.from)<+new Date(q.to),{message:'End date must be after the start date.'});
const cursorSchema=z.object({at:z.string().datetime(),id:z.string().min(1).max(120)}).strict();
export function readActivityCursor(raw?:string){if(!raw)return null;try{return cursorSchema.parse(JSON.parse(Buffer.from(raw,'base64url').toString('utf8')));}catch{throw new Error('Invalid activity cursor');}}
export function activityCursor(row:{createdAt:Date;id:string}){return Buffer.from(JSON.stringify({at:row.createdAt.toISOString(),id:row.id})).toString('base64url');}
function minor(value:unknown):number|null{if(typeof value!=='number'&&typeof value!=='string'&&typeof value!=='bigint')return null;if(typeof value==='string'&&!/^\d+$/.test(value))return null;const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;}
// Do not substitute the quote for a cancellation charge or an unconfirmed settlement.
export function activityAmounts(ride:{status:string;fareFundingStatus:string;waitingChargedMinor:bigint;driverEarningsMinor:bigint},hold:{status:string;amountMinor:bigint;settlement:unknown}|null){
 const settlement=hold?.settlement&&typeof hold.settlement==='object'&&!Array.isArray(hold.settlement)?hold.settlement as Record<string,unknown>:{};
 const completed=ride.status==='COMPLETED'&&hold?.status==='SETTLED';
 const chargedMinor=completed?minor(hold.amountMinor+ride.waitingChargedMinor):ride.status==='CANCELLED'?(hold?.status==='RELEASED'?minor(settlement.chargeMinor):ride.fareFundingStatus==='UNFUNDED'?0:null):null;
 return{chargedMinor,returnedMinor:ride.status==='CANCELLED'&&hold?.status==='RELEASED'?minor(settlement.returnedMinor):null,driverEarningsMinor:completed?minor(settlement.driverPayoutMinor)??minor(ride.driverEarningsMinor):null,settled:chargedMinor!==null};
}
