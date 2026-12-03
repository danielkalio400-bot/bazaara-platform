import {db, type DriveRide, type DrivePricingQuote} from '@bazaara/db';
import {queueNotificationTx} from '../notifications/service.js';
import {driveCommand} from './finance.js';
import {CURRENT_WAITING_TERMS, LEGACY_WAITING_TERMS, snapshotWaitingTerms} from './domain.js';
export async function runDriveReminderPass(now=new Date()) {
  const expiredCodes=await db.driveCancellationChallenge.findMany({where:{notificationId:{not:null},notification:{body:{not:'This cancellation code is no longer valid.'}},OR:[{expiresAt:{lte:now}},{usedAt:{not:null}},{ride:{status:{in:['COMPLETED','CANCELLED']}}}]},select:{notificationId:true},take:500});
  const expiredIds=expiredCodes.flatMap(row=>row.notificationId?[row.notificationId]:[]);
  if(expiredIds.length)await db.$transaction(async tx=>{await tx.notification.updateMany({where:{id:{in:expiredIds},body:{not:'This cancellation code is no longer valid.'}},data:{body:'This cancellation code is no longer valid.',readAt:now}});await tx.notificationDelivery.updateMany({where:{notificationId:{in:expiredIds},status:{in:['PENDING','FAILED']}},data:{status:'SUPPRESSED',destination:null}});});
  let documentCount=0, waitingCount=0, cursor:string|undefined;
  for(;;) {
    const documents=await db.driveDriverDocument.findMany({where:{status:'APPROVED',expiresAt:{gte:new Date(now.getTime()-86400000),lte:new Date(now.getTime()+30*86400000)}},include:{driverProfile:{select:{userId:true}}},orderBy:{id:'asc'},take:200,...(cursor?{cursor:{id:cursor},skip:1}:{})});
    for(const doc of documents){
      const days=Math.max(0,Math.ceil((doc.expiresAt!.getTime()-now.getTime())/86400000)), band=[0,1,3,7,14,30].find(n=>days<=n)!;
      await driveCommand({actorId:doc.driverProfile.userId,scope:'document-reminder',key:doc.id+':'+doc.expiresAt!.getTime()+':'+band,payload:{documentId:doc.id,band},execute:async tx=>{await queueNotificationTx(tx,{userId:doc.driverProfile.userId,category:'DRIVE_DOCUMENTS',title:days===0?'Driver document expires today':'Driver document renewal',body:`Your ${doc.type.toLowerCase().replaceAll('_',' ')} expires on ${doc.expiresAt!.toISOString().slice(0,10)}. Submit a current document for review.`,resourceType:'DriveDriverDocument',resourceId:doc.id,channels:['IN_APP','PUSH'],mandatory:false});return{queued:true};}});documentCount++;
    }
    if(documents.length<200)break;cursor=documents.at(-1)!.id;
  }
  cursor=undefined;
  for(;;){
    const earliest=Math.min(CURRENT_WAITING_TERMS.freeMinutes,LEGACY_WAITING_TERMS.freeMinutes)*60000;
    const rides:(DriveRide & {quote:DrivePricingQuote})[]=await db.driveRide.findMany({where:{status:{in:['DRIVER_ARRIVED','WAITING']},arrivedAt:{lte:new Date(now.getTime()-earliest)},riderNotifiedAt:{lte:new Date(now.getTime()-earliest)}},include:{quote:true},orderBy:{id:'asc'},take:200,...(cursor?{cursor:{id:cursor},skip:1}:{})});
    for(const ride of rides){
      const terms=snapshotWaitingTerms(ride.quote.pricingSnapshot);
      if(!ride.arrivedAt||!ride.riderNotifiedAt||now.getTime()<Math.max(+ride.arrivedAt,+ride.riderNotifiedAt)+terms.freeMinutes*60000)continue;
      await driveCommand({actorId:ride.riderUserId,scope:'waiting-reminder',key:'waiting:'+ride.id,payload:{rideId:ride.id},execute:async tx=>{const current=await tx.driveRide.findUnique({where:{id:ride.id}});if(!current||!['DRIVER_ARRIVED','WAITING'].includes(current.status)||!current.arrivedAt||!current.riderNotifiedAt||now.getTime()<Math.max(+current.arrivedAt,+current.riderNotifiedAt)+terms.freeMinutes*60000)return{queued:false};for(const [userId,role] of [[ride.riderUserId,'RIDER'],[ride.driverUserId,'DRIVER']] as const)if(userId)await queueNotificationTx(tx,{userId,category:'DRIVE_WAITING_'+role,title:'Free waiting period ended',body:`${terms.freeMinutes} free minutes have passed since verified arrival and notification. Waiting is ₦${terms.perMinuteMinor/100}/min, capped at ₦${(terms.capMinor/100).toLocaleString('en-NG')}, and requires the rider’s Wallet authorization.`,resourceType:'DriveRide',resourceId:ride.id,channels:['IN_APP','PUSH'],mandatory:false});return{queued:true};}});waitingCount++;
    }
    if(rides.length<200)break;cursor=rides.at(-1)!.id;
  }
  return{documentCount,waitingCount};
}
export function startDriveReminderWorker(input:{log?:{warn:(...args:any[])=>void}}={}){
  let stopped=false,running=false;const tick=async()=>{if(stopped||running)return;running=true;try{await runDriveReminderPass();}catch{input.log?.warn('Drive reminders will retry.');}finally{running=false;}};
  const timer=setInterval(()=>void tick(),60000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};
}
