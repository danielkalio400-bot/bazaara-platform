import {z} from 'zod';
export const PLUS_PRICE_MINOR=5_000_000n;
export const BASIC_COMMISSION_BPS=2500;
// Prices are proposals for review. They are never used to debit a Wallet.
export const driverPlanCatalogue = {
 version: 'drive-driver-2026-12-06',
 currency: 'NGN',
 purchaseEnabled: process.env.DRIVE_DRIVER_PLAN_PURCHASE_ENABLED === 'true',
 standardCommissionBps: BASIC_COMMISSION_BPS,
 proposals: [
  {name:'Plus',commissionBps:500,pricesMinor:{Daily:300000,Weekly:1800000,Monthly:6500000,Yearly:70000000}},
  {name:'Premium',commissionBps:0,pricesMinor:{Daily:500000,Weekly:3000000,Monthly:11000000,Yearly:120000000}},
 ],
} as const;
export const FAMILY_TERMS='drive-family-wallet-v1';
export const id=z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const phone=z.string().regex(/^\+[1-9]\d{7,14}$/,'Use an international phone number.');
export const familyCreate=z.object({name:z.string().trim().min(1).max(80),consent:z.literal(true),termsVersion:z.literal(FAMILY_TERMS)}).strict();
export const familyInvite=z.object({name:z.string().trim().min(1).max(80),phone,monthlyLimitMinor:z.number().int().min(10000).max(100_000_000)}).strict();
export const familyDecision=z.object({accept:z.boolean(),consent:z.boolean().optional()}).strict().refine(value=>!value.accept||value.consent===true,'Accept the shared-payment and trip-visibility terms before joining.');
export const promotionCode=z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/).transform(value=>value.toUpperCase());
export const promotionCreate=z.object({code:promotionCode,title:z.string().trim().min(3).max(100),cashbackMinor:z.number().int().min(100).max(1_000_000),minimumFareMinor:z.number().int().min(100).max(100_000_000),startsAt:z.string().datetime(),endsAt:z.string().datetime(),maximumUses:z.number().int().min(1).max(100000)}).strict().refine(value=>new Date(value.endsAt)>new Date(value.startsAt)&&value.cashbackMinor<=value.minimumFareMinor,'Check the offer dates and minimum fare.');
export const selfieSubmit=z.object({uploadId:z.string().uuid(),version:z.number().int().nonnegative(),contentType:z.enum(['image/jpeg','image/png','image/webp']),data:z.string().min(4).max(5_600_000).regex(/^[A-Za-z0-9+/]*={0,2}$/),consent:z.literal(true),capturedAt:z.string().datetime()}).strict();
export const photoReview=z.object({version:z.number().int().nonnegative(),decision:z.enum(['APPROVED','REJECTED']),reason:z.string().trim().min(3).max(500)}).strict();
export function nextBillingMonth(start:Date){
 const result=new Date(start),day=result.getUTCDate();result.setUTCDate(1);result.setUTCMonth(result.getUTCMonth()+1);
 const last=new Date(Date.UTC(result.getUTCFullYear(),result.getUTCMonth()+1,0)).getUTCDate();result.setUTCDate(Math.min(day,last));return result;
}
export function commissionRate(subscription:{startsAt:Date;endsAt:Date;commissionBps?:number}|null|undefined,now=new Date()){return subscription&&subscription.startsAt<=now&&subscription.endsAt>now?subscription.commissionBps??0:BASIC_COMMISSION_BPS;}
export function splitEntitlement(amount:bigint,rate:number){
 if(![0,500,1500,BASIC_COMMISSION_BPS].includes(rate)||amount<=0n)throw Error('Invalid Drive commission snapshot.');
 const commission=(amount*BigInt(rate)+5000n)/10000n;return{commission,driver:amount-commission};
}
export function spendMonth(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit'}).format(now);}


export const driverPlanSelection=z.object({
 plan:z.enum(['Plus','Premium']),
 period:z.enum(['Daily','Weekly','Monthly','Yearly']),
}).strict();

export function driverPlanQuote(selection:z.infer<typeof driverPlanSelection>,startsAt:Date){
 const plan=driverPlanCatalogue.proposals.find(item=>item.name===selection.plan)!;
 const endsAt=new Date(startsAt);
 if(selection.period==='Daily')endsAt.setUTCDate(endsAt.getUTCDate()+1);
 if(selection.period==='Weekly')endsAt.setUTCDate(endsAt.getUTCDate()+7);
 if(selection.period==='Monthly')endsAt.setTime(+nextBillingMonth(startsAt));
 if(selection.period==='Yearly'){
  const month=endsAt.getUTCMonth();
  endsAt.setUTCFullYear(endsAt.getUTCFullYear()+1);
  if(endsAt.getUTCMonth()!==month)endsAt.setUTCDate(0);
 }
 return {...selection,startsAt:startsAt.toISOString(),endsAt:endsAt.toISOString(),priceMinor:plan.pricesMinor[selection.period],commissionBps:plan.commissionBps,currency:driverPlanCatalogue.currency};
}
