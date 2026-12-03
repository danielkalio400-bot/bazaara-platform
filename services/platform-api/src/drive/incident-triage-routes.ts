import {driveIncidentPolicyRoutes,readIncidentPolicies} from './incident-policy-routes.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {AppError} from '../errors.js';
import {driveCommand} from './finance.js';
const base='/v1/admin/drive/support-triage';
const inputSchema=z.object({observedUpdatedAt:z.string().datetime(),templateId:z.string().uuid().optional(),priority:z.enum(['LOW','NORMAL','HIGH','URGENT']).optional(),responseDueAt:z.string().datetime().optional(),assignedToUserId:z.string().min(1).max(100),escalate:z.boolean(),reason:z.string().trim().min(10).max(800)}).strict().refine(v=>v.templateId?(!v.priority&&!v.responseDueAt):Boolean(v.priority&&v.responseDueAt),{message:'Choose an approved template or explicit priority and deadline.'});
export async function driveIncidentTriageRoutes(app:FastifyInstance){
 await driveIncidentPolicyRoutes(app);
 app.get(base,async(req,reply)=>{
  await requirePermission(req,'support.manage');reply.header('Cache-Control','private, no-store');
  const [cases,agents]=await Promise.all([db.supportCase.findMany({where:{channel:'DRIVE',region:env.REGION,status:{notIn:['RESOLVED','CLOSED']}},select:{id:true,subject:true,status:true,priority:true,slaDueAt:true,assignedToUserId:true,updatedAt:true,createdAt:true,context:true,driveRide:{select:{id:true,status:true,startedAt:true,pickupVerifiedAt:true,dropoffVerifiedAt:true}}},orderBy:[{slaDueAt:'asc'},{createdAt:'asc'}],take:200}),db.user.findMany({where:{status:'ACTIVE',roleAssignments:{some:{organizationId:null,role:{permissions:{some:{permission:{key:'support.manage'}}}}}}},select:{id:true,displayName:true},take:200})]);
  await db.auditLog.create({data:{actorUserId:(await requirePermission(req,'support.manage')).userId,action:'drive.support.triage.viewed',resourceType:'DriveSupportQueue',requestId:req.id,metadata:{region:env.REGION,count:cases.length}}});
  return {approvedTemplates:(await readIncidentPolicies()).templates.filter(row=>row.status==='APPROVED').map(({id,name})=>({id,name})),cases:cases.map(({context,driveRide,...row})=>{const c=context as {trigger?:unknown;dueAt?:unknown}|null;return {...row,trip:driveRide,automatedReview:c?.trigger==='ETA_PLUS_FIVE_MINUTES'?{trigger:'ETA_PLUS_FIVE_MINUTES',dueAt:typeof c.dueAt==='string'&&Number.isFinite(Date.parse(c.dueAt))?c.dueAt:null}:null,overdue:Boolean(row.slaDueAt&&row.slaDueAt<=new Date())};}),agents};
 });
 app.post(base+'/:id',async req=>{
  const actor=await requirePermission(req,'support.manage');await requirePermission(req,'admin.feature_flags');
  const {id}=z.object({id:z.string().min(1).max(100)}).parse(req.params),input=inputSchema.parse(req.body),key=z.string().min(8).max(120).parse(req.headers['idempotency-key']);
  return driveCommand({actorId:actor.userId,scope:'drive.support.triage:'+id,key,payload:input,execute:async tx=>{
   const row=await tx.supportCase.findFirst({where:{id,channel:'DRIVE',region:env.REGION},include:{driveRide:{select:{riderUserId:true,driverUserId:true}}}});
   if(!row||['RESOLVED','CLOSED'].includes(row.status)||row.updatedAt.toISOString()!==input.observedUpdatedAt)throw new AppError('CONFLICT','Refresh the open regional case before triage.',409);
   const parties=[row.userId,row.driveRide?.riderUserId,row.driveRide?.driverUserId];
   if(parties.includes(actor.userId)||parties.includes(input.assignedToUserId))throw new AppError('FORBIDDEN','An independent operator and investigator are required.',403);
   const agent=await tx.user.findFirst({where:{id:input.assignedToUserId,status:'ACTIVE',roleAssignments:{some:{organizationId:null,role:{permissions:{some:{permission:{key:'support.manage'}}}}}}},select:{id:true}});
   if(!agent)throw new AppError('BAD_REQUEST','Assign an active authorized support agent.',400);
   const policies=input.templateId?await readIncidentPolicies(tx):null,template=policies?.templates.find(row=>row.id===input.templateId&&row.status==='APPROVED');
   if(input.templateId&&!template)throw new AppError('CONFLICT','This template is unavailable or withdrawn. Reload policies.',409);
   const priority=template?.priority??input.priority!;
   const due=template?new Date(row.createdAt.getTime()+template.responseMinutes*60000):new Date(input.responseDueAt!);if(due<row.createdAt)throw new AppError('BAD_REQUEST','The deadline cannot precede the original report.',400);
   const changed=await tx.supportCase.update({where:{id},data:{priority,slaDueAt:due,assignedToUserId:agent.id,...(input.escalate?{status:'ESCALATED',escalationReason:input.reason}:{}),lastActivityAt:new Date()}});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.support.triaged',resourceType:'SupportCase',resourceId:id,requestId:req.id,metadata:{beforePriority:row.priority,priority,template:template?{id:template.id,policyVersion:policies!.version,responseMinutes:template.responseMinutes,policyReference:template.policyReference}:null,beforeDeadline:row.slaDueAt?.toISOString()??null,responseDueAt:due.toISOString(),assignedToUserId:agent.id,escalated:input.escalate,reason:input.reason}}});
   return {id,updatedAt:changed.updatedAt,status:changed.status};
  }});
 });
}
