import {finishRiderPlus} from './rider-plus-service.js';
import {settingsSchema} from './settings.js';
import {Prisma} from '@bazaara/db';
import {AppError} from '../errors.js';
import {walletAccount,transferWallet} from './wallet-ledger.js';
import {commissionRate,nextBillingMonth,PLUS_PRICE_MINOR,spendMonth} from './program-policy.js';
import {minorNumber} from './domain.js';

export async function driverCommission(tx:Prisma.TransactionClient,userId:string,now=new Date()){return commissionRate(await tx.drivePlusSubscription.findUnique({where:{userId}}),now);}
export async function purchasePlus(tx:Prisma.TransactionClient,userId:string,key:string){
 const profile=await tx.driveDriverProfile.findUnique({where:{userId}});
 if(profile?.approvalStatus!=='APPROVED')throw new AppError('CONFLICT','An approved Drive driver account is required before paying for Plus.',409);
 const now=new Date(),old=await tx.drivePlusSubscription.findUnique({where:{userId}});
 if(old&&old.endsAt.getTime()>now.getTime()+7*86400000)throw new AppError('CONFLICT','Your plan is active. Renew during its final seven days.',409);
 const startsAt=old&&old.endsAt>now?old.startsAt:now,extendFrom=old&&old.endsAt>now?old.endsAt:now,endsAt=nextBillingMonth(extendFrom);
 await transferWallet(tx,{reference:'drive-plus:'+userId+':'+key,kind:'DRIVE_PLUS_SUBSCRIPTION',amountMinor:PLUS_PRICE_MINOR,currency:'NGN',sourceOwner:'user:'+userId,sourceUserId:userId,destinationOwner:'system:drive-subscriptions',description:'Drive Plus: one calendar month, 0% commission on newly accepted rides; manual renewal'});
 const subscription=await tx.drivePlusSubscription.upsert({where:{userId},create:{userId,startsAt,endsAt,priceMinor:PLUS_PRICE_MINOR,currency:'NGN'},update:{startsAt,endsAt,priceMinor:PLUS_PRICE_MINOR,currency:'NGN'}});
 return{startsAt:subscription.startsAt.toISOString(),endsAt:subscription.endsAt.toISOString(),priceMinor:minorNumber(PLUS_PRICE_MINOR),currency:'NGN',commissionBps:0,autoRenew:false};
}
export async function familyPayer(tx:Prisma.TransactionClient,input:{riderId:string;familyId?:string;amountMinor:bigint;rideId:string;currency:string}){
 if(!input.familyId)return input.riderId;
 if(input.currency!=='NGN')throw new AppError('CONFLICT','Family spending limits currently support NGN trips only.',409);
 const family=await tx.driveFamily.findUnique({where:{id:input.familyId}});
 if(!family||family.status!=='ACTIVE')throw new AppError('NOT_FOUND','Active family profile not found.',404);
 const payer=await tx.user.findUnique({where:{id:family.ownerId},select:{status:true}});
 if(payer?.status!=='ACTIVE')throw new AppError('CONFLICT','This shared family payment is temporarily unavailable.',409);
 // Lock the owner Wallet before checking membership/spend. All family bookings
 // serialize on this payer, including simultaneous bookings from different members.
 const wallet=await walletAccount(tx,'user:'+family.ownerId,'NGN',family.ownerId);
 await tx.$queryRawUnsafe('SELECT id FROM "Wallet" WHERE id = $1 FOR UPDATE',wallet.wallet.id);
 let memberId:string|null=null;
 if(family.ownerId!==input.riderId){
  const member=await tx.driveFamilyMember.findUnique({where:{familyId_userId:{familyId:family.id,userId:input.riderId}}});
  if(!member||member.status!=='ACTIVE')throw new AppError('FORBIDDEN','Accept an active family invitation before using shared payment.',403);
  const spent=await tx.driveFamilyTrip.aggregate({where:{memberId:member.id,spendMonth:spendMonth(),status:{in:['RESERVED','SETTLED','CANCELLED']}},_sum:{amountMinor:true}});
  if((spent._sum.amountMinor??0n)+input.amountMinor>member.monthlyLimitMinor)throw new AppError('CONFLICT','This booking exceeds your family spending limit.',409);
  memberId=member.id;
 }
 await tx.driveFamilyTrip.create({data:{rideId:input.rideId,familyId:family.id,memberId,riderUserId:input.riderId,spendMonth:spendMonth(),amountMinor:input.amountMinor}});
 return family.ownerId;
}
export async function authorizeFamilyWaiting(tx:Prisma.TransactionClient,rideId:string,extra:bigint){
 const trip=await tx.driveFamilyTrip.findUnique({where:{rideId},include:{member:true}});
 if(!trip)return;
 if(trip.member){
  const spent=await tx.driveFamilyTrip.aggregate({where:{memberId:trip.memberId,spendMonth:trip.spendMonth,status:{in:['RESERVED','SETTLED','CANCELLED']}},_sum:{amountMinor:true}});
  if((spent._sum.amountMinor??0n)+extra>trip.member.monthlyLimitMinor)throw new AppError('CONFLICT','Additional waiting would exceed the family spending limit.',409);
 }
 await tx.driveFamilyTrip.update({where:{rideId},data:{amountMinor:{increment:extra}}});
}
export async function reservePromotion(tx:Prisma.TransactionClient,input:{id?:string;userId:string;payerUserId:string;rideId:string;fareMinor:bigint;currency:string}){
 if(!input.id)return;
 const redemption=await tx.drivePromotionRedemption.findFirst({where:{id:input.id,userId:input.userId,status:'SAVED'},include:{promotion:true}});
 const now=new Date(),promotion=redemption?.promotion;
 if(!promotion||!promotion.active||promotion.startsAt>now||promotion.endsAt<=now||input.fareMinor<promotion.minimumFareMinor||input.currency!=='NGN')throw new AppError('CONFLICT','This promotion is unavailable or the fare is below its minimum.',409);
 if(promotion.usedCount+promotion.reservedCount>=promotion.maximumUses)throw new AppError('CONFLICT','This promotion has reached its usage limit.',409);
 // Promotional cashback is backed by real funds reserved separately from fares.
 await transferWallet(tx,{reference:'drive-promo-reserve:'+input.rideId,kind:'DRIVE_PROMO_RESERVE',amountMinor:promotion.cashbackMinor,currency:'NGN',sourceOwner:'system:drive-promotions',destinationOwner:'drive-promo-reserve:'+input.rideId,description:'Reserve the published cashback for an eligible completed ride'});
 await tx.drivePromotion.update({where:{id:promotion.id},data:{reservedCount:{increment:1}}});
 await tx.drivePromotionRedemption.update({where:{id:redemption!.id},data:{rideId:input.rideId,payerUserId:input.payerUserId,cashbackMinor:promotion.cashbackMinor,status:'RESERVED'}});
}
export async function finishPrograms(tx:Prisma.TransactionClient,input:{rideId:string;completed:boolean;chargedMinor:bigint}){
 await finishRiderPlus(tx,input);
 const family=await tx.driveFamilyTrip.findUnique({where:{rideId:input.rideId}});
 if(family)await tx.driveFamilyTrip.update({where:{rideId:input.rideId},data:{amountMinor:input.chargedMinor,status:input.completed?'SETTLED':input.chargedMinor>0n?'CANCELLED':'RELEASED'}});
 const redemption=await tx.drivePromotionRedemption.findUnique({where:{rideId:input.rideId}});
 if(!redemption||redemption.status!=='RESERVED')return;
 if(!redemption.payerUserId)throw new AppError('CONFLICT','Promotion payer requires review.',409);
 await transferWallet(tx,{reference:'drive-promo-'+(input.completed?'cashback:':'release:')+input.rideId,kind:input.completed?'DRIVE_PROMO_CASHBACK':'DRIVE_PROMO_RELEASE',amountMinor:redemption.cashbackMinor,currency:'NGN',sourceOwner:'drive-promo-reserve:'+input.rideId,destinationOwner:input.completed?'user:'+redemption.payerUserId:'system:drive-promotions',...(input.completed?{destinationUserId:redemption.payerUserId}:{}),description:input.completed?'Promotional cashback to the Wallet that paid the fare':'Cancelled ride: release promotional reservation'});
 await tx.drivePromotion.update({where:{id:redemption.promotionId},data:{reservedCount:{decrement:1},...(input.completed?{usedCount:{increment:1}}:{})}});
 await tx.drivePromotionRedemption.update({where:{id:redemption.id},data:input.completed?{status:'USED',usedAt:new Date()}:{status:'SAVED',rideId:null,payerUserId:null,cashbackMinor:0n}});
}

export async function bookingPickupNote(tx:Prisma.TransactionClient,userId:string,note?:string){const row=await tx.driveUserPreference.findUnique({where:{userId_role:{userId,role:'RIDER'}}});const settings=settingsSchema.parse(row?.settings??{});if(settings.pickupNoteMode==='NONE')return undefined;const value=note===undefined&&settings.pickupNoteMode==='DEFAULT'?settings.pickupNotes:note;return value?.trim()||undefined;}
