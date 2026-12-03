import {z} from 'zod';
export const PLUS_PRICE_MINOR=5_000_000n;
export const BASIC_COMMISSION_BPS=1500;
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
export function commissionRate(subscription:{startsAt:Date;endsAt:Date}|null|undefined,now=new Date()){return subscription&&subscription.startsAt<=now&&subscription.endsAt>now?0:BASIC_COMMISSION_BPS;}
export function splitEntitlement(amount:bigint,rate:number){
 if(![0,BASIC_COMMISSION_BPS].includes(rate)||amount<=0n)throw Error('Invalid Drive commission snapshot.');
 const commission=(amount*BigInt(rate)+5000n)/10000n;return{commission,driver:amount-commission};
}
export function spendMonth(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit'}).format(now);}
