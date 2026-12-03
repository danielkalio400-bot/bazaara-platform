import {campaignAreaMatches,campaignPointSchema} from './campaign-audience.js';
import {readServiceAreas} from './service-areas.js';
import {driveCampaignDestinationRoutes} from './campaign-destination-routes.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {AppError} from '../errors.js';
import {driveCommand} from './finance.js';
import {driveCampaignInput,campaignLanguageMatches,campaignQuietUntil,campaignPolicyPublishable} from './campaign-policy.js';
import {settingsSchema} from './settings.js';
import {DRIVE_SEASONAL_ART_VERSION} from '@bazaara/contracts';
import {TERMINAL} from './domain.js';

const base='/v1/admin/drive/campaigns';
export async function driveCampaignRoutes(app:FastifyInstance) {
 await driveCampaignDestinationRoutes(app);
 app.get(base+'/:id/preview',async(req,reply)=>{
  await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');
  const {id}=z.object({id:z.string().min(1).max(120)}).parse(req.params);
  const campaign=await db.driveCampaign.findUnique({where:{id}});if(!campaign)throw new AppError('NOT_FOUND','Campaign not found.',404);
  const deliveries=await db.notificationDelivery.groupBy({by:['channel','status'],where:{notification:{resourceType:'DriveCampaign',resourceId:id}},_count:{_all:true}});
  return {campaign,deliveries,installedArtworkVersion:DRIVE_SEASONAL_ART_VERSION,acceptsNewBookings:false,previewOnly:true};
 });
 app.get(base,async req=>{
  await requirePermission(req,'operations.mobility.manage');
  const market=z.enum(['NG','GH']).parse((req.query as {market?:string}).market??env.REGION);
  return {campaigns:await db.driveCampaign.findMany({where:{market},orderBy:{createdAt:'desc'},take:200,include:{_count:{select:{deliveries:true}}}})};
 });
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');
  const input=driveCampaignInput.parse(req.body);

  if(input.deliveryPolicy?.serviceAreaIds.length){const areas=await readServiceAreas(db,input.market);if(input.deliveryPolicy.serviceAreaIds.some(id=>!areas?.some(area=>area.id===id&&area.enabled)))throw new AppError('BAD_REQUEST','Choose enabled and reviewed regional service areas.',400);}
  if(input.kind==='GAME'&&input.market!=='NG')throw new AppError('BAD_REQUEST','The pool programme is Nigeria-only.',400);
  return driveCommand({actorId:actor.userId,scope:'drive.campaign.draft',key:z.string().min(8).max(120).parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
   const campaign=await tx.driveCampaign.create({data:{...input,startsAt:new Date(input.startsAt),endsAt:new Date(input.endsAt),authoredBy:actor.userId}});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.campaign.draft',resourceType:'DriveCampaign',resourceId:campaign.id,requestId:req.id,metadata:{market:input.market,kind:input.kind,reason:input.reason}}});
   return {id:campaign.id,version:campaign.version};
  }});
 });
 app.post(base+'/:id/decision',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');
  await requirePermission(req,'admin.feature_flags');
  const id=z.object({id:z.string().max(100)}).parse(req.params).id;
  const input=z.object({version:z.number().int().positive(),decision:z.enum(['APPROVED','PAUSED','WITHDRAWN']),previewed:z.boolean().optional(),reason:z.string().trim().min(10).max(500)}).strict().parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.campaign.decision:'+id,key:z.string().min(8).max(120).parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
   const old=await tx.driveCampaign.findUnique({where:{id}});
   if(!old||old.version!==input.version)throw new AppError('CONFLICT','Refresh the campaign before deciding.',409);
   if(input.decision==='APPROVED'&&(!campaignPolicyPublishable(old.deliveryPolicy)||input.previewed!==true))throw new AppError('CONFLICT','Create a reviewed delivery policy and preview all surfaces before approval.',409);
   if(input.decision==='APPROVED'&&(!['DRAFT','PAUSED'].includes(old.state)||old.authoredBy===actor.userId||old.endsAt<=new Date()))throw new AppError('CONFLICT','A different authorized reviewer must approve an unexpired draft.',409);
   if(input.decision==='PAUSED'&&old.state!=='APPROVED')throw new AppError('CONFLICT','Only an approved campaign can be paused.',409);
   if(input.decision==='WITHDRAWN'&&!['APPROVED','PAUSED'].includes(old.state))throw new AppError('CONFLICT','Choose an approved campaign to withdraw.',409);
   const row=await tx.driveCampaign.update({where:{id},data:{state:input.decision,version:{increment:1},reason:input.reason,...(input.decision==='APPROVED'?{approvedBy:actor.userId}:{})}});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.campaign.'+input.decision.toLowerCase(),resourceType:'DriveCampaign',resourceId:id,requestId:req.id,metadata:{before:old.version,after:row.version,reason:input.reason}}});
   return {id,version:row.version,state:row.state};
  }});
 });
 const campaignsForAccount:import('fastify').RouteHandlerMethod=async(req,reply)=>{
  reply.header('Cache-Control','no-store');
  const actor=await requireAuth(req);
  const query=req.method==='POST'?z.object({role:z.enum(['RIDER','DRIVER']),surface:z.enum(['POPUP','INBOX']).optional(),point:campaignPointSchema.optional()}).strict().parse(req.body):req.query as Record<string,unknown>;
  const role=z.enum(['RIDER','DRIVER']).parse(query.role);
  if(actor.channel==='NATIVE')requireNativeScope(actor,role==='DRIVER'?'drive.driver':'drive.rider');
  const user=await db.user.findUnique({where:{id:actor.userId},select:{region:true}});
  const preference=await db.driveUserPreference.findUnique({where:{userId_role:{userId:actor.userId,role}}});
  const preferences=settingsSchema.safeParse(preference?.settings??{});
  if(user?.region!==env.REGION||!preferences.success||!preferences.data.promotions)return{campaigns:[]};
  if(await db.driveRide.findFirst({where:{OR:[{riderUserId:actor.userId},{driverUserId:actor.userId}],status:{notIn:TERMINAL}},select:{id:true}}))return{campaigns:[]};
  const now=new Date();
  const point=query.point===undefined?undefined:campaignPointSchema.parse(query.point);
  const popup=query.surface==='POPUP';
  const rows=await db.driveCampaign.findMany({where:{market:env.REGION,state:'APPROVED',audience:{in:[role,'BOTH']},startsAt:{lte:now},endsAt:{gt:now},...(popup?{interactions:{none:{userId:actor.userId,role}}}:{})},select:{market:true,id:true,event:true,title:true,body:true,terms:true,websitePath:true,endsAt:true,version:true,kind:true,deliveryPolicy:true},orderBy:{startsAt:'desc'},take:100});
  const scoped=await Promise.all(rows.map(async row=>await campaignAreaMatches(db,row,actor.userId,role,point)?row:null));
  return {campaigns:scoped.filter((row):row is NonNullable<typeof row>=>row!==null).filter(row=>campaignLanguageMatches(row.deliveryPolicy,preferences.data.language)&&(!popup||!campaignQuietUntil(row.deliveryPolicy,env.REGION,now))).slice(0,20).map(({deliveryPolicy,...row})=>row)};
 };
 app.get('/v1/drive/campaigns',campaignsForAccount);
 app.post('/v1/drive/campaigns/eligible',campaignsForAccount);
 app.get('/v1/drive/public-campaigns',async(req,reply)=>{
  reply.header('Cache-Control','no-store');const market=z.enum(['NG','GH']).parse((req.query as {market?:string}).market??env.REGION),now=new Date();
  return{market,campaigns:await db.driveCampaign.findMany({where:{market,state:'APPROVED',approvedBy:{not:null},startsAt:{lte:now},endsAt:{gt:now}},select:{id:true,market:true,title:true,body:true,startsAt:true,endsAt:true,state:true},orderBy:{startsAt:'desc'},take:50}),acceptsNewBookings:false};
 });
 // Published terms remain available after withdrawal or expiry for prior customers.
 app.get('/v1/drive/campaigns/:id/terms',async(req,reply)=>{
  reply.header('Cache-Control','no-store');
  const id=z.object({id:z.string().max(100)}).parse(req.params).id;
  const market=z.enum(['NG','GH']).parse((req.query as {market?:string}).market??env.REGION);
  const row=await db.driveCampaign.findFirst({where:{id,market,approvedBy:{not:null}},select:{id:true,market:true,title:true,body:true,terms:true,websitePath:true,startsAt:true,endsAt:true,state:true}});
  if(!row)throw new AppError('NOT_FOUND','Published campaign not found.',404);
  return {campaign:row,acceptsNewBookings:false};
 });
}
