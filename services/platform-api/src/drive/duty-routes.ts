import {randomUUID} from 'node:crypto';import type {FastifyInstance} from 'fastify';import {db} from '@bazaara/db';import {z} from 'zod';
import {env} from '../config.js';import {requireAuth} from '../auth.js';import {requirePermission} from '../authorization.js';import {requireDriveDriverScope} from './access.js';import {AppError} from '../errors.js';import {TERMINAL} from './domain.js';import {driveCommand} from './finance.js';import {driveTransaction} from './transactions.js';
import {DUTY_VERTICAL,dutyPolicy,readDutyPolicies,activeDutyPolicy} from './duty-policy.js';import {dutyStatus} from './duty-status.js';import {readDriverDuty,requestDriverBreak} from './duty-service.js';
const base='/v1/admin/drive/duty-policies',reason=z.string().trim().min(10).max(800),version=z.number().int().nonnegative(),key=(headers:Record<string,unknown>)=>z.string().min(8).max(120).parse(headers['idempotency-key']);
const propose=z.object({action:z.literal('PROPOSE'),version,name:z.string().trim().min(3).max(120),jurisdiction:z.string().trim().min(3).max(200),maxDutyMinutes:z.number().int().min(1).max(10080),warningMinutes:z.number().int().min(1).max(10079),minimumBreakMinutes:z.number().int().min(1).max(10080),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),policyReference:z.string().trim().min(5).max(400),reason}).strict().refine(p=>p.warningMinutes<p.maxDutyMinutes&&Date.parse(p.startsAt)<Date.parse(p.endsAt));
const decide=z.object({action:z.enum(['APPROVE','WITHDRAW']),version,policyId:z.string().uuid(),legalValidated:z.boolean(),reason}).strict();
export async function driveDutyRoutes(app:FastifyInstance){
 app.get('/v1/drive/driver/duty/status',async(req,reply)=>{const auth=await requireAuth(req);requireDriveDriverScope(auth);reply.header('Cache-Control','private, no-store');return driveTransaction(tx=>readDriverDuty(auth.userId,tx));});
 app.post('/v1/drive/driver/duty/break',async req=>{
  const auth=await requireAuth(req);requireDriveDriverScope(auth);const input=z.object({confirm:z.literal(true)}).strict().parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.driver.duty.break',key:key(req.headers),payload:input,execute:async tx=>{
   if(!await tx.driveDriverProfile.findUnique({where:{userId:auth.userId}}))throw new AppError('NOT_FOUND','Driver profile not found.',404);
   const active=await tx.driveRide.count({where:{driverUserId:auth.userId,status:{notIn:TERMINAL}}});const result=await requestDriverBreak(tx,auth.userId,active>0);
   await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.driver.duty.break_requested',resourceType:'DriveDriverDuty',resourceId:auth.userId,requestId:req.id,metadata:{market:env.REGION,afterActiveTrip:active>0,noPenalty:true,noMedicalAssessment:true}}});return result;
  }});
 });
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');return readDutyPolicies();});
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');const input=z.union([propose,decide]).parse(req.body);if(input.action!=='PROPOSE')await requirePermission(req,'admin.feature_flags');
  return driveCommand({actorId:actor.userId,scope:'drive.driver.duty.policy',key:key(req.headers),payload:input,execute:async tx=>{
   if(!['NG','GH'].includes(env.REGION))throw new AppError('CONFLICT','Duty policy publication is supported only for configured Nigeria and Ghana markets.',409);
   const config=await readDutyPolicies(tx);if(config.version!==input.version)throw new AppError('CONFLICT','Reload the current regional duty policies.',409);
   if(input.action==='PROPOSE'){
    if(config.policies.length>=100)throw new AppError('CONFLICT','Review the existing duty policy library before adding another version.',409);
    config.policies.push(dutyPolicy.parse({id:randomUUID(),name:input.name,jurisdiction:input.jurisdiction,maxDutyMinutes:input.maxDutyMinutes,warningMinutes:input.warningMinutes,minimumBreakMinutes:input.minimumBreakMinutes,startsAt:input.startsAt,endsAt:input.endsAt,policyReference:input.policyReference,proposedBy:actor.userId,approvedBy:null,state:'DRAFT'}));
   }else{
    const policy=config.policies.find(p=>p.id===input.policyId);if(!policy)throw new AppError('NOT_FOUND','Regional duty policy not found.',404);
    if(input.action==='APPROVE'){
     if(!input.legalValidated||policy.proposedBy===actor.userId||policy.state!=='DRAFT')throw new AppError('FORBIDDEN','A separate authorized reviewer must validate the jurisdiction policy before approval.',403);
     if(Date.parse(policy.endsAt)<=Date.now()||config.policies.some(p=>p.id!==policy.id&&p.state==='APPROVED'&&Date.parse(p.startsAt)<Date.parse(policy.endsAt)&&Date.parse(p.endsAt)>Date.parse(policy.startsAt)))throw new AppError('CONFLICT','Approval cannot publish an expired or overlapping duty policy.',409);
     policy.state='APPROVED';policy.approvedBy=actor.userId;
    }else{if(policy.state==='WITHDRAWN')throw new AppError('CONFLICT','Policy is already withdrawn.',409);policy.state='WITHDRAWN';}
   }
   config.version++;await tx.regionalConfig.upsert({where:{region_vertical:{region:env.REGION,vertical:DUTY_VERTICAL}},create:{region:env.REGION,vertical:DUTY_VERTICAL,rules:config},update:{rules:config}});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.driver.duty.policy.'+input.action.toLowerCase(),resourceType:'DriveDutyPolicy',requestId:req.id,metadata:{...input,market:env.REGION,newVersion:config.version}}});return config;
  }});
 });
 app.get('/v1/admin/drive/duty/trends',async(req,reply)=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),{days}=z.object({days:z.coerce.number().int().min(1).max(31).default(7)}).strict().parse(req.query);reply.header('Cache-Control','private, no-store');
  const zone=env.REGION==='NG'?'Africa/Lagos':env.REGION==='GH'?'Africa/Accra':'UTC',until=new Date(),since=new Date(+until-days*86400000);
  return driveTransaction(async tx=>{const actions=await tx.$queryRaw<{day:string;type:string;events:number}[]>`SELECT to_char(timezone(${zone},timezone('UTC',"createdAt")), 'YYYY-MM-DD') AS day, type, count(*)::int AS events FROM "DriveDriverDutyEvent" WHERE market=${env.REGION} AND "createdAt">=${since} AND "createdAt"<=${until} GROUP BY 1,2 ORDER BY 1 DESC,2`;await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.driver.duty.trends_read',resourceType:'DriveDriverDutyEvent',requestId:req.id,metadata:{market:env.REGION,days}}});return{market:env.REGION,timeZone:zone,since:since.toISOString(),until:until.toISOString(),days,actions,scope:'Aggregate server-recorded duty actions in a rolling reporting window. No location history, medical diagnosis, driver score or automatic discipline.'};});
 });
 app.get('/v1/admin/drive/duty',async(req,reply)=>{
  const actor=await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');
  return driveTransaction(async tx=>{const now=new Date(),[policy,states]=await Promise.all([activeDutyPolicy(tx,now),tx.driveDriverDuty.findMany({where:{market:env.REGION},orderBy:[{observedAt:'desc'},{id:'desc'}],take:200})]);const people=await tx.user.findMany({where:{id:{in:states.map(s=>s.userId)}},select:{id:true,displayName:true}});const names=new Map(people.map(p=>[p.id,p.displayName]));await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.driver.duty.queue_read',resourceType:'DriveDriverDuty',requestId:req.id,metadata:{market:env.REGION,count:states.length}}});return{market:env.REGION,drivers:states.map(state=>({userId:state.userId,name:names.get(state.userId)??'Driver',observedAt:state.observedAt,version:state.version,...dutyStatus(state,policy,now)})),scope:'Server-observed online duty only. No location history or medical fatigue diagnosis. Latest 200 observations.'};});
 });
}
