import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {logisticsId,logisticsReason,logisticsEvidence,logisticsKey,conflict,logisticsAudit} from './costume-logistics.js';
const base='/v1/admin/drive/costumes/purchases/:id/credits',params=z.object({id:logisticsId});
const proposal=z.object({version:z.number().int().positive(),reference:z.string().trim().min(5).max(160),amountMinor:z.string().regex(/^[1-9]\d{0,14}$/),currency:z.enum(['NGN','GHS']),evidenceReference:logisticsEvidence,reason:logisticsReason}).strict();
const decision=z.object({version:z.number().int().positive(),creditVersion:z.number().int().positive(),action:z.enum(['APPROVE','REJECT']),documentVerified:z.boolean(),reason:logisticsReason}).strict();
export async function driveCostumeSupplierCreditRoutes(app:FastifyInstance){
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),{id}=params.parse(req.params),input=proposal.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.supplier-credit.request:'+id,key:logisticsKey(req),payload:input,execute:async tx=>{
   const purchase=await tx.driveCostumePurchase.findUnique({where:{id}});
   if(!purchase||purchase.market!==env.REGION||purchase.version!==input.version||!['ORDERED','PART_RECEIVED','RECEIVED'].includes(purchase.status)||purchase.currency!==input.currency)conflict('Choose the current regional ordered purchase and its currency before invoice review.');
   const amount=BigInt(input.amountMinor),gross=BigInt(purchase.quantity)*BigInt(purchase.unitMinor),allocated=await tx.driveCostumeSupplierCredit.aggregate({where:{purchaseId:id,status:{in:['REQUESTED','APPROVED']}},_sum:{amountMinor:true}});
   if(amount+(allocated._sum.amountMinor??0n)>gross)conflict('Pending and approved supplier credits cannot exceed the original purchase value.');
   if(await tx.driveCostumeSupplierCredit.findUnique({where:{market_supplierReference_reference:{market:purchase.market,supplierReference:purchase.supplierReference,reference:input.reference}}}))conflict('This supplier credit-note reference is already recorded.');
   const credit=await tx.driveCostumeSupplierCredit.create({data:{purchaseId:id,market:purchase.market,supplierReference:purchase.supplierReference,reference:input.reference,amountMinor:amount,currency:input.currency,evidenceReference:input.evidenceReference,reason:input.reason,requestedBy:actor.userId}}),changed=await tx.driveCostumePurchase.update({where:{id},data:{version:{increment:1}}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeSupplierCredit',credit.id,'drive.costume.supplier-credit.requested',{purchaseId:id,reference:input.reference,amountMinor:input.amountMinor,currency:input.currency,noStockMovement:true,noFinancialMovement:true});return{id,creditId:credit.id,version:changed.version};
  }});
 });
 app.post(base+'/:creditId',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'payout.manage');const {id,creditId}=params.extend({creditId:logisticsId}).parse(req.params),input=decision.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.supplier-credit.review:'+creditId,key:logisticsKey(req),payload:input,execute:async tx=>{
   const purchase=await tx.driveCostumePurchase.findUnique({where:{id}}),credit=await tx.driveCostumeSupplierCredit.findUnique({where:{id:creditId}});
   if(!purchase||purchase.market!==env.REGION||purchase.version!==input.version||!['ORDERED','PART_RECEIVED','RECEIVED'].includes(purchase.status)||!credit||credit.purchaseId!==id||credit.version!==input.creditVersion||credit.status!=='REQUESTED')conflict('Reload the current regional purchase and pending credit note before review.');
   if([credit.requestedBy,purchase.requestedBy,purchase.orderedBy].includes(actor.userId)||await tx.driveCostumePurchaseReceipt.count({where:{purchaseId:id,receivedBy:actor.userId}}))conflict('Independent Finance staff must review the original supplier credit document.');
   if(input.action==='APPROVE'&&!input.documentVerified)conflict('Approval requires verification of the actual supplier credit document.');
   const status=input.action==='APPROVE'?'APPROVED':'REJECTED';await tx.driveCostumeSupplierCredit.update({where:{id:creditId},data:{status,reviewedBy:actor.userId,reviewReason:input.reason,reviewedAt:new Date(),version:{increment:1}}});const changed=await tx.driveCostumePurchase.update({where:{id},data:{version:{increment:1}}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeSupplierCredit',creditId,'drive.costume.supplier-credit.'+status.toLowerCase(),{purchaseId:id,reference:credit.reference,amountMinor:credit.amountMinor.toString(),documentVerified:input.documentVerified,reason:input.reason,noStockMovement:true,noFinancialMovement:true});return{id,creditId,version:changed.version,status};
  }});
 });
}
