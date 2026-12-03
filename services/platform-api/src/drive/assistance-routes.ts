import {randomUUID} from 'node:crypto';import {z} from 'zod';import type {FastifyInstance} from 'fastify';import {env} from '../config.js';import {requirePermission} from '../authorization.js';import {AppError} from '../errors.js';import {driveCommand} from './finance.js';import {ASSISTANCE_VERTICAL,assistancePolicy,assistanceContact,readAssistancePolicies,activeAssistance} from './assistance-policy.js';
const base='/v1/admin/drive/assistance-policies',version=z.number().int().nonnegative(),reason=z.string().trim().min(10).max(800);
const proposal=z.object({action:z.literal('PROPOSE'),version,name:z.string().trim().min(3).max(120),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),sourceUrl:z.string().max(500),contacts:z.array(assistanceContact.omit({id:true})).min(1).max(5),reason}).strict();
const decision=z.object({action:z.enum(['APPROVE','WITHDRAW']),version,policyId:z.string().uuid(),contactsVerified:z.boolean(),reason}).strict();
export async function driveAssistanceRoutes(app:FastifyInstance){
 // Approved service contact details are public; callers need neither a live trip
 // nor the chat service, and this endpoint exposes no customer/driver data.
 app.get('/v1/drive/assistance',async(req,reply)=>{const {role}=z.object({role:z.enum(['RIDER','DRIVER'])}).strict().parse(req.query);reply.header('Cache-Control','no-store');return {directory:await activeAssistance(role),confirmedAt:new Date().toISOString()};});
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');return {market:env.REGION,...await readAssistancePolicies()};});
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),input=z.union([proposal,decision]).parse(req.body);if(input.action!=='PROPOSE')await requirePermission(req,'admin.feature_flags');
  if(!['NG','GH'].includes(env.REGION))throw new AppError('CONFLICT','Configure the Nigeria or Ghana market before publishing assistance contacts.',409);
  return driveCommand({actorId:actor.userId,scope:'drive.assistance.policy',key:z.string().min(8).max(120).parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
   const config=await readAssistancePolicies(tx);if(config.version!==input.version)throw new AppError('CONFLICT','Reload the current regional assistance policy before deciding.',409);
   if(input.action==='PROPOSE'){
    if(config.policies.length>=100)throw new AppError('CONFLICT','Review the policy library before adding another version.',409);
    config.policies.push(assistancePolicy.parse({id:randomUUID(),name:input.name,startsAt:input.startsAt,endsAt:input.endsAt,sourceUrl:input.sourceUrl,contacts:input.contacts.map(c=>({...c,id:randomUUID()})),proposedBy:actor.userId,approvedBy:null,state:'DRAFT'}));
   }else{const policy=config.policies.find(p=>p.id===input.policyId);if(!policy)throw new AppError('NOT_FOUND','Regional assistance policy not found.',404);
    if(input.action==='APPROVE'){
     if(!input.contactsVerified||policy.proposedBy===actor.userId||policy.state!=='DRAFT')throw new AppError('FORBIDDEN','A separate authorized reviewer must verify contact ownership, coverage and availability.',403);
     if(Date.parse(policy.endsAt)<=Date.now()||config.policies.some(p=>p.id!==policy.id&&p.state==='APPROVED'&&Date.parse(p.startsAt)<Date.parse(policy.endsAt)&&Date.parse(p.endsAt)>Date.parse(policy.startsAt)))throw new AppError('CONFLICT','Approval cannot publish expired or overlapping contacts.',409);
     policy.state='APPROVED';policy.approvedBy=actor.userId;
    }else{if(policy.state==='WITHDRAWN')throw new AppError('CONFLICT','This publication was already withdrawn.',409);policy.state='WITHDRAWN';}
   }
   config.version++;await tx.regionalConfig.upsert({where:{region_vertical:{region:env.REGION,vertical:ASSISTANCE_VERTICAL}},create:{region:env.REGION,vertical:ASSISTANCE_VERTICAL,rules:config},update:{rules:config}});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.assistance.policy.'+input.action.toLowerCase(),resourceType:'DriveAssistancePolicy',requestId:req.id,metadata:{...input,market:env.REGION,newVersion:config.version}}});return {market:env.REGION,...config};
  }});
 });
}
