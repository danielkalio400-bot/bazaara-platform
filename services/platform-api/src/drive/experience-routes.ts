import {readSavedPlaces} from './saved-place-storage.js';
import type {FastifyInstance,FastifyRequest} from 'fastify';import {z} from 'zod';import {db,Prisma} from '@bazaara/db';
import {verifyPassword} from '@bazaara/security';import {requireAuth,requireNativeScope} from '../auth.js';import {AppError} from '../errors.js';
import {driveCommand} from './finance.js';import {driveTransaction} from './transactions.js';import {requireDriveDriverScope} from './access.js';import {roleSchema} from './settings.js';
import {payProfileContract,walletContract} from '../pay/service.js';
import {deletionSchema,ratingSchema,reliability,ELIGIBLE_CANCELLATION_REASONS,websiteLinks} from './experience-policy.js';
import {env} from '../config.js';
import {readPublishedDriveWebsite} from './website-routes.js';
const key=(req:FastifyRequest)=>z.string().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/).parse(req.headers['idempotency-key']);
function roleAccess(auth:Awaited<ReturnType<typeof requireAuth>>,role:'RIDER'|'DRIVER'){if(role==='DRIVER')requireDriveDriverScope(auth);else if(auth.channel==='NATIVE')requireNativeScope(auth,'drive.rider');}
export async function driveExperienceRoutes(app:FastifyInstance){
 app.get('/v1/drive/website-links',async(req,reply)=>{
  const {role}=z.object({role:roleSchema.default('RIDER')}).strict().parse(req.query);
  const market=env.REGION==='NG'||env.REGION==='GH'?env.REGION:null;
  const publication=market?await readPublishedDriveWebsite(market).catch(error=>{
   if(error instanceof AppError&&error.statusCode===503)return null;
   throw error;
  }):null;
  reply.header('Cache-Control','no-store');
  return {...websiteLinks(role,market,new Set(Object.keys(publication?.versions??{}))),market};
 });
 app.get('/v1/drive/wallet/address',async req=>{const auth=await requireAuth(req);const [wallet,profile]=await Promise.all([walletContract(auth.userId),payProfileContract(auth.userId)]);return{walletId:wallet.id,address:'@'+profile.payTag,currency:wallet.currency,pinSet:profile.pinSet};});
 app.get('/v1/drive/profile/summary',async req=>{
  const auth=await requireAuth(req),{role}=z.object({role:roleSchema}).strict().parse(req.query);roleAccess(auth,role);
  const where=role==='RIDER'?{riderUserId:auth.userId}:{driverUserId:auth.userId};
  const [user,completed,cancelled,feedback]=await Promise.all([db.user.findUnique({where:{id:auth.userId},select:{id:true,displayName:true,firstName:true,lastName:true,verificationLevel:true,createdAt:true}}),db.driveRide.count({where:{...where,status:'COMPLETED'}}),db.driveRide.count({where:{...where,status:'CANCELLED',acceptedAt:{not:null},cancellationKind:'CUSTOMER_CANCELLED',cancellationReason:{in:ELIGIBLE_CANCELLATION_REASONS}}}),db.driveRideRating.aggregate({where:{targetUserId:auth.userId,targetRole:role},_avg:{stars:true},_count:{_all:true}})]);
  return{user,reliability:role==='RIDER'?reliability(completed,cancelled):null,completed,feedback:{average:feedback._avg.stars??null,count:feedback._count._all},ratingBasis:role==='RIDER'?'Completed rides ÷ (completed rides + eligible rider cancellations) × 5. Cancellations count only after driver acceptance for plans changed, booked by mistake or wrong pickup. Safety, driver issues and other unclassified reasons do not reduce this score.':'Feedback from completed rides only.'};
 });
 app.patch('/v1/drive/profile/name',async req=>{const auth=await requireAuth(req);const input=z.object({firstName:z.string().trim().min(1).max(80),lastName:z.string().trim().min(1).max(80)}).strict().parse(req.body);await db.user.update({where:{id:auth.userId},data:{...input,displayName:input.firstName+' '+input.lastName}});return{saved:true};});
 app.get('/v1/drive/rides/:id/rating',async req=>{const auth=await requireAuth(req),{id}=z.object({id:z.string().max(120)}).parse(req.params);const ride=await db.driveRide.findFirst({where:{id,status:'COMPLETED',OR:[{riderUserId:auth.userId},{driverUserId:auth.userId}]},select:{id:true,completedAt:true}});if(!ride)throw new AppError('NOT_FOUND','Completed ride not found.',404);return{rating:await db.driveRideRating.findUnique({where:{rideId_authorId:{rideId:id,authorId:auth.userId}},select:{stars:true,feedback:true}}),canRate:Boolean(ride.completedAt&&+ride.completedAt>Date.now()-7*86400000)};});
 app.post('/v1/drive/rides/:id/rating',async req=>{const auth=await requireAuth(req),{id}=z.object({id:z.string().max(120)}).parse(req.params),input=ratingSchema.parse(req.body);return driveTransaction(async tx=>{
  const ride=await tx.driveRide.findFirst({where:{id,status:'COMPLETED',OR:[{riderUserId:auth.userId},{driverUserId:auth.userId}]}});if(!ride||!ride.driverUserId)throw new AppError('NOT_FOUND','Completed ride not found.',404);
  roleAccess(auth,ride.riderUserId===auth.userId?'RIDER':'DRIVER');if(!ride.completedAt||+ride.completedAt<Date.now()-7*86400000)throw new AppError('CONFLICT','The 7-day feedback window for this trip has ended.',409);
  const role=ride.riderUserId===auth.userId?'RIDER':'DRIVER';const targetUserId=role==='RIDER'?ride.driverUserId:ride.riderUserId;
  await tx.driveRideRating.upsert({where:{rideId_authorId:{rideId:id,authorId:auth.userId}},create:{rideId:id,authorId:auth.userId,targetUserId,targetRole:role==='RIDER'?'DRIVER':'RIDER',...input},update:input});
  if(targetUserId===ride.driverUserId){const aggregate=await tx.driveRideRating.aggregate({where:{targetUserId,targetRole:'DRIVER'},_avg:{stars:true},_count:{_all:true}});await tx.driveDriverProfile.update({where:{userId:targetUserId},data:{ratingAverage:aggregate._avg.stars,ratingCount:aggregate._count._all}});}return{saved:true};
 });});
 app.get('/v1/drive/privacy/export',async(req,reply)=>{
  reply.header('Cache-Control','private, no-store');
  const auth=await requireAuth(req),query=z.object({role:roleSchema,cursor:z.string().max(120).optional(),before:z.iso.datetime().optional()}).strict().parse(req.query);roleAccess(auth,query.role);
  const before=query.before??new Date().toISOString();const where={...(query.role==='DRIVER'?{driverUserId:auth.userId}:{riderUserId:auth.userId}),createdAt:{lte:new Date(before)}};
  const rides=await db.driveRide.findMany({where,orderBy:{id:'asc'},...(query.cursor?{cursor:{id:query.cursor},skip:1}:{}),take:101,select:{id:true,status:true,createdAt:true,completedAt:true,cancelledAt:true,cancellationKind:true,cancellationReason:true,pickupNotes:true,quote:{select:{pickup:true,dropoff:true,totalMinor:true,currency:true}},fundedAmountMinor:true,waitingChargedMinor:true}});
  const page=rides.slice(0,100),nextCursor=rides.length>100?page.at(-1)!.id:null;
  const profile=query.cursor?null:await db.user.findUnique({where:{id:auth.userId},select:{displayName:true,firstName:true,lastName:true,locale:true,createdAt:true,verificationLevel:true}});
  const settings=query.cursor?[]:await db.driveUserPreference.findMany({where:{userId:auth.userId,role:query.role},select:{role:true,settings:true}});
  const contacts=query.cursor?[]:await db.driveTrustedContact.findMany({where:{userId:auth.userId},select:{name:true,phone:true,relationship:true,language:true}});
  const savedPlaces=query.cursor?[]:(await driveTransaction(tx=>readSavedPlaces(tx,auth.userId))).map(({id,...value})=>value);
  return{scope:'Drive account profile, settings, trusted contacts, saved places and ride records. Use a privacy request for additional case, financial and other Bazaara account data.',before,profile,settings,contacts,savedPlaces,rides:page.map(row=>({...row,fundedAmountMinor:row.fundedAmountMinor.toString(),waitingChargedMinor:row.waitingChargedMinor.toString(),quote:{...row.quote,totalMinor:row.quote.totalMinor.toString()}})),nextCursor};
 });
 app.post('/v1/drive/privacy/deletion',{config:{rateLimit:{max:5,timeWindow:'1 hour'}}},async req=>{
  const auth=await requireAuth(req),input=deletionSchema.parse(req.body);roleAccess(auth,input.role);
  const credential=await db.passwordCredential.findUnique({where:{userId:auth.userId}});if(!credential||!await verifyPassword(credential.passwordHash,input.password))throw new AppError('FORBIDDEN','Verify your current BazID password before requesting deletion. If you sign in without a password, contact account support for identity verification.',403);
  return driveCommand({actorId:auth.userId,scope:'drive.privacy.deletion',key:key(req),payload:{reason:input.reason,detail:input.detail,role:input.role},execute:async tx=>{
   const existing=await tx.supportCase.findFirst({where:{userId:auth.userId,channel:'DRIVE',category:'PRIVACY_DELETION',status:{notIn:['CLOSED','RESOLVED']}}});if(existing)return{requestId:existing.id,status:existing.status};
   const row=await tx.supportCase.create({data:{userId:auth.userId,channel:'DRIVE',category:'PRIVACY_DELETION',subject:'Drive account deletion request',description:'Verified account holder requests deletion. Reason: '+input.reason+(input.detail?'\n'+input.detail:''),context:{topic:'account',issue:'delete-account',role:input.role},status:'OPEN',priority:'NORMAL'}});
   await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.privacy.deletion.requested',resourceType:'SupportCase',resourceId:row.id,metadata:{role:input.role,reason:input.reason}}});return{requestId:row.id,status:row.status};
  }});
 });
}
