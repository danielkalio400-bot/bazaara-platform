import type {FastifyInstance} from 'fastify';import {db} from '@bazaara/db';import {z} from 'zod';import {env} from '../config.js';import {requirePermission} from '../authorization.js';import {AppError} from '../errors.js';import {driveTransaction} from './transactions.js';import {reconcileCostumeBooking} from './costume-reconciliation.js';
export async function driveCostumeReconciliationRoutes(app:FastifyInstance){
 app.get('/v1/admin/drive/costumes/reconciliation',async(req,reply)=>{
 const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'payout.manage');reply.header('Cache-Control','private, no-store');
 const query=z.object({cursor:z.string().min(1).max(100).optional(),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict().parse(req.query);
 return driveTransaction(async tx=>{
 const where={stock:{centre:{market:env.REGION}}};if(query.cursor&&!await tx.driveCostumeBooking.findFirst({where:{id:query.cursor,...where},select:{id:true}}))throw new AppError('NOT_FOUND','Regional reconciliation cursor not found.',404);
 const rows=await tx.driveCostumeBooking.findMany({where,orderBy:{id:'asc'},take:query.limit+1,...(query.cursor?{cursor:{id:query.cursor},skip:1}:{})}),page=rows.slice(0,query.limit);
 const references=page.flatMap(row=>['costume-driver:','costume-subsidy:','costume-driver-refund:','costume-subsidy-reversal:'].map(prefix=>prefix+row.id));
 const journals=await tx.ledgerTransaction.findMany({where:{reference:{in:references}},include:{entries:{include:{account:{select:{currency:true,wallet:{select:{ownerKey:true}}}}}}}});
 const items=page.map(row=>({...reconcileCostumeBooking(row,journals),bookingStatus:row.status}));
 await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.costume.reconciliation.viewed',resourceType:'DriveCostumeReconciliation',requestId:req.id,metadata:{region:env.REGION,count:items.length,variances:items.filter(row=>row.status==='VARIANCE').length}}});
 return {items,nextCursor:rows.length>query.limit?page.at(-1)!.id:null,scope:'Driver payment, Bazaara contribution and matched refunds only. Supplier settlement and global escrow balance are not certified. No money is moved.'};
 });
 });
}
