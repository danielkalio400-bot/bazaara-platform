import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requireAuth} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {AppError} from '../errors.js';
import {requireDriveDriverScope} from './access.js';
import {driveCommand} from './finance.js';
import {logisticsId,logisticsReason,logisticsEvidence,logisticsKey,logisticsParam,conflict,removalToken,checkRemovalToken,creditKit,releaseSlot,logisticsAudit} from './costume-logistics.js';
const base='/v1/admin/drive/costumes/returns';
const requestInput=z.object({bookingVersion:z.number().int().positive(),slotId:logisticsId,reason:logisticsReason,consent:z.literal(true)}).strict();
const actionInput=z.object({version:z.number().int().positive(),action:z.enum(['CHECK_IN','REMOVE','INSPECT','CLOSE']),reason:logisticsReason,evidenceReference:logisticsEvidence,token:z.string().regex(/^[A-Za-z0-9_-]+$/).max(100).optional(),safeRemovalConfirmed:z.boolean().optional(),completeKitConfirmed:z.boolean().optional(),disposition:z.enum(['REUSABLE_KIT','QUARANTINED','RETAINED_OR_DISPOSED']).optional()}).strict();
export async function driveCostumeReturnRoutes(app:FastifyInstance){
 app.post('/v1/drive/costumes/:id/removal',async req=>{
  const actor=await requireAuth(req);requireDriveDriverScope(actor);const bookingId=logisticsParam(req),input=requestInput.parse(req.body);removalToken('configuration-check',1);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.removal.request:'+bookingId,key:logisticsKey(req),payload:input,execute:async tx=>{
   const booking=await tx.driveCostumeBooking.findFirst({where:{id:bookingId,userId:actor.userId},include:{stock:{include:{centre:true}},removal:true}});
   if(!booking||booking.version!==input.bookingVersion||booking.stock.centre.market!==env.REGION)conflict('Refresh your regional booking.');
   if(!['INSTALLED','INSPECTED','DEFECT_REVIEW','REMOVAL_DUE'].includes(booking.status)||booking.removal&&!['REQUESTED','CANCELLED'].includes(booking.removal.status))conflict('Removal cannot be scheduled in this state.');
   const slot=await tx.driveCostumeSlot.findUnique({where:{id:input.slotId},include:{centre:true}});if(!slot||!slot.centre.active||slot.centre.market!==env.REGION||slot.startsAt<=new Date())conflict('Choose a future official centre appointment.');
   const old=booking.removal,keeps=old?.status==='REQUESTED'&&old.slotId===slot.id;
   if(!keeps){if(slot.reserved>=slot.capacity)conflict('This appointment is full.');await tx.driveCostumeSlot.update({where:{id:slot.id},data:{reserved:{increment:1}}});if(old?.status==='REQUESTED')await releaseSlot(tx,old.slotId);}
   const previous=booking.status==='REMOVAL_DUE'?(old?.previousBookingStatus??'REMOVAL_DUE'):booking.status;
   const row=await tx.driveCostumeReturn.upsert({where:{bookingId},create:{bookingId,slotId:slot.id,requestedBy:actor.userId,reason:input.reason,previousBookingStatus:previous},update:{status:'REQUESTED',slotId:slot.id,reason:input.reason,previousBookingStatus:previous,version:{increment:1}}});
   const changed=await tx.driveCostumeBooking.update({where:{id:bookingId},data:{status:'REMOVAL_DUE',version:{increment:1}}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeReturn',row.id,old?.status==='REQUESTED'?'drive.costume.removal.reschedule':'drive.costume.removal.request',{bookingId,fromSlot:old?.slotId??null,toSlot:slot.id,reason:input.reason,consent:true,noCharge:true});return {id:row.id,status:row.status,version:row.version,bookingVersion:changed.version};
  }});
 });
 app.post('/v1/drive/costumes/:id/removal/cancel',async req=>{
  const actor=await requireAuth(req);requireDriveDriverScope(actor);const bookingId=logisticsParam(req),input=z.object({version:z.number().int().positive(),reason:logisticsReason}).strict().parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.removal.cancel:'+bookingId,key:logisticsKey(req),payload:input,execute:async tx=>{
   const row=await tx.driveCostumeReturn.findUnique({where:{bookingId},include:{booking:{include:{stock:{include:{centre:true}}}}}});
   if(!row||row.booking.userId!==actor.userId||row.booking.stock.centre.market!==env.REGION||row.status!=='REQUESTED'||row.version!==input.version||row.booking.status!=='REMOVAL_DUE')conflict('Only your current unstarted appointment can be cancelled.');
   await releaseSlot(tx,row.slotId);const changed=await tx.driveCostumeReturn.update({where:{id:row.id},data:{status:'CANCELLED',version:{increment:1}}});await tx.driveCostumeBooking.update({where:{id:bookingId},data:{status:row.previousBookingStatus,version:{increment:1}}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeReturn',row.id,'drive.costume.removal.cancel',{reason:input.reason,restoredBookingStatus:row.previousBookingStatus,noCharge:true});return {id:row.id,status:changed.status,version:changed.version};
  }});
 });
 app.get('/v1/drive/costumes/:id/removal/pass',async(req,reply)=>{
  const actor=await requireAuth(req);requireDriveDriverScope(actor);reply.header('Cache-Control','private, no-store');const bookingId=logisticsParam(req);
  const row=await db.driveCostumeReturn.findFirst({where:{bookingId,status:'REQUESTED',booking:{userId:actor.userId,status:'REMOVAL_DUE'},slot:{centre:{market:env.REGION}}}});
  if(!row)throw new AppError('NOT_FOUND','An unused removal pass is unavailable.',404);return {bookingId,returnId:row.id,version:row.version,token:removalToken(row.id,row.version)};
 });
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');return {returns:await db.driveCostumeReturn.findMany({where:{slot:{centre:{market:env.REGION}}},include:{slot:{include:{centre:true}},booking:{include:{stock:true,package:true}}},orderBy:{createdAt:'desc'},take:200})};});
 app.post(base+'/:id',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),id=logisticsParam(req),input=actionInput.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.return:'+id,key:logisticsKey(req),payload:input,execute:async tx=>{
   const row=await tx.driveCostumeReturn.findUnique({where:{id},include:{slot:{include:{centre:true}},booking:{include:{stock:true,package:true}}}});
   if(!row||row.version!==input.version||row.slot.centre.market!==env.REGION||row.booking.status!=='REMOVAL_DUE')conflict('Refresh the active removal record.');
   const steps={CHECK_IN:['REQUESTED','CHECKED_IN'],REMOVE:['CHECKED_IN','REMOVED'],INSPECT:['REMOVED','INSPECTED'],CLOSE:['INSPECTED','CLOSED']} as const,step=steps[input.action];
   if(row.status!==step[0])conflict('Complete the preceding removal step first.');if(input.action==='CHECK_IN')checkRemovalToken(id,row.version,input.token);
   if(input.action==='REMOVE'&&!input.safeRemovalConfirmed)conflict('Confirm professional safe removal.');
   if(input.action==='INSPECT'){
    if(actor.userId===row.removedBy||!input.disposition)conflict('A separate inspector must record the disposition.');
    if(input.disposition==='REUSABLE_KIT'){if(!input.completeKitConfirmed||!row.booking.package.approved||!row.slot.centre.active)conflict('Only an inspected complete approved kit can return to stock.');await creditKit(tx,row.slot.centreId,row.booking.packageId,row.booking.stock.size,1);}
    if(input.disposition==='QUARANTINED')await tx.driveCostumeQuarantine.create({data:{sourceReference:'return:'+id,centreId:row.slot.centreId,packageId:row.booking.packageId,size:row.booking.stock.size,quantity:1,quarantinedBy:actor.userId,reason:input.reason,evidenceReference:input.evidenceReference}});
   }
   if(input.action==='CLOSE'){await releaseSlot(tx,row.slotId);await tx.driveCostumeBooking.update({where:{id:row.bookingId},data:{status:'CLOSED',version:{increment:1}}});}
   const changed=await tx.driveCostumeReturn.update({where:{id},data:{status:step[1],version:{increment:1},evidenceReference:input.evidenceReference,...(input.action==='REMOVE'?{removedBy:actor.userId}:{}),...(input.action==='INSPECT'?{inspectedBy:actor.userId,disposition:input.disposition,inventoryCredited:input.disposition==='REUSABLE_KIT'}:{})}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeReturn',id,'drive.costume.return.'+input.action.toLowerCase(),{before:row.status,after:changed.status,reason:input.reason,evidenceReference:input.evidenceReference,disposition:input.disposition??null,inventoryCredited:changed.inventoryCredited,noCharge:true});return {id,status:changed.status,version:changed.version,inventoryCredited:changed.inventoryCredited};
  }});
 });
}
