import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {logisticsId,logisticsReason,logisticsKey,logisticsParam,conflict,creditKit,logisticsAudit} from './costume-logistics.js';
const base='/v1/admin/drive/costumes/transfers';
const requestInput=z.object({stockId:logisticsId,destinationCentreId:logisticsId,quantity:z.number().int().min(1).max(1000),reason:logisticsReason}).strict();
const decisionInput=z.object({version:z.number().int().positive(),action:z.enum(['APPROVE','DISPATCH','RECEIVE','REPORT_RECEIPT','RECONCILE','CANCEL']),reason:logisticsReason,handoverReference:z.string().trim().min(5).max(160).optional(),receivedQuantity:z.number().int().min(0).max(1000).optional(),quarantinedQuantity:z.number().int().min(0).max(1000).optional(),discrepancyConfirmed:z.boolean().optional(),lossApprovalReference:z.string().trim().min(5).max(160).optional()}).strict();
export async function driveCostumeTransferRoutes(app:FastifyInstance){
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');return {transfers:await db.driveCostumeTransfer.findMany({where:{source:{centre:{market:env.REGION}}},include:{source:{include:{centre:true,package:true}},destination:true},orderBy:{createdAt:'desc'},take:200})};});
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),input=requestInput.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.transfer.request',key:logisticsKey(req),payload:input,execute:async tx=>{
   const source=await tx.driveCostumeStock.findUnique({where:{id:input.stockId},include:{centre:true,package:true}}),destination=await tx.driveCostumeCentre.findUnique({where:{id:input.destinationCentreId}});
   if(!source||!destination||!source.centre.active||!destination.active||source.centre.market!==env.REGION||destination.market!==env.REGION||source.centreId===destination.id||!source.package.approved||source.available<input.quantity)conflict('Choose distinct active regional centres and sufficient approved stock.');
   const row=await tx.driveCostumeTransfer.create({data:{sourceStockId:source.id,destinationCentreId:destination.id,quantity:input.quantity,requestedBy:actor.userId,reason:input.reason}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeTransfer',row.id,'drive.costume.transfer.request',input);return {id:row.id,status:row.status,version:row.version};
  }});
 });
 app.post(base+'/:id',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),id=logisticsParam(req),input=decisionInput.parse(req.body);
  if(input.action==='RECONCILE')await requirePermission(req,'admin.feature_flags');
  return driveCommand({actorId:actor.userId,scope:'drive.costume.transfer:'+id,key:logisticsKey(req),payload:input,execute:async tx=>{
   const row=await tx.driveCostumeTransfer.findUnique({where:{id},include:{source:{include:{centre:true,package:true}},destination:true}});
   if(!row||row.version!==input.version||row.source.centre.market!==env.REGION||row.destination.market!==env.REGION)conflict('Refresh this regional transfer before acting.');
   let status:string,receipt:{receivedQuantity:number;quarantinedQuantity:number;missingQuantity:number}|undefined;
   if(input.action==='APPROVE'){
    if(row.status!=='REQUESTED'||row.requestedBy===actor.userId)conflict('A separate operator must approve the request.');status='APPROVED';
   }else if(input.action==='DISPATCH'){
    if(row.status!=='APPROVED'||!row.source.package.approved||!row.source.centre.active||!row.destination.active||!input.handoverReference)conflict('Dispatch requires approval, active centres and a handover reference.');
    const taken=await tx.driveCostumeStock.updateMany({where:{id:row.sourceStockId,available:{gte:row.quantity}},data:{available:{decrement:row.quantity}}});if(taken.count!==1)conflict('Stock is no longer available.');status='IN_TRANSIT';
   }else if(input.action==='RECEIVE'||input.action==='REPORT_RECEIPT'){
    if(row.status!=='IN_TRANSIT'||row.dispatchedBy===actor.userId||!row.destination.active||!input.handoverReference||input.receivedQuantity===undefined)conflict('A separate receiving operator must count the goods and record the handover.');
    const received=input.receivedQuantity,quarantine=input.quarantinedQuantity??0;
    if(received>row.quantity||quarantine>received)conflict('Received and quarantined counts exceed the physical transfer.');
    const variance=received!==row.quantity||quarantine>0;
    if(input.action==='RECEIVE'&&variance||variance&&!input.discrepancyConfirmed)conflict('Report and explicitly confirm discrepancies before recording a partial receipt.');
    if(!row.source.package.approved&&received!==quarantine)conflict('Recalled goods must remain quarantined.');
    receipt={receivedQuantity:received,quarantinedQuantity:quarantine,missingQuantity:row.quantity-received};
    await creditKit(tx,row.destinationCentreId,row.source.packageId,row.source.size,received-quarantine);
    if(quarantine)await tx.driveCostumeQuarantine.create({data:{sourceReference:'transfer:'+id,centreId:row.destinationCentreId,packageId:row.source.packageId,size:row.source.size,quantity:quarantine,quarantinedBy:actor.userId,reason:input.reason,evidenceReference:input.handoverReference}});
    status=variance?'RECEIVED_WITH_VARIANCE':'RECEIVED';
   }else if(input.action==='RECONCILE'){
    if(row.status!=='RECEIVED_WITH_VARIANCE'||(row.receivedBy===actor.userId||row.dispatchedBy===actor.userId)||!input.lossApprovalReference)conflict('A separate authorized reviewer must document the discrepancy decision.');
    const pending=await tx.driveCostumeQuarantine.count({where:{sourceReference:'transfer:'+id,status:'QUARANTINED'}});if(pending)conflict('Review quarantined goods before closing this transfer.');status='RECONCILED';
   }else{if(!['REQUESTED','APPROVED'].includes(row.status))conflict('Dispatched goods cannot be cancelled.');status='CANCELLED';}
   const changed=await tx.driveCostumeTransfer.update({where:{id},data:{status,version:{increment:1},...(receipt??{}),...(input.action==='APPROVE'?{approvedBy:actor.userId}:{}),...(input.action==='DISPATCH'?{dispatchedBy:actor.userId,dispatchReference:input.handoverReference,dispatchedAt:new Date()}:{}),...(receipt?{receivedBy:actor.userId,receivedAt:new Date(),receiptReference:input.handoverReference}:{}),...(input.action==='RECONCILE'?{missingResolved:true}:{})}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeTransfer',id,'drive.costume.transfer.'+input.action.toLowerCase(),{before:row.status,after:status,reason:input.reason,handoverReference:input.handoverReference??null,lossApprovalReference:input.lossApprovalReference??null,...(receipt??{}),noFinancialAdjustment:true});return {id,status:changed.status,version:changed.version};
  }});
 });
}
