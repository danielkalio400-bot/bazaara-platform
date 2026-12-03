import {Prisma} from '@bazaara/db';
import {AppError} from '../errors.js';
import {minorNumber} from './domain.js';
import {walletAccount,ledgerBalance,transferWallet} from './wallet-ledger.js';
import {billingMonths,riderPlusConfig,riderPlusPrice,riderPlusCashback,RIDER_PLUS_DRAFT,type RiderPlusConfig} from './rider-plus-policy.js';
type Tx=Prisma.TransactionClient;
const POOL='system:drive-rider-plus';
const allowance=(userId:string)=>'drive-rider-plus-allowance:'+userId;
export async function riderCatalog(tx:Tx){const row=await tx.driveRiderPlusCatalog.findUnique({where:{id:'NG'}});return{version:row?.version??0,enabled:row?.enabled??false,currency:'NGN' as const,config:row?riderPlusConfig.parse(row.config):RIDER_PLUS_DRAFT};}
export async function riderMembership(tx:Tx,userId:string,now=new Date()){
 const row=await tx.driveRiderPlusSubscription.findUnique({where:{userId}});if(!row)return null;
 const terms=riderPlusConfig.parse(row.terms);
 // Pausing preserves the current allowance. Annual memberships get exactly
 // twelve benefit windows, even across short months and leap years.
 let windowIndex=row.windowIndex,windowStart=new Date(row.windowStart),windowEnd=new Date(row.windowEnd),cashbackUsedMinor=row.cashbackUsedMinor,cancellationsUsed=row.cancellationsUsed;
 if(!row.pausedAt&&row.endsAt>now)while(windowEnd<=now&&windowIndex<(row.period==='YEARLY'?11:0)){
  windowIndex++;windowStart=windowEnd;windowEnd=windowIndex===11?row.endsAt:new Date(Math.min(+billingMonths(windowStart,1),+row.endsAt));cashbackUsedMinor=0n;cancellationsUsed=0;
 }
 return{...row,windowIndex,windowStart,windowEnd,cashbackUsedMinor,cancellationsUsed,config:terms,active:!row.pausedAt&&row.startsAt<=now&&row.endsAt>now};
}
async function lockMember(tx:Tx,userId:string){const account=await walletAccount(tx,allowance(userId),'NGN');await tx.$queryRawUnsafe('SELECT id FROM "Wallet" WHERE id = $1 FOR UPDATE',account.wallet.id);return account;}
async function storeWindow(tx:Tx,row:NonNullable<Awaited<ReturnType<typeof riderMembership>>>){await tx.driveRiderPlusSubscription.update({where:{userId:row.userId},data:{windowIndex:row.windowIndex,windowStart:row.windowStart,windowEnd:row.windowEnd,cashbackUsedMinor:row.cashbackUsedMinor,cancellationsUsed:row.cancellationsUsed}});}
export async function startRiderPlus(tx:Tx,userId:string,key:string,input:{period:'TRIAL'|'MONTHLY'|'YEARLY';catalogVersion:number;priceMinor:number}){
 await lockMember(tx,userId);const catalog=await riderCatalog(tx),old=await riderMembership(tx,userId),now=new Date();
 if(!catalog.enabled||catalog.version!==input.catalogVersion)throw new AppError('CONFLICT','Rider Plus terms changed or membership is not open. Review the latest offer.',409);
 if(old?.pausedAt||old?.active)throw new AppError('CONFLICT','You already have a membership. Resume it, or renew after its current period ends.',409);
 if(input.period==='TRIAL'&&(!catalog.config.trialAvailable||old?.trialUsedAt))throw new AppError('CONFLICT','The free trial is unavailable for this account.',409);
 const price=riderPlusPrice(catalog.config,input.period,old?.monthlyPayments??0,old?.yearlyPayments??0);
 if(price!==input.priceMinor)throw new AppError('CONFLICT','The membership price changed. Review the latest price before paying.',409);
 const months=input.period==='YEARLY'?12:1,endsAt=billingMonths(now,months),required=BigInt(catalog.config.monthlyCashbackCapMinor)*BigInt(months);
 // Release unspent expired allowance. Individual trip reservations remain
 // protected in their own accounts and survive expiry, pause or renewal.
 const funds=await lockMember(tx,userId),unused=await ledgerBalance(tx,funds.account.id);
 if(unused>0n)await transferWallet(tx,{reference:'rider-plus-expired:'+userId+':'+key,kind:'DRIVE_RIDER_PLUS_RELEASE',currency:'NGN',amountMinor:unused,sourceOwner:allowance(userId),destinationOwner:POOL,description:'Return unused expired membership allowance'});
 if(price>0)await transferWallet(tx,{reference:'rider-plus-payment:'+userId+':'+key,kind:'DRIVE_RIDER_PLUS_MEMBERSHIP',currency:'NGN',amountMinor:BigInt(price),sourceOwner:'user:'+userId,sourceUserId:userId,destinationOwner:POOL,description:'Rider Plus '+input.period.toLowerCase()+' membership; manual renewal'});
 await transferWallet(tx,{reference:'rider-plus-allowance:'+userId+':'+key,kind:'DRIVE_RIDER_PLUS_ALLOWANCE',currency:'NGN',amountMinor:required,sourceOwner:POOL,destinationOwner:allowance(userId),description:'Fund the published cashback allowance for the entire membership period'});
 const values={startsAt:now,endsAt,period:input.period,terms:catalog.config as Prisma.InputJsonValue,catalogVersion:catalog.version,priceMinor:BigInt(price),pausedAt:null,windowStart:now,windowEnd:billingMonths(now,1),windowIndex:0,cashbackUsedMinor:0n,cancellationsUsed:0,monthlyPayments:(old?.monthlyPayments??0)+(input.period==='MONTHLY'?1:0),yearlyPayments:(old?.yearlyPayments??0)+(input.period==='YEARLY'?1:0),trialUsedAt:input.period==='TRIAL'?now:old?.trialUsedAt??null};
 await tx.driveRiderPlusSubscription.upsert({where:{userId},create:{userId,...values},update:values});return{active:true,endsAt:endsAt.toISOString(),priceMinor:price,autoRenew:false};
}
export async function pauseRiderPlus(tx:Tx,userId:string,pause:boolean){
 await lockMember(tx,userId);const row=await riderMembership(tx,userId),now=new Date();if(!row)throw new AppError('NOT_FOUND','No Rider Plus membership found.',404);
 if(pause){if(row.pausedAt)return{paused:true};if(!row.active)throw new AppError('CONFLICT','This membership has expired.',409);await storeWindow(tx,row);await tx.driveRiderPlusSubscription.update({where:{userId},data:{pausedAt:now}});return{paused:true};}
 if(!row.pausedAt)return{paused:false};const elapsed=+now-+row.pausedAt;
 await tx.driveRiderPlusSubscription.update({where:{userId},data:{pausedAt:null,endsAt:new Date(+row.endsAt+elapsed),windowEnd:new Date(+row.windowEnd+elapsed)}});return{paused:false};
}
export async function reserveRiderPlus(tx:Tx,input:{rideId:string;userId:string;payerUserId:string;fareMinor:bigint;currency:string;premium:boolean;promotionSelected:boolean}){
 if(input.currency!=='NGN'||!await tx.driveRiderPlusSubscription.findUnique({where:{userId:input.userId}}))return;await lockMember(tx,input.userId);const row=await riderMembership(tx,input.userId);if(!row?.active)return;
 await storeWindow(tx,row);
 const rate=input.premium?row.config.premiumCashbackBps:row.config.cashbackBps;
 const cashback=input.promotionSelected?0n:riderPlusCashback(input.fareMinor,rate,BigInt(row.config.monthlyCashbackCapMinor)-row.cashbackUsedMinor);
 if(cashback>0n)await transferWallet(tx,{reference:'rider-plus-reserve:'+input.rideId,kind:'DRIVE_RIDER_PLUS_RESERVE',currency:'NGN',amountMinor:cashback,sourceOwner:allowance(input.userId),destinationOwner:'drive-rider-plus-trip:'+input.rideId,description:'Protect Rider Plus cashback until this ride finishes'});
 await tx.driveRiderPlusTrip.create({data:{rideId:input.rideId,userId:input.userId,payerUserId:input.payerUserId,cashbackMinor:cashback,windowStart:row.windowStart}});
 await tx.driveRiderPlusSubscription.update({where:{userId:input.userId},data:{cashbackUsedMinor:{increment:cashback}}});
 if(row.config.priorityMatching)await tx.driveRide.update({where:{id:input.rideId},data:{riderPlusPriority:true}});
}
export async function finishRiderPlus(tx:Tx,input:{rideId:string;completed:boolean}){
 const trip=await tx.driveRiderPlusTrip.findUnique({where:{rideId:input.rideId}});if(!trip||trip.status!=='RESERVED')return;
 if(trip.cashbackMinor>0n){
  // Lock before a cancellation restores a membership allowance.
  if(!input.completed)await lockMember(tx,trip.userId);
  await transferWallet(tx,{reference:'rider-plus-'+(input.completed?'cashback:':'return:')+input.rideId,kind:input.completed?'DRIVE_RIDER_PLUS_CASHBACK':'DRIVE_RIDER_PLUS_RETURN',currency:'NGN',amountMinor:trip.cashbackMinor,sourceOwner:'drive-rider-plus-trip:'+input.rideId,destinationOwner:input.completed?'user:'+trip.payerUserId:allowance(trip.userId),...(input.completed?{destinationUserId:trip.payerUserId}:{}),description:input.completed?'Rider Plus cashback to the Wallet that paid this completed ride':'Return unused cashback after a cancelled ride'});
  if(!input.completed){const row=await riderMembership(tx,trip.userId);if(row&&+row.windowStart===+trip.windowStart)await tx.driveRiderPlusSubscription.update({where:{userId:trip.userId},data:{cashbackUsedMinor:{decrement:trip.cashbackMinor}}});}
 }
 await tx.driveRiderPlusTrip.update({where:{rideId:trip.rideId},data:{status:input.completed?'CREDITED':'RELEASED'}});
}
type CancellationView={role:string;feeBps:number;feeMinor:number;riderReturnedMinor:number;fareMinor:number;currency:string};
export async function riderCancellationBenefit<T extends CancellationView>(tx:Tx,ride:{id:string;riderUserId:string;status:string},userId:string,review:T){
 const base={...review,plusWaiver:false,plusCancellationsRemaining:0};
 if(review.role!=='RIDER'||review.feeMinor===0||review.currency!=='NGN'||ride.riderUserId!==userId||!['REQUESTED','MATCHING','ACCEPTED','DRIVER_ARRIVING','DRIVER_ARRIVED','WAITING','RIDER_VERIFIED'].includes(ride.status))return base;
 const trip=await tx.driveRiderPlusTrip.findUnique({where:{rideId:ride.id}}),row=await riderMembership(tx,userId);
 if(!trip||!row?.active||row.cancellationsUsed>=row.config.monthlyCancellations)return base;
 return{...base,plusWaiver:true,plusCancellationsRemaining:row.config.monthlyCancellations-row.cancellationsUsed,feeBps:0,feeMinor:0,riderReturnedMinor:review.fareMinor};
}
export async function consumeRiderCancellation(tx:Tx,rideId:string,userId:string){
 await lockMember(tx,userId);const row=await riderMembership(tx,userId),trip=await tx.driveRiderPlusTrip.findUnique({where:{rideId}});
 if(!row?.active||!trip||trip.userId!==userId||trip.cancellationWaived||row.cancellationsUsed>=row.config.monthlyCancellations)throw new AppError('CONFLICT','The Rider Plus cancellation allowance changed. Review the fee and request a new code.',409);
 await storeWindow(tx,row);await tx.driveRiderPlusSubscription.update({where:{userId},data:{cancellationsUsed:{increment:1}}});await tx.driveRiderPlusTrip.update({where:{rideId},data:{cancellationWaived:true}});
}
export async function riderPlusBudget(tx:Tx){const account=await walletAccount(tx,POOL,'NGN');return minorNumber(await ledgerBalance(tx,account.account.id));}
