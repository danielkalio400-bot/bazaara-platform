import type {FastifyInstance} from 'fastify';
import {db} from '@bazaara/db';
import {z} from 'zod';
import {requireAuth,requireNativeScope} from '../auth.js';
import {AppError} from '../errors.js';
import {env} from '../config.js';
import {TERMINAL} from './domain.js';
export async function driveCampaignDestinationRoutes(app:FastifyInstance){
 app.get('/v1/drive/campaigns/:id/destination',async(req,reply)=>{
  reply.header('Cache-Control','private, no-store');
  const actor=await requireAuth(req),{id}=z.object({id:z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/)}).parse(req.params);
  const {role,notificationId}=z.object({role:z.enum(['RIDER','DRIVER']),notificationId:z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/)}).strict().parse(req.query);
  if(actor.channel==='NATIVE')requireNativeScope(actor,role==='DRIVER'?'drive.driver':'drive.rider');
  const [user,notice,campaign]=await Promise.all([
   db.user.findUnique({where:{id:actor.userId},select:{region:true,status:true}}),
   db.notification.findFirst({where:{id:notificationId,userId:actor.userId,resourceType:'DriveCampaign',resourceId:id,category:'DRIVE_PROMOTIONS_'+role},select:{id:true}}),
   db.driveCampaign.findFirst({where:{id,market:env.REGION,approvedBy:{not:null},audience:{in:[role,'BOTH']}},select:{id:true,title:true,body:true,terms:true,startsAt:true,endsAt:true,state:true,kind:true}}),
  ]);
  if(!notice||!campaign||user?.region!==env.REGION||user.status!=='ACTIVE')throw new AppError('NOT_FOUND','This campaign notification is unavailable for this account.',404);
  if(await db.driveRide.count({where:{OR:[{riderUserId:actor.userId},{driverUserId:actor.userId}],status:{notIn:TERMINAL}}}))return{deferred:true,campaign:null,acceptsNewBookings:false};
  // A tap reads the published record even after expiry, withdrawal or opt-out.
  // It never claims an offer, attributes a booking or authorizes a payment.
  return{deferred:false,campaign,acceptsNewBookings:false};
 });
}
