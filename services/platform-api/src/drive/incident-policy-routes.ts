import {randomUUID} from 'node:crypto';
import type {FastifyInstance} from 'fastify';
import type {Prisma} from '@bazaara/db';
import {db} from '@bazaara/db';import {z} from 'zod';
import {env} from '../config.js';import {requirePermission} from '../authorization.js';import {AppError} from '../errors.js';import {driveCommand} from './finance.js';
const vertical='DRIVE_SUPPORT_POLICIES',base='/v1/admin/drive/support-policies';
const template=z.object({id:z.string(),name:z.string(),priority:z.enum(['LOW','NORMAL','HIGH','URGENT']),responseMinutes:z.number().int().positive().max(43200),policyReference:z.string(),proposedBy:z.string(),approvedBy:z.string().nullable(),status:z.enum(['DRAFT','APPROVED','WITHDRAWN'])}).strict();
const record=z.object({version:z.number().int().nonnegative(),templates:z.array(template).max(100)}).strict();
export async function readIncidentPolicies(tx:Pick<Prisma.TransactionClient,'regionalConfig'>=db){const row=await tx.regionalConfig.findUnique({where:{region_vertical:{region:env.REGION,vertical}}});if(!row)return {version:0,templates:[]};const parsed=record.safeParse(row.rules);if(!parsed.success)throw new AppError('CONFIGURATION_REQUIRED','Incident response policies need an authorized configuration review.',503);return parsed.data;}
export async function driveIncidentPolicyRoutes(app:FastifyInstance){
 app.get(base,async(req,reply)=>{await requirePermission(req,'support.manage');reply.header('Cache-Control','private, no-store');return readIncidentPolicies();});
 app.post(base,async req=>{
 const actor=await requirePermission(req,'support.manage');const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('PROPOSE'),version:z.number().int().nonnegative(),name:z.string().trim().min(3).max(120),priority:z.enum(['LOW','NORMAL','HIGH','URGENT']),responseMinutes:z.number().int().min(1).max(43200),policyReference:z.string().trim().min(5).max(300),reason:z.string().trim().min(10).max(800)}).strict(),
 z.object({action:z.enum(['APPROVE','WITHDRAW']),version:z.number().int().nonnegative(),templateId:z.string().uuid(),reason:z.string().trim().min(10).max(800)}).strict()]).parse(req.body);
 if(input.action!=='PROPOSE')await requirePermission(req,'admin.feature_flags');
 const key=z.string().min(8).max(120).parse(req.headers['idempotency-key']);return driveCommand({actorId:actor.userId,scope:'drive.support.policy',key,payload:input,execute:async tx=>{
 const config=await readIncidentPolicies(tx);if(config.version!==input.version)throw new AppError('CONFLICT','Reload response policies before editing.',409);
 if(input.action==='PROPOSE'){if(config.templates.length>=100)throw new AppError('CONFLICT','Policy library capacity reached. Review existing versions.',409);config.templates.push({id:randomUUID(),name:input.name,priority:input.priority,responseMinutes:input.responseMinutes,policyReference:input.policyReference,proposedBy:actor.userId,approvedBy:null,status:'DRAFT'});}
 else{const row=config.templates.find(row=>row.id===input.templateId);if(!row)throw new AppError('NOT_FOUND','Policy template not found in this region.',404);if(input.action==='APPROVE'){if(row.status!=='DRAFT'||row.proposedBy===actor.userId)throw new AppError('FORBIDDEN','A separate authorized reviewer must approve a draft.',403);row.status='APPROVED';row.approvedBy=actor.userId;}else{if(row.status==='WITHDRAWN')throw new AppError('CONFLICT','Policy is already withdrawn.',409);row.status='WITHDRAWN';}}
 config.version++;await tx.regionalConfig.upsert({where:{region_vertical:{region:env.REGION,vertical}},create:{region:env.REGION,vertical,rules:config},update:{rules:config}});await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.support.policy.'+input.action.toLowerCase(),resourceType:'DriveSupportPolicy',metadata:{...input,region:env.REGION,newVersion:config.version}}});return config;
 }});
 });
}
