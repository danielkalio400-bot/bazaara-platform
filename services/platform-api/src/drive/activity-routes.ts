import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db,Prisma} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requireDriveDriverScope} from './access.js';
import {AppError} from '../errors.js';
import {rideView,pricingForDriver} from './views.js';
import {activityQuery,readActivityCursor,activityCursor,activityAmounts} from './activity-policy.js';
export async function driveActivityRoutes(app:FastifyInstance){
 app.get('/v1/drive/activity',async request=>{
  const auth=await requireAuth(request),q=activityQuery.parse(request.query);
  if(q.role==='DRIVER')requireDriveDriverScope(auth);else if(auth.channel==='NATIVE')requireNativeScope(auth,'drive.rider');
  let cursor;try{cursor=readActivityCursor(q.cursor);}catch{throw new AppError('BAD_REQUEST','Invalid activity cursor.',400);}
  const where:Prisma.DriveRideWhereInput={...(q.role==='DRIVER'?{driverUserId:auth.userId}:{riderUserId:auth.userId}),...(q.status==='ACTIVE'?{status:{notIn:['COMPLETED','CANCELLED']}}:q.status!=='ALL'?{status:q.status}:{}),...(q.purpose!=='ALL'?{tripPurpose:q.purpose}:{}),...(q.from||q.to?{createdAt:{...(q.from?{gte:new Date(q.from)}:{}),...(q.to?{lt:new Date(q.to)}:{})}}:{}),...(cursor?{OR:[{createdAt:{lt:new Date(cursor.at)}},{createdAt:new Date(cursor.at),id:{lt:cursor.id}}]}:{})};
  const rows=await db.driveRide.findMany({where,include:{quote:true,fareHold:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:q.limit+1});
  const page=rows.slice(0,q.limit),ratings=page.length?await db.driveRideRating.findMany({where:{rideId:{in:page.map(r=>r.id)},authorId:auth.userId},select:{rideId:true,stars:true}}):[],stars=new Map(ratings.map(r=>[r.rideId,r.stars]));
  return{rides:page.map(row=>({ride:rideView(row),pickup:row.quote.pickup,dropoff:row.quote.dropoff,pricing:pricingForDriver(row.quote,row.platformFeeBps),amounts:activityAmounts(row,row.fareHold),rating:stars.get(row.id)??null,canRate:row.status==='COMPLETED'&&!!row.completedAt&&+row.completedAt>Date.now()-7*86400000})),nextCursor:rows.length>q.limit?activityCursor(page[page.length-1]!):null};
 });
 app.patch('/v1/drive/activity/:id/purpose',async request=>{
  const auth=await requireAuth(request);if(auth.channel==='NATIVE')requireNativeScope(auth,'drive.rider');
  const{id}=z.object({id:z.string().min(1).max(120)}).parse(request.params),{purpose}=z.object({purpose:z.enum(['PERSONAL','WORK'])}).strict().parse(request.body);
  const result=await db.driveRide.updateMany({where:{id,riderUserId:auth.userId,status:{in:['COMPLETED','CANCELLED']}},data:{tripPurpose:purpose}});
  if(!result.count)throw new AppError('NOT_FOUND','Completed or cancelled trip not found.',404);
  return{saved:true,purpose};
 });
}
