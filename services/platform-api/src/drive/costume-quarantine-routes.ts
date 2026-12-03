import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {logisticsReason,logisticsEvidence,logisticsKey,logisticsParam,conflict,creditKit,logisticsAudit} from './costume-logistics.js';
const base='/v1/admin/drive/costumes/quarantine';
const inputSchema=z.object({version:z.number().int().positive(),action:z.enum(['RELEASE','DISPOSE']),reason:logisticsReason,evidenceReference:logisticsEvidence,completeKitConfirmed:z.boolean().optional(),ownershipAndDisposalConfirmed:z.boolean().optional()}).strict();
export async function driveCostumeQuarantineRoutes(app:FastifyInstance){
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');return {quarantines:await db.driveCostumeQuarantine.findMany({where:{centre:{market:env.REGION}},include:{centre:true,package:true},orderBy:{createdAt:'desc'},take:200})};});
 app.post(base+'/:id',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'admin.feature_flags');const id=logisticsParam(req),input=inputSchema.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.quarantine:'+id,key:logisticsKey(req),payload:input,execute:async tx=>{
   const row=await tx.driveCostumeQuarantine.findUnique({where:{id},include:{centre:true,package:true}});
   if(!row||row.status!=='QUARANTINED'||row.version!==input.version||row.centre.market!==env.REGION)conflict('Refresh this regional quarantine record.');
   if(row.quarantinedBy===actor.userId)conflict('A separate authorized reviewer must decide quarantined property.');
   if(row.sourceReference.startsWith('return:')){const source=await tx.driveCostumeReturn.findUnique({where:{id:row.sourceReference.slice(7)}});if(!source||source.removedBy===actor.userId)conflict('The remover cannot release or dispose of their own work.');}
   if(row.sourceReference.startsWith('transfer:')){const source=await tx.driveCostumeTransfer.findUnique({where:{id:row.sourceReference.slice(9)}});if(!source||source.dispatchedBy===actor.userId)conflict('The dispatcher cannot decide their own quarantined shipment.');}
   if(input.action==='DISPOSE'&&!input.ownershipAndDisposalConfirmed)conflict('Confirm documented ownership and disposal authority before disposing of property.');
   if(input.action==='RELEASE'){
    if(!input.completeKitConfirmed||!row.package.approved||!row.centre.active)conflict('Release requires a complete, independently inspected approved kit and active centre.');
    await creditKit(tx,row.centreId,row.packageId,row.size,row.quantity);
    if(row.sourceReference.startsWith('return:'))await tx.driveCostumeReturn.update({where:{id:row.sourceReference.slice(7)},data:{disposition:'REUSABLE_KIT',inventoryCredited:true,version:{increment:1}}});
   }
   if(input.action==='DISPOSE'&&row.sourceReference.startsWith('return:'))await tx.driveCostumeReturn.update({where:{id:row.sourceReference.slice(7)},data:{disposition:'RETAINED_OR_DISPOSED',version:{increment:1}}});
   const changed=await tx.driveCostumeQuarantine.update({where:{id},data:{status:input.action==='RELEASE'?'RELEASED':'DISPOSED',reviewedBy:actor.userId,version:{increment:1},reason:input.reason,evidenceReference:input.evidenceReference}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeQuarantine',id,'drive.costume.quarantine.'+input.action.toLowerCase(),{sourceReference:row.sourceReference,quantity:row.quantity,before:row.status,after:changed.status,reason:input.reason,evidenceReference:input.evidenceReference,inventoryCredited:input.action==='RELEASE',noFinancialAdjustment:true});return {id,status:changed.status,version:changed.version};
  }});
 });
}
