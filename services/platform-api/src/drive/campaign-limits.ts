import type {Prisma} from '@bazaara/db';
import {campaignDeliveryPolicy,campaignDayStart,campaignQuietUntil} from './campaign-policy.js';
/** The claim/delivery runs inside the existing serializable command transaction. */
export async function campaignWithinLimits(tx:Prisma.TransactionClient,userId:string,role:string,policy:unknown,market:string,surface:'POPUP'|'PUSH',now=new Date()){
 if(policy==null)return true;
 const parsed=campaignDeliveryPolicy.safeParse(policy);if(!parsed.success||campaignQuietUntil(policy,market,now))return false;
 const {minimumGapMinutes,maximumPerDay}=parsed.data;
 const since=new Date(Math.min(+campaignDayStart(market,now),+now-minimumGapMinutes*60000));
 const dates=surface==='POPUP'
  ?(await tx.driveCampaignInteraction.findMany({where:{userId,role,claimedAt:{gte:since}},select:{claimedAt:true}})).map(r=>r.claimedAt)
  :(await tx.driveCampaignDelivery.findMany({where:{userId,role,deliveredAt:{gte:since}},select:{deliveredAt:true}})).map(r=>r.deliveredAt);
 return dates.filter(d=>+d>=+campaignDayStart(market,now)).length<maximumPerDay&&!dates.some(d=>+d>+now-minimumGapMinutes*60000);
}
