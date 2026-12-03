import type {Prisma} from '@bazaara/db';
import {AppError} from '../errors.js';
export function isDriveSafetyCase(row:{channel:string;context:unknown}){
 const context=row.context as {topic?:unknown}|null;
 return row.channel==='DRIVE'&&context?.topic==='safety';
}
export async function assertIndependentDriveReview(tx:Prisma.TransactionClient,input:{actorId:string;reporterId:string;riderId?:string|null;driverId?:string|null;investigatorId?:string|null;safety:boolean}){
 if([input.reporterId,input.riderId,input.driverId].includes(input.actorId))throw new AppError('FORBIDDEN','An independent reviewer must decide this Drive case.',403);
 if(!input.safety)return;
 if(input.investigatorId===input.actorId)throw new AppError('FORBIDDEN','A separate supervisor must review the safety investigator’s decision.',403);
 const supervisor=await tx.userRole.findFirst({where:{userId:input.actorId,organizationId:null,user:{status:'ACTIVE'},role:{permissions:{some:{permission:{key:'admin.feature_flags'}}}}},select:{id:true}});
 if(!supervisor)throw new AppError('FORBIDDEN','An authorized supervisor must review closure of a Drive safety case.',403);
}
export async function assertDriveSupportClosure(tx:Prisma.TransactionClient,row:{channel:string;userId:string;assignedToUserId:string|null;driveRideId:string|null;context:unknown},actorId:string){
 if(row.channel!=='DRIVE')return;
 const ride=row.driveRideId?await tx.driveRide.findUnique({where:{id:row.driveRideId},select:{riderUserId:true,driverUserId:true}}):null;
 await assertIndependentDriveReview(tx,{actorId,reporterId:row.userId,riderId:ride?.riderUserId,driverId:ride?.driverUserId,investigatorId:row.assignedToUserId,safety:isDriveSafetyCase(row)});
}
