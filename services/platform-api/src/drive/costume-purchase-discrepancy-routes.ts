import {driveCostumeSupplierReturnRoutes} from './costume-supplier-return-routes.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {logisticsId,logisticsReason,logisticsEvidence,logisticsKey,conflict,logisticsAudit} from './costume-logistics.js';
const base='/v1/admin/drive/costumes/purchases/:id/discrepancies';
const params=z.object({id:logisticsId});
const report=z.object({version:z.number().int().positive(),kind:z.enum(['SHORTAGE','DAMAGED','WRONG_ITEM']),quantity:z.number().int().min(1).max(1000),reference:z.string().trim().min(5).max(160),description:logisticsReason,evidenceReference:logisticsEvidence}).strict();
const resolve=z.object({version:z.number().int().positive(),reason:logisticsReason,resolutionReference:logisticsEvidence}).strict();
export async function driveCostumePurchaseDiscrepancyRoutes(app:FastifyInstance){
 await driveCostumeSupplierReturnRoutes(app);
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),{id}=params.parse(req.params),input=report.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.purchase.discrepancy:'+id,key:logisticsKey(req),payload:input,execute:async tx=>{
   const purchase=await tx.driveCostumePurchase.findUnique({where:{id}});
   if(!purchase||purchase.market!==env.REGION||purchase.version!==input.version||!['ORDERED','PART_RECEIVED'].includes(purchase.status)||[purchase.requestedBy,purchase.orderedBy,purchase.approvedBy].includes(actor.userId))conflict('An independent receiver must report against the current regional outstanding order.');
   const open=await tx.driveCostumePurchaseDiscrepancy.aggregate({where:{purchaseId:id,status:'OPEN'},_sum:{quantity:true}});
   if(input.quantity+(open._sum.quantity??0)>purchase.quantity-purchase.receivedQuantity)conflict('Open discrepancy counts cannot exceed the outstanding order quantity.');
   if(await tx.driveCostumePurchaseDiscrepancy.findUnique({where:{purchaseId_reference:{purchaseId:id,reference:input.reference}}}))conflict('This discrepancy reference is already recorded.');
   const issue=await tx.driveCostumePurchaseDiscrepancy.create({data:{purchaseId:id,kind:input.kind,quantity:input.quantity,reference:input.reference,description:input.description,evidenceReference:input.evidenceReference,reportedBy:actor.userId}});
   const updated=await tx.driveCostumePurchase.update({where:{id},data:{version:{increment:1}}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumePurchaseDiscrepancy',issue.id,'drive.costume.purchase.discrepancy.reported',{purchaseId:id,kind:input.kind,quantity:input.quantity,reference:input.reference,noStockCredit:true,noFinancialMovement:true});
   return {id,discrepancyId:issue.id,version:updated.version,status:updated.status};
  }});
 });
 app.post(base+'/:discrepancyId/resolve',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'admin.feature_flags');
  const {id,discrepancyId}=params.extend({discrepancyId:logisticsId}).parse(req.params),input=resolve.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.purchase.discrepancy.resolve:'+discrepancyId,key:logisticsKey(req),payload:input,execute:async tx=>{
   const purchase=await tx.driveCostumePurchase.findUnique({where:{id}}),issue=await tx.driveCostumePurchaseDiscrepancy.findUnique({where:{id:discrepancyId}});
   if(!purchase||purchase.market!==env.REGION||purchase.version!==input.version||!issue||issue.purchaseId!==id||issue.status!=='OPEN'||purchase.status!=='RECEIVED'||purchase.receivedQuantity!==purchase.quantity)conflict('Resolution requires a current open discrepancy and a fully received approved order. Record inspected replacement deliveries first.');
   if(await tx.driveCostumeSupplierReturn.count({where:{discrepancyId,status:{notIn:['CONFIRMED','CANCELLED']}}}))conflict('Finish or cancel outstanding physical supplier returns before resolving this discrepancy.');
   if([issue.reportedBy,purchase.requestedBy,purchase.orderedBy].includes(actor.userId)||await tx.driveCostumePurchaseReceipt.count({where:{purchaseId:id,receivedBy:actor.userId}})>0)conflict('A separate authorized reviewer must validate the replacement evidence.');
   await tx.driveCostumePurchaseDiscrepancy.update({where:{id:discrepancyId},data:{status:'RESOLVED',resolvedBy:actor.userId,resolutionReference:input.resolutionReference,resolutionReason:input.reason,resolvedAt:new Date()}});
   const updated=await tx.driveCostumePurchase.update({where:{id},data:{version:{increment:1}}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumePurchaseDiscrepancy',discrepancyId,'drive.costume.purchase.discrepancy.resolved',{purchaseId:id,reason:input.reason,resolutionReference:input.resolutionReference,noStockCredit:true,noFinancialMovement:true});
   return {id,discrepancyId,version:updated.version,status:updated.status};
  }});
 });
}
