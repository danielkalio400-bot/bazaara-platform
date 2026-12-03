import {z} from 'zod';
import type {Prisma} from '@bazaara/db';
import {campaignDeliveryPolicy} from './campaign-policy.js';
import {readServiceAreas} from './service-areas.js';
import {distanceMeters} from './domain.js';
export const campaignPointSchema=z.object({latitude:z.coerce.number().min(-90).max(90),longitude:z.coerce.number().min(-180).max(180)});
type Store=Pick<Prisma.TransactionClient,'regionalConfig'|'driveDriverProfile'>;
export async function campaignAreaMatches(store:Store,campaign:{deliveryPolicy:unknown;market:string},userId:string,role:string,point?:{latitude:number;longitude:number},now=new Date()){
 if(campaign.deliveryPolicy==null)return true;
 const parsed=campaignDeliveryPolicy.safeParse(campaign.deliveryPolicy);if(!parsed.success)return false;
 const ids=parsed.data.serviceAreaIds;if(!ids.length)return true;
 let location=point;
 if(!location&&role==='DRIVER'){
  const driver=await store.driveDriverProfile.findUnique({where:{userId},select:{currentLatitude:true,currentLongitude:true,lastLocationAt:true,locationMocked:true,locationAccuracyMeters:true}});
  if(driver?.currentLatitude!=null&&driver.currentLongitude!=null&&driver.lastLocationAt&&+now-+driver.lastLocationAt<300000&&!driver.locationMocked&&driver.locationAccuracyMeters!=null&&driver.locationAccuracyMeters<=100)
   location={latitude:driver.currentLatitude,longitude:driver.currentLongitude};
 }
 if(!location)return false;
 const areas=await readServiceAreas(store,campaign.market);
 return Boolean(areas?.some(area=>ids.includes(area.id)&&area.enabled&&(!area.restrictedUntil||Date.parse(area.restrictedUntil)<=+now)&&distanceMeters(location!,area)<=area.radiusMeters));
}
