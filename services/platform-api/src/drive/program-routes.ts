import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {db,Prisma} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {AppError} from '../errors.js';
import {queueNotificationTx} from '../notifications/service.js';
import {driveCommand} from './finance.js';
import {driveTransaction} from './transactions.js';
import {requireDriveDriverScope} from './access.js';
import {walletAccount,ledgerBalance,transferWallet} from './wallet-ledger.js';
import {purchasePlus,driverCommission} from './program-service.js';
import {sandboxDriverCheckout,blockWalletDuringExternalCheckout,createDriverPayment,latestDriverPayment,reconcileDriverPayment} from './driver-subscription-monnify.js';
import {familyCreate,familyInvite,familyDecision,id,promotionCode,promotionCreate,FAMILY_TERMS,PLUS_PRICE_MINOR,BASIC_COMMISSION_BPS,driverPlanCatalogue,driverPlanQuote,driverPlanSelection,spendMonth} from './program-policy.js';
import {minorNumber} from './domain.js';
import {rideView,pricingView} from './views.js';
const params=z.object({id}).strict();
const key=(req:FastifyRequest)=>z.string().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/).parse(req.headers['idempotency-key']);
async function riderAuth(req:FastifyRequest){const auth=await requireAuth(req);if(auth.channel==='NATIVE')requireNativeScope(auth,'drive.rider');return auth;}
async function owner(tx:Prisma.TransactionClient,userId:string,familyId:string){const row=await tx.driveFamily.findFirst({where:{id:familyId,ownerId:userId,status:'ACTIVE'}});if(!row)throw new AppError('NOT_FOUND','Your active family profile was not found.',404);return row;}
async function memberAccess(tx:Prisma.TransactionClient,userId:string,memberId:string){
 const phones=await tx.userPhone.findMany({where:{userId,verifiedAt:{not:null}},select:{e164:true}});
 const member=await tx.driveFamilyMember.findFirst({where:{id:memberId,OR:[{userId},{userId:null,phone:{in:phones.map(row=>row.e164)}}]}});
 if(!member)throw new AppError('NOT_FOUND','Family invitation not found.',404);return member;
}
export async function driveProgramRoutes(app:FastifyInstance){
 app.get('/v1/drive/driver/plus',async req=>{
  const auth=await requireAuth(req);requireDriveDriverScope(auth);
  const [subscription,recent]=await Promise.all([db.drivePlusSubscription.findUnique({where:{userId:auth.userId}}),db.driveRide.aggregate({where:{driverUserId:auth.userId,status:'COMPLETED',completedAt:{gte:new Date(Date.now()-30*86400000)}},_sum:{fundedAmountMinor:true},_count:{_all:true}})]);
  const now=new Date(),active=Boolean(subscription&&subscription.startsAt<=now&&subscription.endsAt>now),gross=recent._sum.fundedAmountMinor??0n,baseline=(gross*BigInt(BASIC_COMMISSION_BPS)+5000n)/10000n;
  return{plan:active?subscription!.plan:'BASIC',priceMinor:minorNumber(subscription?.priceMinor??PLUS_PRICE_MINOR),currency:'NGN',commissionBps:active?subscription!.commissionBps:BASIC_COMMISSION_BPS,startsAt:subscription?.startsAt??null,endsAt:subscription?.endsAt??null,autoRenew:subscription?.autoRenew??false,period:subscription?.period??null,canPurchase:!active&&driverPlanCatalogue.purchaseEnabled,directSandboxPayments:sandboxDriverCheckout(),catalogue:driverPlanCatalogue,recent:{days:30,trips:recent._count._all,grossMinor:minorNumber(gross),basicCommissionMinor:minorNumber(baseline),estimatedSavingMinor:minorNumber(baseline-PLUS_PRICE_MINOR)}};
 });
 app.post('/v1/drive/driver/plus/quote',async req=>{
  const auth=await requireAuth(req);requireDriveDriverScope(auth);
  if(!driverPlanCatalogue.purchaseEnabled)throw new AppError('CONFLICT','Driver purchases are unavailable.',409);
  return driverPlanQuote(driverPlanSelection.parse(req.body),new Date());
 });
 app.post('/v1/drive/driver/plus',async req=>{
  const auth=await requireAuth(req);requireDriveDriverScope(auth);
  if(!driverPlanCatalogue.purchaseEnabled)throw new AppError('CONFLICT','Driver purchases are unavailable.',409);
  const input=driverPlanSelection.extend({startsAt:z.string().datetime(),priceMinor:z.number().int(),commissionBps:z.number().int(),accept:z.literal(true),autoRenew:z.boolean().default(false)}).parse(req.body);
  const quote=driverPlanQuote({plan:input.plan,period:input.period},new Date(input.startsAt));
  if(input.priceMinor!==quote.priceMinor||input.commissionBps!==quote.commissionBps)throw new AppError('CONFLICT','Plan terms changed. Request a new quote.',409);
  const requestKey=key(req);
  return driveCommand({actorId:auth.userId,scope:'drive.plus.purchase',key:requestKey,payload:input,execute:async tx=>{await blockWalletDuringExternalCheckout(tx,auth.userId);return purchasePlus(tx,auth.userId,requestKey,quote,input.autoRenew);}});
 });
 app.get('/v1/drive/driver/plus/direct-payment',async req=>{const auth=await requireAuth(req);requireDriveDriverScope(auth);return latestDriverPayment(auth.userId);});
 app.post('/v1/drive/driver/plus/direct-payment',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async req=>{
  const auth=await requireAuth(req);requireDriveDriverScope(auth);
  const input=driverPlanSelection.extend({startsAt:z.string().datetime(),priceMinor:z.number().int(),commissionBps:z.number().int(),accept:z.literal(true),paymentMethod:z.enum(['MONNIFY_CARD','MONNIFY_BANK'])}).parse(req.body);
  const quote=driverPlanQuote({plan:input.plan,period:input.period},new Date(input.startsAt));
  if(input.priceMinor!==quote.priceMinor||input.commissionBps!==quote.commissionBps)throw new AppError('CONFLICT','Plan terms changed. Request a new quote.',409);
  return createDriverPayment(auth.userId,key(req),quote,input.paymentMethod);
 });
 app.post('/v1/drive/driver/plus/direct-payment/:id/reconcile',{config:{rateLimit:{max:20,timeWindow:'1 minute'}}},async req=>{const auth=await requireAuth(req);requireDriveDriverScope(auth);const {id}=z.object({id:z.string().uuid()}).parse(req.params);return reconcileDriverPayment(auth.userId,id);});
 app.delete('/v1/drive/driver/plus/renewal',async req=>{
  const auth=await requireAuth(req);requireDriveDriverScope(auth);
  await driveTransaction(tx=>tx.drivePlusSubscription.updateMany({where:{userId:auth.userId},data:{autoRenew:false}}));
  return {autoRenew:false};
 });
 app.get('/v1/drive/family',async req=>{
  const auth=await riderAuth(req),phones=await db.userPhone.findMany({where:{userId:auth.userId,verifiedAt:{not:null}},select:{e164:true}});
  const [owned,memberships]=await Promise.all([db.driveFamily.findUnique({where:{ownerId:auth.userId},include:{members:{where:{status:{in:['INVITED','ACTIVE']}},orderBy:{invitedAt:'asc'}}}}),db.driveFamilyMember.findMany({where:{OR:[{userId:auth.userId},{userId:null,status:'INVITED',phone:{in:phones.map(p=>p.e164)}}],status:{in:['INVITED','ACTIVE']}},include:{family:{include:{owner:{select:{displayName:true}}}}},take:30})]);
  const month=spendMonth(),members=owned?await Promise.all(owned.members.map(async member=>{const spent=await db.driveFamilyTrip.aggregate({where:{memberId:member.id,spendMonth:month,status:{in:['RESERVED','SETTLED','CANCELLED']}},_sum:{amountMinor:true}});return{id:member.id,name:member.name,phone:member.phone,status:member.status,monthlyLimitMinor:minorNumber(member.monthlyLimitMinor),spentMinor:minorNumber(spent._sum.amountMinor??0n)};})):[];
  return{owned:owned?{id:owned.id,name:owned.name,status:owned.status,version:owned.version,members}:null,memberships:memberships.filter(m=>m.family.status==='ACTIVE').map(m=>({id:m.id,familyId:m.familyId,name:m.family.name,ownerName:m.family.owner.displayName||'Family organiser',status:m.status,monthlyLimitMinor:minorNumber(m.monthlyLimitMinor)})),termsVersion:FAMILY_TERMS,paymentMethod:'WALLET'};
 });
 app.post('/v1/drive/family',async req=>{
  const auth=await riderAuth(req),input=familyCreate.parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.family.create',key:key(req),payload:input,execute:async tx=>{
   if(await tx.driveFamily.findUnique({where:{ownerId:auth.userId}}))throw new AppError('CONFLICT','You already have a family profile.',409);
   await walletAccount(tx,'user:'+auth.userId,'NGN',auth.userId);
   const family=await tx.driveFamily.create({data:{ownerId:auth.userId,name:input.name,termsVersion:input.termsVersion,consentedAt:new Date()}});
   return{id:family.id};
  }});
 });
 app.post('/v1/drive/family/:id/members',async req=>{
  const auth=await riderAuth(req),familyId=params.parse(req.params).id,input=familyInvite.parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.family.invite.'+familyId,key:key(req),payload:input,execute:async tx=>{
   await owner(tx,auth.userId,familyId);
   const registered=await tx.userPhone.findFirst({where:{e164:input.phone,verifiedAt:{not:null}},select:{userId:true}});
   if(registered?.userId===auth.userId)throw new AppError('BAD_REQUEST','The organiser already has access to this family profile.',400);
   const old=await tx.driveFamilyMember.findUnique({where:{familyId_phone:{familyId,phone:input.phone}}});
   if(old&&['ACTIVE','INVITED'].includes(old.status))throw new AppError('CONFLICT','This person already belongs to this family or has a pending invitation.',409);
   if(await tx.driveFamilyMember.count({where:{familyId,status:{in:['INVITED','ACTIVE']}}})>=9)throw new AppError('CONFLICT','A family profile supports up to nine invited members.',409);
   const data={name:input.name,phone:input.phone,monthlyLimitMinor:BigInt(input.monthlyLimitMinor),userId:registered?.userId??null,status:'INVITED',invitedAt:new Date(),acceptedAt:null,removedAt:null};
   const member=await tx.driveFamilyMember.upsert({where:{familyId_phone:{familyId,phone:input.phone}},create:{familyId,...data},update:data});
   if(registered)await queueNotificationTx(tx,{userId:registered.userId,category:'DRIVE_FAMILY_RIDER',title:'Family profile invitation',body:'Open Drive → Account → Family profile to review your invitation and shared-payment details.',resourceType:'DriveFamilyInvitation',resourceId:member.id,channels:[]});
   return{id:member.id};
  }});
 });
 app.post('/v1/drive/family/invitations/:id',async req=>{
  const auth=await riderAuth(req),memberId=params.parse(req.params).id,input=familyDecision.parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.family.respond.'+memberId,key:key(req),payload:input,execute:async tx=>{
   const member=await memberAccess(tx,auth.userId,memberId);if(member.status!=='INVITED')throw new AppError('CONFLICT','This invitation is no longer pending.',409);
   const family=await tx.driveFamily.findUnique({where:{id:member.familyId}});if(family?.status!=='ACTIVE')throw new AppError('CONFLICT','The family profile is unavailable.',409);
   await tx.driveFamilyMember.update({where:{id:memberId},data:{userId:auth.userId,status:input.accept?'ACTIVE':'DECLINED',acceptedAt:input.accept?new Date():null}});
   return{accepted:input.accept};
  }});
 });
 app.patch('/v1/drive/family/members/:id',async req=>{
  const auth=await riderAuth(req),memberId=params.parse(req.params).id,input=z.object({monthlyLimitMinor:z.number().int().min(10000).max(100000000)}).strict().parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.family.limit.'+memberId,key:key(req),payload:input,execute:async tx=>{const member=await tx.driveFamilyMember.findUnique({where:{id:memberId}});if(!member)throw new AppError('NOT_FOUND','Family member not found.',404);await owner(tx,auth.userId,member.familyId);await tx.driveFamilyMember.update({where:{id:memberId},data:{monthlyLimitMinor:BigInt(input.monthlyLimitMinor)}});return{updated:true};}});
 });
 app.delete('/v1/drive/family/members/:id',async req=>{
  const auth=await riderAuth(req),memberId=params.parse(req.params).id;
  return driveCommand({actorId:auth.userId,scope:'drive.family.remove.'+memberId,key:key(req),payload:{},execute:async tx=>{const member=await tx.driveFamilyMember.findUnique({where:{id:memberId}});if(!member)throw new AppError('NOT_FOUND','Family member not found.',404);if(member.userId!==auth.userId)await owner(tx,auth.userId,member.familyId);await tx.driveFamilyMember.update({where:{id:memberId},data:{status:'REMOVED',removedAt:new Date()}});return{removed:true};}});
 });
 app.get('/v1/drive/family/:id/trips',async req=>{
  const auth=await riderAuth(req),familyId=params.parse(req.params).id;
  await owner(db as unknown as Prisma.TransactionClient,auth.userId,familyId);
  const rows=await db.driveFamilyTrip.findMany({where:{familyId},include:{ride:{include:{quote:true}},member:{select:{name:true}}},orderBy:{createdAt:'desc'},take:50});
  return{trips:rows.map(row=>({id:row.rideId,memberName:row.member?.name||'Organiser',amountMinor:minorNumber(row.amountMinor),status:row.ride.status,createdAt:row.createdAt,pickup:row.ride.quote.pickup,dropoff:row.ride.quote.dropoff}))};
 });
 app.get('/v1/drive/family/trips/:id/live',async req=>{
  const auth=await riderAuth(req),rideId=params.parse(req.params).id;
  const related=await db.driveFamilyTrip.findFirst({where:{rideId,family:{ownerId:auth.userId,status:'ACTIVE'}},include:{ride:{include:{quote:true}}}});
  if(!related)throw new AppError('NOT_FOUND','Family-funded trip not found.',404);
  const ride=related.ride,active=!['COMPLETED','CANCELLED'].includes(ride.status),driver=active&&ride.driverUserId?await db.driveDriverProfile.findUnique({where:{userId:ride.driverUserId},select:{currentLatitude:true,currentLongitude:true,lastLocationAt:true}}):null;
  return{ride:rideView(ride),pricing:pricingView(ride.quote),pickup:ride.quote.pickup,dropoff:ride.quote.dropoff,location:driver?.currentLatitude!=null&&driver.currentLongitude!=null?{latitude:driver.currentLatitude,longitude:driver.currentLongitude,recordedAt:driver.lastLocationAt,stale:!driver.lastLocationAt||Date.now()-driver.lastLocationAt.getTime()>60000}:null};
 });
 app.get('/v1/drive/promotions',async req=>{
  const auth=await riderAuth(req);const rows=await db.drivePromotionRedemption.findMany({where:{userId:auth.userId},include:{promotion:true},orderBy:{createdAt:'desc'},take:50});
  return{promotions:rows.map(row=>({id:row.id,status:row.status,code:row.promotion.code,title:row.promotion.title,cashbackMinor:minorNumber(row.promotion.cashbackMinor),minimumFareMinor:minorNumber(row.promotion.minimumFareMinor),endsAt:row.promotion.endsAt,available:row.status==='SAVED'&&row.promotion.active&&row.promotion.startsAt<=new Date()&&row.promotion.endsAt>new Date()}))};
 });
 app.post('/v1/drive/promotions/redeem',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async req=>{
  const auth=await riderAuth(req),input=z.object({code:promotionCode}).strict().parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.promotion.redeem',key:key(req),payload:input,execute:async tx=>{const promotion=await tx.drivePromotion.findUnique({where:{code:input.code}}),now=new Date();if(!promotion||!promotion.active||promotion.startsAt>now||promotion.endsAt<=now||promotion.usedCount+promotion.reservedCount>=promotion.maximumUses)throw new AppError('NOT_FOUND','This promotion is invalid, expired or fully used.',404);const redemption=await tx.drivePromotionRedemption.upsert({where:{userId_promotionId:{userId:auth.userId,promotionId:promotion.id}},create:{userId:auth.userId,promotionId:promotion.id},update:{}});return{id:redemption.id,status:redemption.status};}});
 });
 app.get('/v1/admin/drive/programs',async req=>{
  await requirePermission(req,'operations.mobility.manage');
  const [promotions,subscriptionCount,fund]=await Promise.all([db.drivePromotion.findMany({orderBy:{createdAt:'desc'},take:100}),db.drivePlusSubscription.count({where:{endsAt:{gt:new Date()}}}),db.wallet.findUnique({where:{ownerKey_currency:{ownerKey:'system:drive-promotions',currency:'NGN'}},include:{ledgerAccounts:true}})]);
  return{promotions:promotions.map(row=>({...row,cashbackMinor:minorNumber(row.cashbackMinor),minimumFareMinor:minorNumber(row.minimumFareMinor)})),subscriptionCount,fundMinor:fund?.ledgerAccounts[0]?minorNumber(await ledgerBalance(db as unknown as Prisma.TransactionClient,fund.ledgerAccounts[0].id)):0};
 });
 app.post('/v1/admin/drive/promotions',async req=>{
  await requirePermission(req,'admin.feature_flags');
  const auth=await requirePermission(req,'operations.mobility.manage'),input=promotionCreate.parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.promotion.create',key:key(req),payload:input,execute:async tx=>{const row=await tx.drivePromotion.create({data:{...input,cashbackMinor:BigInt(input.cashbackMinor),minimumFareMinor:BigInt(input.minimumFareMinor),startsAt:new Date(input.startsAt),endsAt:new Date(input.endsAt),createdBy:auth.userId}});await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.promotion.create',resourceType:'DrivePromotion',resourceId:row.id}});return{id:row.id};}});
 });
 app.post('/v1/admin/drive/promotions/fund',async req=>{
  await requirePermission(req,'admin.feature_flags');await requirePermission(req,'payout.manage');
  const auth=await requirePermission(req,'operations.mobility.manage'),input=z.object({amountMinor:z.number().int().min(100).max(100000000)}).strict().parse(req.body),requestKey=key(req);
  return driveCommand({actorId:auth.userId,scope:'drive.promotion.fund',key:requestKey,payload:input,execute:async tx=>{await transferWallet(tx,{reference:'drive-promo-budget:'+auth.userId+':'+requestKey,kind:'DRIVE_PROMO_BUDGET',amountMinor:BigInt(input.amountMinor),currency:'NGN',sourceOwner:'system:drive-platform',destinationOwner:'system:drive-promotions',description:'Operations-approved cashback budget from available Drive revenue'});await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.promotion.fund',resourceType:'DrivePromotion',metadata:{amountMinor:input.amountMinor}}});return{funded:true};}});
 });
 app.patch('/v1/admin/drive/promotions/:id',async req=>{
  const auth=await requirePermission(req,'operations.mobility.manage'),promotionId=params.parse(req.params).id,input=z.object({active:z.boolean()}).strict().parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.promotion.status.'+promotionId,key:key(req),payload:input,execute:async tx=>{await tx.drivePromotion.update({where:{id:promotionId},data:input});await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.promotion.status',resourceType:'DrivePromotion',resourceId:promotionId,metadata:input}});return{updated:true};}});
 });
}
