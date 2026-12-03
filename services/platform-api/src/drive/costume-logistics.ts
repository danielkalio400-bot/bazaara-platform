import type {FastifyRequest} from 'fastify';
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {Prisma} from '@bazaara/db';
import {z} from 'zod';
import {env} from '../config.js';
import {AppError} from '../errors.js';
export const logisticsId=z.string().min(1).max(100);
export const logisticsReason=z.string().trim().min(10).max(500);
export const logisticsEvidence=z.string().trim().min(5).max(500);
export const logisticsKey=(req:FastifyRequest)=>z.string().min(8).max(120).parse(req.headers['idempotency-key']);
export const logisticsParam=(req:FastifyRequest)=>z.object({id:logisticsId}).parse(req.params).id;
export function conflict(message:string):never{throw new AppError('CONFLICT',message,409);}
export function removalToken(id:string,version:number){
 if(!env.DRIVE_PIN_ENCRYPTION_KEY)throw new AppError('CONFIGURATION_REQUIRED','Secure removal check-in is unavailable.',503);
 return createHmac('sha256',env.DRIVE_PIN_ENCRYPTION_KEY).update('drive-costume-return:'+id+':'+version).digest('base64url');
}
export function checkRemovalToken(id:string,version:number,token:string|undefined){
 const expected=Buffer.from(removalToken(id,version)),actual=Buffer.from(token??'');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new AppError('FORBIDDEN','Removal pass is invalid or already used.',403);
}
export async function creditKit(tx:Prisma.TransactionClient,centreId:string,packageId:string,size:string,quantity:number){
 if(!Number.isSafeInteger(quantity)||quantity<0)conflict('Invalid reconciled quantity.');
 if(!quantity)return;
 return tx.driveCostumeStock.upsert({where:{centreId_packageId_size:{centreId,packageId,size}},create:{centreId,packageId,size,available:quantity},update:{available:{increment:quantity}}});
}
export async function releaseSlot(tx:Prisma.TransactionClient,id:string){
 const changed=await tx.driveCostumeSlot.updateMany({where:{id,reserved:{gt:0}},data:{reserved:{decrement:1}}});
 if(changed.count!==1)conflict('Appointment capacity needs reconciliation.');
}
export async function logisticsAudit(tx:Prisma.TransactionClient,req:FastifyRequest,actorId:string,type:string,id:string,action:string,metadata:Prisma.InputJsonObject){
 await tx.auditLog.create({data:{actorUserId:actorId,resourceType:type,resourceId:id,action,requestId:req.id,metadata}});
}
