import {db} from '@bazaara/db';
import {AppError} from '../errors.js';
import {driverPlanCatalogue,driverPlanQuote,driverPlanSelection} from './program-policy.js';
import {driveTransaction} from './transactions.js';
import {transferWallet} from './wallet-ledger.js';

export async function renewDriverPlan(userId:string,now=new Date()) {
  if(!driverPlanCatalogue.purchaseEnabled)return;
  await driveTransaction(async tx=>{
    const plan=await tx.drivePlusSubscription.findUnique({where:{userId}});
    if(!plan?.autoRenew||plan.endsAt>now)return;
    const disable=()=>tx.drivePlusSubscription.update({where:{userId},data:{autoRenew:false}});
    const selected=driverPlanSelection.safeParse({plan:plan.plan,period:plan.period});
    const [driver,account]=await Promise.all([
      tx.driveDriverProfile.findUnique({where:{userId},select:{approvalStatus:true}}),
      tx.user.findUnique({where:{id:userId},select:{status:true}}),
    ]);
    if(!selected.success||driver?.approvalStatus!=='APPROVED'||account?.status!=='ACTIVE'){await disable();return;}
    const quote=driverPlanQuote(selected.data,now);
    if(BigInt(quote.priceMinor)!==plan.priceMinor||quote.commissionBps!==plan.commissionBps){await disable();return;}
    try{
      await transferWallet(tx,{reference:'drive-renew:'+userId+':'+plan.endsAt.toISOString(),kind:'DRIVE_PLUS_SUBSCRIPTION',amountMinor:plan.priceMinor,currency:plan.currency,sourceOwner:'user:'+userId,sourceUserId:userId,destinationOwner:'system:drive-subscriptions',description:'Automatic Driver plan renewal'});
    }catch(cause){
      if(!(cause instanceof AppError)||!['Insufficient available Wallet funds.','Wallet is not active'].includes(cause.message))throw cause;
      await disable();
      return;
    }
    await tx.drivePlusSubscription.update({where:{userId},data:{startsAt:now,endsAt:new Date(quote.endsAt)}});
  });
}

export function startDriverRenewalWorker(log:{warn(message:string):void}) {
  let running=false,stopped=false;
  async function tick(){
    if(running||stopped||!driverPlanCatalogue.purchaseEnabled)return;
    running=true;
    try{
      const plans=await db.drivePlusSubscription.findMany({where:{autoRenew:true,endsAt:{lte:new Date()}},select:{userId:true},orderBy:{endsAt:'asc'},take:100});
      for(const plan of plans){
        if(stopped)break;
        try{await renewDriverPlan(plan.userId);}catch{log.warn('Driver plan renewal will retry.');}
      }
    }catch{log.warn('Driver plan renewal scan will retry.');}
    finally{running=false;}
  }
  const timer=setInterval(()=>void tick(),60_000);
  timer.unref();
  void tick();
  return()=>{stopped=true;clearInterval(timer);};
}
