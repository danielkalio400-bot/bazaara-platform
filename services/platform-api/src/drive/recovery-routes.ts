import {activeAssistance} from './assistance-policy.js';
import {readAssignedIdentity} from './assigned-identity.js';
import {env} from '../config.js';
import {createHash} from 'node:crypto';import type {FastifyInstance} from 'fastify';import {z} from 'zod';import {requireAuth,requireNativeScope} from '../auth.js';import {AppError} from '../errors.js';import {driveTransaction} from './transactions.js';import {TERMINAL} from './domain.js';
export async function driveRecoveryRoutes(app:FastifyInstance){app.get('/v1/drive/rides/:id/recovery-snapshot',async(req,reply)=>{
 const auth=await requireAuth(req),{id}=z.object({id:z.string().min(1).max(120)}).parse(req.params);reply.header('Cache-Control','private, no-store');
 const result=await driveTransaction(async tx=>{const ride=await tx.driveRide.findUnique({where:{id},include:{quote:{select:{pickup:true,dropoff:true,totalMinor:true,currency:true}},events:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:{id:true}}}});
 if(!ride||![ride.riderUserId,ride.driverUserId].includes(auth.userId))throw new AppError('NOT_FOUND','Trip not found.',404);
 const role=ride.riderUserId===auth.userId?'RIDER':'DRIVER';if(auth.channel==='NATIVE')requireNativeScope(auth,role==='RIDER'?'drive.rider':'drive.driver');
 const readable=(value:unknown)=>({label:value&&typeof value==='object'&&!Array.isArray(value)&&typeof (value as {label?:unknown}).label==='string'?String((value as {label:string}).label).slice(0,240):'Location label unavailable'});
 const assignmentEvents=await tx.driveRideEvent.findMany({where:{rideId:ride.id,type:'DRIVER_ASSIGNED'},orderBy:[{createdAt:'asc'},{id:'asc'}],select:{type:true,payload:true}});
 const assignedIdentity=readAssignedIdentity(ride.driverUserId,assignmentEvents);
 const pickup=readable(ride.quote.pickup),dropoff=readable(ride.quote.dropoff);
 const version=createHash('sha256').update(JSON.stringify([ride.id,ride.updatedAt.toISOString(),ride.events[0]?.id??null,ride.status,pickup,dropoff,ride.quote.totalMinor.toString(),ride.quote.currency,assignedIdentity])).digest('hex');
 const confirmedAt=new Date();
 return{cacheExpiresAt:!TERMINAL.includes(ride.status)&&env.DRIVE_RECOVERY_CACHE_TTL_SECONDS>0?new Date(+confirmedAt+env.DRIVE_RECOVERY_CACHE_TTL_SECONDS*1000).toISOString():null,tripId:ride.id,version,confirmedAt:confirmedAt.toISOString(),tripUpdatedAt:ride.updatedAt.toISOString(),status:ride.status,assignedIdentity,assignmentStatus:assignedIdentity?'CAPTURED_AT_ACCEPTANCE':ride.driverUserId?'HISTORICAL_ASSIGNMENT_UNAVAILABLE':'NOT_ASSIGNED',terminal:TERMINAL.includes(ride.status),role:role as 'RIDER'|'DRIVER',pickup,dropoff,acceptedFare:{amountMinor:ride.quote.totalMinor.toString(),currency:ride.quote.currency},pickupVerified:Boolean(ride.pickupVerifiedAt),dropoffVerified:Boolean(ride.dropoffVerifiedAt),readOnly:true};
 });
 // Optional directory reads use a separate connection: a failed policy query
 // must not poison the authoritative trip snapshot transaction.
 let assistance:Awaited<ReturnType<typeof activeAssistance>>=null;
 try{assistance=await activeAssistance(result.role);}catch{req.log.warn('Optional regional assistance contacts could not be confirmed.');}
 const cacheExpiresAt=result.cacheExpiresAt&&assistance?new Date(Math.min(Date.parse(result.cacheExpiresAt),Date.parse(assistance.expiresAt))).toISOString():result.cacheExpiresAt;
 return {...result,version:createHash('sha256').update(JSON.stringify([result.version,assistance])).digest('hex'),cacheExpiresAt,assistance};
});}
