import {z} from 'zod';
import {DRIVE_COUNTRIES,VERIFICATION_KINDS,REVIEW_CHECKS} from '@bazaara/contracts';
const id=z.string().min(1).max(120).regex(/^[A-Za-z0-9:_-]+$/),country=z.string().refine(c=>DRIVE_COUNTRIES.some(v=>v.code===c),'Choose a listed country.');
export const vehicleSelectionSchema=z.object({makeId:id,modelId:id,year:z.number().int().min(1900).max(new Date().getFullYear()+1),market:z.string().regex(/^[A-Z]{2}(?:-[A-Z0-9]{1,5})?$/),catalogId:id.nullable(),paintId:id.nullable(),registrationCountry:country,plateType:z.enum(['STANDARD','OTHER']),plateJurisdiction:z.string().trim().min(1).max(60),plateNumber:z.string().min(1).max(16),rideClass:z.enum(['GO','COMFORT','XL','PREMIUM','TRAVELLERS']),capacity:z.union([z.literal(4),z.literal(6),z.literal(8)])}).strict();
export const revision=z.object({version:z.number().int().min(0)}).strict();
export const operatingAreaSchema = z.object({
  label: z.string().trim().min(3).max(240),
  coordinates: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).strict().nullable(),
}).strict();
export const profileDraftSchema = revision.extend({ operatingArea: operatingAreaSchema });
export const draftSchema=revision.extend({vehicle:vehicleSelectionSchema,identityType:z.enum(['PASSPORT','NATIONAL_ID','RESIDENCE_PERMIT','DRIVERS_LICENSE']),identityCountry:country}).strict();
export const evidenceSchema=revision.extend({kind:z.enum(VERIFICATION_KINDS),uploadId:z.string().uuid(),contentType:z.enum(['image/jpeg','image/png','image/webp','application/pdf']),data:z.string().min(4).max(5600000),expiresAt:z.string().datetime().nullable().optional(),capturedAt:z.string().datetime().nullable().optional(),challengeId:z.string().uuid().nullable().optional()}).strict();
export const evidenceReviewSchema = revision.extend({
  decision: z.enum(['VERIFIED', 'UPDATE_REQUIRED', 'REJECTED']),
  expiresAt: z.string().datetime().nullable().optional(),
  note: z.string().trim().min(10).max(500),
}).strict();
export const reviewSchema=revision.extend({decision:z.enum(['APPROVED','NEEDS_CHANGES','REJECTED']),note:z.string().trim().max(1000),checks:z.record(z.string(),z.boolean()),verifiedPassengerSeats:z.number().int().min(1).max(29).optional()}).strict().superRefine((v,c)=>{if(v.decision==='APPROVED'&&REVIEW_CHECKS.some(([k])=>v.checks[k]!==true))c.addIssue({code:'custom',message:'Complete every comparison check.'});if(v.decision!=='APPROVED'&&v.note.length<10)c.addIssue({code:'custom',message:'Explain the changes needed in at least 10 characters.'});});
export const isPose=(kind:string)=>kind.startsWith('SELFIE_');
export const editable=(status:string)=>['DRAFT','NEEDS_CHANGES','CATALOG_REVIEW','REJECTED'].includes(status);
export function validEvidenceBytes(b:Buffer,type:string){if(b.length<16||b.length>4*1024*1024)return false;if(type==='application/pdf')return b.subarray(0,5).toString('ascii')==='%PDF-';if(type==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255;if(type==='image/png')return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));return type==='image/webp'&&b.subarray(0,4).toString('ascii')==='RIFF'&&b.subarray(8,12).toString('ascii')==='WEBP';}
export function poseIssue(row:{consentedAt:Date|null;challengeId:string|null;challengeOrder:string[];challengeExpiresAt:Date|null;evidence:{kind:string}[]},input:{kind:string;challengeId?:string|null;capturedAt?:string|null},now=Date.now()){const next=row.challengeOrder.find(k=>!row.evidence.some(e=>e.kind===k)),at=input.capturedAt?Date.parse(input.capturedAt):NaN;return !row.consentedAt||!row.challengeId||input.challengeId!==row.challengeId||!row.challengeExpiresAt||row.challengeExpiresAt.getTime()<=now||next!==input.kind||!Number.isFinite(at)||at<row.challengeExpiresAt.getTime()-15*60000||at>now+60000?'Start a new camera sequence and capture each requested pose in order.':null;}
