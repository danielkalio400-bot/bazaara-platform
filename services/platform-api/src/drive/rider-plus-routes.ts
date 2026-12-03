import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {db,Prisma} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {AppError} from '../errors.js';
import {driveCommand} from './finance.js';
import {minorNumber} from './domain.js';
import {transferWallet} from './wallet-ledger.js';
import {riderCatalog,riderMembership,startRiderPlus,pauseRiderPlus,riderPlusBudget} from './rider-plus-service.js';
import {riderPlusPublish,riderPlusPurchase,riderPlusPrice,RIDER_PLUS_TERMS} from './rider-plus-policy.js';
const requestKey=(req:FastifyRequest)=>z.string().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/).parse(req.headers['idempotency-key']);
async function rider(req:FastifyRequest){const auth=await requireAuth(req);if(auth.channel==='NATIVE')requireNativeScope(auth,'drive.rider');return auth;}
export async function driveRiderPlusRoutes(app:FastifyInstance){
 app.get('/v1/drive/rider/plus',async(req,reply)=>{
  const auth=await rider(req),tx=db as unknown as Prisma.TransactionClient;
  const [catalog,membership,totals]=await Promise.all([riderCatalog(tx),riderMembership(tx,auth.userId),db.driveRiderPlusTrip.aggregate({where:{userId:auth.userId,status:'CREDITED'},_sum:{cashbackMinor:true}})]);
  const prices={monthly:riderPlusPrice(catalog.config,'MONTHLY',membership?.monthlyPayments??0,membership?.yearlyPayments??0),yearly:riderPlusPrice(catalog.config,'YEARLY',membership?.monthlyPayments??0,membership?.yearlyPayments??0)};
  reply.header('cache-control','no-store');
  return{catalog,prices,termsVersion:RIDER_PLUS_TERMS,autoRenew:false,canTrial:catalog.enabled&&catalog.config.trialAvailable&&!membership?.trialUsedAt&&!membership?.active&&!membership?.pausedAt,totalCashbackMinor:minorNumber(totals._sum.cashbackMinor??0n),membership:membership?{status:membership.pausedAt?'PAUSED':membership.active?'ACTIVE':'EXPIRED',period:membership.period,startsAt:membership.startsAt,endsAt:membership.endsAt,pausedAt:membership.pausedAt,remainingMs:Math.max(0,+membership.endsAt-+(membership.pausedAt??new Date())),priceMinor:minorNumber(membership.priceMinor),config:membership.config,windowEnd:membership.windowEnd,cashbackUsedMinor:minorNumber(membership.cashbackUsedMinor),cancellationsUsed:membership.cancellationsUsed}:null};
 });
 app.post('/v1/drive/rider/plus',async req=>{const auth=await rider(req),input=riderPlusPurchase.parse(req.body),key=requestKey(req);return driveCommand({actorId:auth.userId,scope:'drive.rider-plus.start',key,payload:input,execute:tx=>startRiderPlus(tx,auth.userId,key,input)});});
 app.post('/v1/drive/rider/plus/pause',async req=>{const auth=await rider(req),input=z.object({pause:z.boolean(),confirm:z.literal(true)}).strict().parse(req.body);return driveCommand({actorId:auth.userId,scope:'drive.rider-plus.pause',key:requestKey(req),payload:input,execute:tx=>pauseRiderPlus(tx,auth.userId,input.pause)});});
 app.get('/v1/admin/drive/rider-plus',async(req,reply)=>{
  await requirePermission(req,'operations.mobility.manage');const tx=db as unknown as Prisma.TransactionClient;
  const [catalog,fundMinor,active,paused]=await Promise.all([riderCatalog(tx),riderPlusBudget(tx),db.driveRiderPlusSubscription.count({where:{endsAt:{gt:new Date()},pausedAt:null}}),db.driveRiderPlusSubscription.count({where:{pausedAt:{not:null}}})]);reply.header('cache-control','no-store');return{catalog,fundMinor,active,paused};
 });
 app.post('/v1/admin/drive/rider-plus',async req=>{
  await requirePermission(req,'admin.feature_flags');
  const auth=await requirePermission(req,'operations.mobility.manage'),input=riderPlusPublish.parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.rider-plus.publish',key:requestKey(req),payload:input,execute:async tx=>{
   const old=await riderCatalog(tx);if(old.version!==input.version)throw new AppError('CONFLICT','Another operator changed Rider Plus. Reload before publishing.',409);
   if(input.enabled&&await riderPlusBudget(tx)<input.config.monthlyCashbackCapMinor)throw new AppError('CONFLICT','Fund at least one monthly cashback allowance before opening Rider Plus.',409);
   const row=await tx.driveRiderPlusCatalog.upsert({where:{id:'NG'},create:{id:'NG',version:1,enabled:input.enabled,config:input.config as Prisma.InputJsonValue,updatedBy:auth.userId},update:{version:{increment:1},enabled:input.enabled,config:input.config as Prisma.InputJsonValue,updatedBy:auth.userId}});
   await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.rider-plus.publish',resourceType:'DriveRiderPlusCatalog',resourceId:'NG',metadata:{version:row.version,enabled:input.enabled,config:input.config}}});return{version:row.version};
  }});
 });
 app.post('/v1/admin/drive/rider-plus/fund',async req=>{
  await requirePermission(req,'admin.feature_flags');await requirePermission(req,'payout.manage');
  const auth=await requirePermission(req,'operations.mobility.manage'),input=z.object({amountMinor:z.number().int().min(100).max(100_000_000),confirm:z.literal(true)}).strict().parse(req.body),key=requestKey(req);
  return driveCommand({actorId:auth.userId,scope:'drive.rider-plus.fund',key,payload:input,execute:async tx=>{
   await transferWallet(tx,{reference:'rider-plus-budget:'+auth.userId+':'+key,kind:'DRIVE_RIDER_PLUS_BUDGET',currency:'NGN',amountMinor:BigInt(input.amountMinor),sourceOwner:'system:drive-platform',destinationOwner:'system:drive-rider-plus',description:'Fund rider membership cashback from available Drive platform revenue'});
   await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.rider-plus.fund',resourceType:'DriveRiderPlusCatalog',resourceId:'NG',metadata:{amountMinor:input.amountMinor}}});return{funded:true};
  }});
 });
}
