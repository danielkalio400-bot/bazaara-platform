import {z} from 'zod';
export const RIDER_PLUS_TERMS='drive-rider-plus-v1';
export const riderPlusConfig=z.object({
 monthlyPriceMinor:z.number().int().min(100).max(10_000_000),
 yearlyPriceMinor:z.number().int().min(100).max(100_000_000),
 introMonthlyPriceMinor:z.number().int().min(100).max(10_000_000),
 introMonths:z.number().int().min(0).max(12),
 introYearlyPriceMinor:z.number().int().min(100).max(100_000_000),
 trialAvailable:z.boolean(),cashbackBps:z.number().int().min(0).max(3000),
 premiumCashbackBps:z.number().int().min(0).max(3000),
 monthlyCashbackCapMinor:z.number().int().min(100).max(10_000_000),
 monthlyCancellations:z.number().int().min(0).max(10),priorityMatching:z.boolean(),
}).strict().refine(c=>c.introMonthlyPriceMinor<=c.monthlyPriceMinor&&c.introYearlyPriceMinor<=c.yearlyPriceMinor&&c.premiumCashbackBps>=c.cashbackBps,'Check introductory prices and cashback rates.');
export type RiderPlusConfig=z.infer<typeof riderPlusConfig>;
// These are editable reference terms. New installations do not sell a plan
// until Operations publishes its price, benefit limits and funded budget.
export const RIDER_PLUS_DRAFT:RiderPlusConfig={monthlyPriceMinor:219900,yearlyPriceMinor:2199900,introMonthlyPriceMinor:89900,introMonths:6,introYearlyPriceMinor:899900,trialAvailable:true,cashbackBps:500,premiumCashbackBps:1000,monthlyCashbackCapMinor:500000,monthlyCancellations:3,priorityMatching:true};
export const riderPlusPublish=z.object({version:z.number().int().nonnegative(),enabled:z.boolean(),confirm:z.literal(true),config:riderPlusConfig}).strict();
export const riderPlusPurchase=z.object({period:z.enum(['TRIAL','MONTHLY','YEARLY']),catalogVersion:z.number().int().positive(),priceMinor:z.number().int().nonnegative().max(100_000_000),accept:z.literal(true),termsVersion:z.literal(RIDER_PLUS_TERMS),manualRenewal:z.literal(true)}).strict();
export function billingMonths(date:Date,count:number){const value=new Date(date),day=value.getUTCDate();value.setUTCDate(1);value.setUTCMonth(value.getUTCMonth()+count);const last=new Date(Date.UTC(value.getUTCFullYear(),value.getUTCMonth()+1,0)).getUTCDate();value.setUTCDate(Math.min(day,last));return value;}
export function riderPlusPrice(c:RiderPlusConfig,period:'TRIAL'|'MONTHLY'|'YEARLY',monthlyPayments:number,yearlyPayments:number){return period==='TRIAL'?0:period==='MONTHLY'?(monthlyPayments<c.introMonths?c.introMonthlyPriceMinor:c.monthlyPriceMinor):(yearlyPayments===0?c.introYearlyPriceMinor:c.yearlyPriceMinor);}
export function riderPlusCashback(fare:bigint,rate:number,remaining:bigint){if(fare<0n||remaining<0n||!Number.isInteger(rate)||rate<0||rate>3000)throw Error('Invalid rider cashback terms.');const amount=fare*BigInt(rate)/10000n;return amount<remaining?amount:remaining;}
