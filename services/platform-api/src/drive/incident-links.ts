import type {Prisma} from '@bazaara/db';
/** Keep the original incident and its private support thread in one atomic lifecycle. */
export async function syncLinkedDriveIncident(tx:Prisma.TransactionClient,row:{id:string;channel:string;userId:string;driveRideId:string|null;context:unknown},actorId:string,closed:boolean){
 if(row.channel!=='DRIVE'||!row.driveRideId)return;
 const context=row.context as {driveIncidentId?:unknown}|null,id=context?.driveIncidentId;
 if(typeof id!=='string'||!id||id.length>100)return;
 if(closed&&await tx.supportCase.count({where:{id:{not:row.id},channel:'DRIVE',context:{path:['driveIncidentId'],equals:id},status:{notIn:['RESOLVED','CLOSED']}}}))return;
 const changed=await tx.driveIncident.updateMany({where:{id,rideId:row.driveRideId,reporterUserId:row.userId,status:closed?{not:'RESOLVED'}:'RESOLVED'},data:{status:closed?'RESOLVED':'OPEN',...(closed?{reviewedByUserId:actorId,resolution:'Reviewed through linked private support case '+row.id}:{})}});
 if(changed.count)await tx.auditLog.create({data:{actorUserId:actorId,action:closed?'drive.incident.support.resolved':'drive.incident.support.reopened',resourceType:'DriveIncident',resourceId:id,metadata:{supportCaseId:row.id}}});
}
