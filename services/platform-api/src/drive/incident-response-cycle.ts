import {randomUUID} from 'node:crypto';
import type {Prisma} from '@bazaara/db';
export function driveResponseCycle(context:unknown){const value=(context as {responseCycle?:unknown}|null)?.responseCycle;return typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value)?value:'';}
export async function beginDriveResponseCycle(tx:Prisma.TransactionClient,row:{id:string;channel:string;context:unknown},actorId:string){
 if(row.channel!=='DRIVE')return;
 const context=row.context&&typeof row.context==='object'&&!Array.isArray(row.context)?row.context as Prisma.InputJsonObject:{};
 const cycle=randomUUID();await tx.supportCase.update({where:{id:row.id},data:{context:{...context,responseCycle:cycle}}});
 await tx.auditLog.create({data:{actorUserId:actorId,action:'drive.support.response.reopened',resourceType:'SupportCase',resourceId:row.id,metadata:{cycle,configuredDeadlineUnchanged:true}}});
}
