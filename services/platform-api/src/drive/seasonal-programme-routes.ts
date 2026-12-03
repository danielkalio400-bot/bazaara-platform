import type {FastifyInstance} from 'fastify';import {z} from 'zod';import {db} from '@bazaara/db';
import {requirePermission} from '../authorization.js';import {AppError} from '../errors.js';import {driveCommand} from './finance.js';
import {programmeConfig,resolveDriveSeason} from './seasonal-engine.js';
import {programmeDate,type SeasonalProgramme} from '@bazaara/contracts';
const market=z.enum(['NG','GH']),base='/v1/admin/drive/seasonal/programme';
export async function seasonalProgrammeRoutes(app:FastifyInstance){
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');const input=z.object({market,year:z.coerce.number().int().min(2000).max(9998)}).strict().parse(req.query);const latest=await db.driveSeasonalProgramme.findFirst({where:{market:input.market},orderBy:{version:'desc'}});return{programme:latest,runtime:await db.driveSeasonalRuntime.findUnique({where:{market:input.market}}),active:await resolveDriveSeason(input.market),preview:latest?.events.map(event=>({event,localDate:programmeDate(event as SeasonalProgramme['events'][number],latest as unknown as SeasonalProgramme,input.year)}))??[]};});
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');const input=z.object({market,version:z.number().int().nonnegative(),action:z.enum(['PROPOSE','APPROVE','WITHDRAW']),reason:z.string().trim().min(10).max(500),reviewed:z.boolean().optional(),config:programmeConfig.optional()}).strict().parse(req.body);
  if(input.action!=='PROPOSE')await requirePermission(req,'admin.feature_flags');
  return driveCommand({actorId:actor.userId,scope:'drive.seasonal.programme:'+input.market,key:z.string().uuid().parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
   const old=await tx.driveSeasonalProgramme.findFirst({where:{market:input.market},orderBy:{version:'desc'}});
   if((old?.version??0)!==input.version)throw new AppError('CONFLICT','Refresh the programme before deciding.',409);
   if(input.action==='PROPOSE'&&!input.config)throw new AppError('BAD_REQUEST','Review all programme settings before proposing.',400);
   if(input.action==='APPROVE'&&!input.reviewed)throw new AppError('BAD_REQUEST','Confirm the regional calendar and artwork review.',400);
   if(input.action==='APPROVE'&&(old?.state!=='DRAFT'||old.authoredBy===actor.userId))throw new AppError('CONFLICT','A different authorized reviewer must approve the draft.',409);
   if(input.action==='WITHDRAW'&&!old)throw new AppError('CONFLICT','No programme to withdraw.',409);
   if(input.action!=='PROPOSE'&&input.config)throw new AppError('BAD_REQUEST','A decision cannot change a reviewed draft.',400);
   const config=input.config??programmeConfig.parse({startsYear:old!.startsYear,priorities:old!.priorities,events:old!.events,mothersDayRule:old!.mothersDayRule,artVersion:old!.artVersion,rulesVersion:old!.rulesVersion});
   const row=await tx.driveSeasonalProgramme.create({data:{...config,market:input.market,version:input.version+1,state:input.action==='PROPOSE'?'DRAFT':input.action==='APPROVE'?'APPROVED':'WITHDRAWN',authoredBy:input.action==='PROPOSE'?actor.userId:old!.authoredBy,decidedBy:input.action==='PROPOSE'?null:actor.userId}});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.seasonal.programme.'+input.action.toLowerCase(),resourceType:'DriveSeasonalProgramme',resourceId:input.market,requestId:req.id,metadata:{reason:input.reason,before:input.version,after:row.version,artVersion:row.artVersion,rulesVersion:row.rulesVersion}}});return{programme:row};
  }});
 });
}
