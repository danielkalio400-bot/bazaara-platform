import type {Prisma} from '@bazaara/db';
import {db} from '@bazaara/db';import {z} from 'zod';
import {env} from '../config.js';import {AppError} from '../errors.js';
export const DUTY_VERTICAL='DRIVE_DUTY_POLICIES';
export const dutyPolicy=z.object({id:z.string().uuid(),name:z.string(),jurisdiction:z.string(),maxDutyMinutes:z.number().int().min(1).max(10080),warningMinutes:z.number().int().min(1).max(10079),minimumBreakMinutes:z.number().int().min(1).max(10080),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),policyReference:z.string(),proposedBy:z.string(),approvedBy:z.string().nullable(),state:z.enum(['DRAFT','APPROVED','WITHDRAWN'])}).strict().refine(p=>p.warningMinutes<p.maxDutyMinutes&&Date.parse(p.startsAt)<Date.parse(p.endsAt));
export type DutyPolicy=z.infer<typeof dutyPolicy>;
const config=z.object({version:z.number().int().nonnegative(),policies:z.array(dutyPolicy).max(100)}).strict();
export async function readDutyPolicies(store:Pick<Prisma.TransactionClient,'regionalConfig'>=db){
 const row=await store.regionalConfig.findUnique({where:{region_vertical:{region:env.REGION,vertical:DUTY_VERTICAL}}});if(!row)return{version:0,policies:[] as DutyPolicy[]};
 const parsed=config.safeParse(row.rules);if(!parsed.success)throw new AppError('CONFIGURATION_REQUIRED','Driver duty policies require an authorized configuration review.',503);return parsed.data;
}
export async function activeDutyPolicy(store:Pick<Prisma.TransactionClient,'regionalConfig'>,now:Date){
 const current=(await readDutyPolicies(store)).policies.filter(p=>p.state==='APPROVED'&&p.approvedBy&&Date.parse(p.startsAt)<=+now&&Date.parse(p.endsAt)>+now);
 if(current.length>1)throw new AppError('CONFIGURATION_REQUIRED','Overlapping driver duty policies require an authorized review.',503);return current[0]??null;
}
