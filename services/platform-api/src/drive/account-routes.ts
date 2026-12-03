import {driveActivityRoutes} from './activity-routes.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requireAuth} from '../auth.js';
import {requireDriveDriverScope} from './access.js';
import {roleSchema} from './settings.js';
import {rideView,pricingView,pricingForDriver} from './views.js';

export async function driveAccountRoutes(app:FastifyInstance){
 await driveActivityRoutes(app);
 app.get('/v1/drive/account/history',async request=>{
  const auth=await requireAuth(request);
  const {role,limit,purpose}=z.object({role:roleSchema,purpose:z.enum(['PERSONAL','WORK']).optional(),limit:z.coerce.number().int().min(1).max(100).default(100)}).strict().parse(request.query);
  if(role==='DRIVER')requireDriveDriverScope(auth);
  const rows=await db.driveRide.findMany({where:{...(role==='DRIVER'?{driverUserId:auth.userId}:{riderUserId:auth.userId}),status:{in:['COMPLETED','CANCELLED']},...(purpose?{tripPurpose:purpose}:{})},include:{quote:true},orderBy:{createdAt:'desc'},take:limit});
  return{rides:rows.map(row=>({ride:rideView(row),pricing:pricingForDriver(row.quote,row.platformFeeBps),pickup:row.quote.pickup,dropoff:row.quote.dropoff}))};
 });
}
