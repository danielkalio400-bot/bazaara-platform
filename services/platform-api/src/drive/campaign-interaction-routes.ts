import {campaignAreaMatches,campaignPointSchema} from './campaign-audience.js';
import {campaignWithinLimits} from './campaign-limits.js';
import {campaignLanguageMatches,campaignQuietUntil} from './campaign-policy.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {settingsSchema} from './settings.js';
import {TERMINAL} from './domain.js';
import {AppError} from '../errors.js';
export async function driveCampaignInteractionRoutes(app:FastifyInstance){
 app.post('/v1/drive/campaigns/:id/interaction',async(req,reply)=>{
  reply.header('Cache-Control','private, no-store');const actor=await requireAuth(req),{id}=z.object({id:z.string().min(1).max(120)}).parse(req.params);
  const input=z.object({role:z.enum(['RIDER','DRIVER']),event:z.enum(['CLAIMED','VIEWED','DISMISSED','CLICKED']),point:campaignPointSchema.optional()}).strict().parse(req.body);
  if(actor.channel==='NATIVE')requireNativeScope(actor,input.role==='DRIVER'?'drive.driver':'drive.rider');
  return driveCommand({actorId:actor.userId,scope:'drive.campaign.interaction:'+id,key:z.string().uuid().parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
   const user=await tx.user.findUnique({where:{id:actor.userId},select:{region:true}});
   const campaign=await tx.driveCampaign.findFirst({where:{id,market:env.REGION,approvedBy:{not:null},audience:{in:[input.role,'BOTH']}}});
   if(!campaign||user?.region!==env.REGION)throw new AppError('NOT_FOUND','Campaign unavailable for this account.',404);
   const where={campaignId_userId_role:{campaignId:id,userId:actor.userId,role:input.role}},old=await tx.driveCampaignInteraction.findUnique({where});
   if(input.event==='DISMISSED'){if(old&&!old.dismissedAt)await tx.driveCampaignInteraction.update({where,data:{dismissedAt:new Date()}});return {granted:Boolean(old),campaign:null};}
   const now=new Date(),preference=await tx.driveUserPreference.findUnique({where:{userId_role:{userId:actor.userId,role:input.role}}}),settings=settingsSchema.safeParse(preference?.settings??{});
   const busy=await tx.driveRide.count({where:{OR:[{riderUserId:actor.userId},{driverUserId:actor.userId}],status:{notIn:TERMINAL}}});
   if(busy||!settings.success||!settings.data.promotions||!campaignLanguageMatches(campaign.deliveryPolicy,settings.data.language)||campaignQuietUntil(campaign.deliveryPolicy,campaign.market,now)||campaign.state!=='APPROVED'||campaign.startsAt>now||campaign.endsAt<=now)return {granted:false,campaign:null};
   if(!await campaignAreaMatches(tx,campaign,actor.userId,input.role,input.point,now))return {granted:false,campaign:null};
   if(input.event==='CLAIMED'){
    if(old||!await campaignWithinLimits(tx,actor.userId,input.role,campaign.deliveryPolicy,campaign.market,'POPUP',now))return {granted:false,campaign:null};
    await tx.driveCampaignInteraction.create({data:{campaignId:id,userId:actor.userId,role:input.role,claimedAt:now}});
   }else{
    if(!old||old.dismissedAt)return {granted:false,campaign:null};
    if(input.event==='VIEWED'&&!old.viewedAt)await tx.driveCampaignInteraction.update({where,data:{viewedAt:now}});
    if(input.event==='CLICKED'&&!old.clickedAt)await tx.driveCampaignInteraction.update({where,data:{clickedAt:now}});
   }
   return {granted:true,campaign:{id:campaign.id,title:campaign.title,body:campaign.body,terms:campaign.terms,endsAt:campaign.endsAt,version:campaign.version,websitePath:campaign.websitePath,event:campaign.event,kind:campaign.kind}};
  }});
 });
 app.get('/v1/admin/drive/campaigns/:id/engagement',async(req,reply)=>{
  await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');const {id}=z.object({id:z.string().min(1).max(120)}).parse(req.params);
  const [views,dismissals,clicks]=await Promise.all([db.driveCampaignInteraction.count({where:{campaignId:id,viewedAt:{not:null}}}),db.driveCampaignInteraction.count({where:{campaignId:id,dismissedAt:{not:null}}}),db.driveCampaignInteraction.count({where:{campaignId:id,clickedAt:{not:null}}})]);
  const deliveries=await db.notificationDelivery.groupBy({by:['channel','status'],where:{notification:{resourceType:'DriveCampaign',resourceId:id}},_count:{_all:true}});
  return {views,dismissals,clicks,deliveries,bookings:null,bookingAttribution:'Not recorded; a click is not a booking.'};
 });
}
