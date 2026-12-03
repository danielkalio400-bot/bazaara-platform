import {z} from 'zod';

export const supportIssues = {
 rides:['booking','lost-item','route','vehicle','no-show','suggestion','other'],
 wallet:['unknown-charge','higher-fare','duplicate-charge','refund','payment','withdrawal','other'],
 account:['suspicious','blocked','verification','personal-data','delete','marketing','other'],
 safety:['unsafe-driving','accident','threats','inappropriate','discrimination','other'],
 app:['crash','notifications','map','accessibility','other'],
 other:['other'],
} as const;
export const drivingIssues=['speeding','distracted','intoxicated','aggressive','drowsy','lane-change','traffic-signals','other'] as const;
export const topicSchema=z.enum(['rides','wallet','account','safety','app','other']);
export const supportCreateSchema=z.object({
 role:z.enum(['RIDER','DRIVER']).default('RIDER'),topic:topicSchema.default('other'),
 issue:z.string().max(80).default('other'),subissue:z.enum(drivingIssues).optional(),
 subject:z.string().trim().min(3).max(160),description:z.string().trim().min(10).max(4000),
 rideId:z.string().min(1).max(100).optional(),ledgerTransactionId:z.string().min(1).max(100).optional(),
 articleId:z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),attachmentIds:z.array(z.string().regex(/^[a-zA-Z0-9-]{1,100}$/)).max(3).default([]),
}).strict().superRefine((input,ctx)=>{
 if(!(supportIssues[input.topic] as readonly string[]).includes(input.issue))ctx.addIssue({code:'custom',path:['issue'],message:'Choose an issue in this topic.'});
 if(input.subissue&&!(input.topic==='safety'&&input.issue==='unsafe-driving'))ctx.addIssue({code:'custom',path:['subissue'],message:'Choose an unsafe driving issue first.'});
 if(new Set(input.attachmentIds).size!==input.attachmentIds.length)ctx.addIssue({code:'custom',path:['attachmentIds'],message:'Duplicate attachment.'});
});
export const supportMessageSchema=z.object({body:z.string().trim().min(1).max(4000),attachmentIds:z.array(z.string().regex(/^[a-zA-Z0-9-]{1,100}$/)).max(3).default([])}).strict();
export const SUPPORT_IMAGE_LIMIT=4*1024*1024;
export const supportUploadSchema=z.object({uploadId:z.string().uuid(),name:z.string().trim().min(1).max(120),contentType:z.enum(['image/jpeg','image/png','image/webp']),data:z.string().min(4).max(Math.ceil(SUPPORT_IMAGE_LIMIT/3)*4).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)}).strict();
export const attachmentPath=(id:string)=>'/v1/drive/support/attachments/'+id;
export function attachmentIds(value:unknown):string[]{return Array.isArray(value)?value.flatMap(url=>typeof url==='string'&&/^\/v1\/drive\/support\/attachments\/[a-zA-Z0-9-]{1,100}$/.test(url)?[url.split('/').at(-1)!]:[]):[];}
export function imageSignature(bytes:Uint8Array,type:string){
 if(type==='image/jpeg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(type==='image/png')return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(type==='image/webp')return bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 return false;
}

export function supportIncidentCategory(topic:string,issue:string):string|null{
 if(topic==='safety')return ['threats','inappropriate','discrimination'].includes(issue)?'HARASSMENT':'SAFETY';
 if(topic==='wallet')return 'PAYMENT';
 if(topic==='rides')return issue==='route'?'ROUTE':issue==='no-show'?'NO_SHOW':issue==='booking'?'LOCATION':'OTHER';
 return null;
}
