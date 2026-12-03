import {campaignAreaMatches} from './campaign-audience.js';
import {campaignWithinLimits} from './campaign-limits.js';
import {db} from '@bazaara/db';
import {env} from '../config.js';
import {queueNotificationTx} from '../notifications/service.js';
import {driveTransaction} from './transactions.js';
import {campaignIsActive,campaignLanguageMatches} from './campaign-policy.js';
import {settingsSchema} from './settings.js';
import {TERMINAL} from './domain.js';

export async function runDriveCampaignPass(now=new Date()) {
 const campaigns=await db.driveCampaign.findMany({where:{market:env.REGION,state:'APPROVED',startsAt:{lte:now},endsAt:{gt:now}}});
 let queued=0;
 for(const campaign of campaigns){
  let cursor: {userId_role:{userId:string;role:string}}|undefined;
  for(;;){
   const recipients=await db.driveUserPreference.findMany({where:{role:{in:campaign.audience==='BOTH'?['RIDER','DRIVER']:[campaign.audience]},user:{region:campaign.market,status:'ACTIVE'}},orderBy:[{userId:'asc'},{role:'asc'}],take:100,...(cursor?{cursor,skip:1}:{})});
   for(const recipient of recipients){
    const result=await driveTransaction(async tx=>{
     const current=await tx.driveCampaign.findUnique({where:{id:campaign.id}});
     if(!current||!campaignIsActive(current,now))return false;
     const preference=await tx.driveUserPreference.findUnique({where:{userId_role:{userId:recipient.userId,role:recipient.role}}});
     const settings=settingsSchema.safeParse(preference?.settings??{});
     if(!settings.success||!settings.data.promotions||!campaignLanguageMatches(current.deliveryPolicy,settings.data.language))return false;
     if(!await campaignAreaMatches(tx,current,recipient.userId,recipient.role,undefined,now))return false;
     if(!await campaignWithinLimits(tx,recipient.userId,recipient.role,current.deliveryPolicy,current.market,'PUSH',now))return false;
     if(await tx.driveCampaignDelivery.findUnique({where:{campaignId_userId_role:{campaignId:campaign.id,userId:recipient.userId,role:recipient.role}}}))return false;
     if(await tx.driveRide.findFirst({where:{OR:[{riderUserId:recipient.userId},{driverUserId:recipient.userId}],status:{notIn:TERMINAL}},select:{id:true}}))return false;
     const notification=await queueNotificationTx(tx,{userId:recipient.userId,category:'DRIVE_PROMOTIONS_'+recipient.role,title:current.title,body:current.body,resourceType:'DriveCampaign',resourceId:current.id,channels:['IN_APP','PUSH'],mandatory:false});
     await tx.driveCampaignDelivery.create({data:{campaignId:current.id,userId:recipient.userId,role:recipient.role,notificationId:notification.id}});
     return true;
    });
    if(result)queued++;
   }
   if(recipients.length<100)break;
   const last=recipients.at(-1)!;cursor={userId_role:{userId:last.userId,role:last.role}};
  }
 }
 return {queued};
}
export function startDriveCampaignWorker(log:{warn:(...args:unknown[])=>void}){
 let stopped=false,running=false;
 async function tick(){if(stopped||running)return;running=true;try{await runDriveCampaignPass();}catch{log.warn('Drive campaign delivery will retry.');}finally{running=false;}}
 const timer=setInterval(()=>void tick(),60000);timer.unref();void tick();
 return()=>{stopped=true;clearInterval(timer);};
}
