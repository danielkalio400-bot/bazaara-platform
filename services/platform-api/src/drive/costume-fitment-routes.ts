import type {FastifyInstance} from 'fastify';
import type {Prisma} from '@bazaara/db';
import {db} from '@bazaara/db';
import {z} from 'zod';
import {normalizeDriveVehicleName} from '@bazaara/contracts';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {logisticsId,logisticsReason,logisticsEvidence,logisticsKey,logisticsParam,conflict,logisticsAudit} from './costume-logistics.js';
const base='/v1/admin/drive/costumes/fitments';
export const fitmentKey=normalizeDriveVehicleName;
const proposal=z.object({packageId:logisticsId,make:z.string().trim().min(1).max(100),model:z.string().trim().min(1).max(100),yearFrom:z.number().int().min(1900).max(2100),yearTo:z.number().int().min(1900).max(2100),materialSpecification:z.string().trim().min(20).max(1000),allowedZones:z.array(z.enum(['BODY_SIDE_PANEL','DOOR_PANEL','BONNET','REAR_BODY_PANEL'])).min(1).max(4),installationGuideReference:logisticsEvidence,evidenceReference:logisticsEvidence,safeRemovableConfirmed:z.literal(true),visibilityAndSafetyConfirmed:z.literal(true),reason:logisticsReason}).strict().refine(value=>value.yearFrom<=value.yearTo,{message:'Model year range is reversed.'});
// Selecting a ride class does not establish compatibility with a physical vehicle.
export async function approvedVehicleFitment(tx:Prisma.TransactionClient,kit:{id:string;requiresVehicleFitment:boolean},vehicle:{make:string;model:string;modelYear:number|null;modelYearVerifiedAt:Date|null},market:string){
 if(!kit.requiresVehicleFitment)return null;
 if(!vehicle.modelYear||!vehicle.modelYearVerifiedAt)conflict('A verified vehicle model year is required for this decoration package.');
 const row=await tx.driveCostumeFitment.findFirst({where:{packageId:kit.id,market,status:'APPROVED',makeKey:fitmentKey(vehicle.make),modelKey:fitmentKey(vehicle.model),yearFrom:{lte:vehicle.modelYear},yearTo:{gte:vehicle.modelYear}},orderBy:[{updatedAt:'desc'},{id:'asc'}]});
 if(!row)conflict('This decoration package has no current safety approval for the selected vehicle model and year.');
 return {id:row.id,version:row.version,makeKey:row.makeKey,modelKey:row.modelKey,yearFrom:row.yearFrom,yearTo:row.yearTo,materialSpecification:row.materialSpecification,allowedZones:row.allowedZones,installationGuideReference:row.installationGuideReference};
}
export async function assertBookingFitment(tx:Prisma.TransactionClient,booking:{vehicleId:string;userId:string;fitmentSnapshot:unknown},kit:{id:string;requiresVehicleFitment:boolean}){
 if(!kit.requiresVehicleFitment)return;
 const vehicle=await tx.driveVehicle.findFirst({where:{id:booking.vehicleId,active:true,status:'APPROVED',driverProfile:{userId:booking.userId,approvalStatus:'APPROVED'}}});
 if(!vehicle)conflict('The booked vehicle no longer has current approval.');
 const snapshot=booking.fitmentSnapshot as {id?:string;version?:number}|null;
 const current=snapshot?.id?await tx.driveCostumeFitment.findUnique({where:{id:snapshot.id}}):null;
 // Another independently approved variant must not invalidate this still-approved booking.
 if(!current||current.version!==snapshot?.version||current.status!=='APPROVED'||current.packageId!==kit.id||current.market!==env.REGION||current.makeKey!==fitmentKey(vehicle.make)||current.modelKey!==fitmentKey(vehicle.model)||!vehicle.modelYearVerifiedAt||!vehicle.modelYear||vehicle.modelYear<current.yearFrom||vehicle.modelYear>current.yearTo)conflict('The booked fitment approval changed. Hold installation and request safety review or an authorized refund.');
}
export async function driveCostumeFitmentRoutes(app:FastifyInstance){
 app.get(base,async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');return {fitments:await db.driveCostumeFitment.findMany({where:{market:env.REGION},include:{package:{select:{id:true,name:true}}},orderBy:{createdAt:'desc'},take:200})};});
 app.post(base,async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),input=proposal.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.fitment.propose',key:logisticsKey(req),payload:input,execute:async tx=>{
   const kit=await tx.driveCostumePackage.findUnique({where:{id:input.packageId}});if(!kit?.requiresVehicleFitment)conflict('Choose a package explicitly requiring vehicle decoration fitment.');
   const row=await tx.driveCostumeFitment.create({data:{packageId:input.packageId,market:env.REGION,makeKey:fitmentKey(input.make),modelKey:fitmentKey(input.model),yearFrom:input.yearFrom,yearTo:input.yearTo,materialSpecification:input.materialSpecification,allowedZones:[...new Set(input.allowedZones)],installationGuideReference:input.installationGuideReference,evidenceReference:input.evidenceReference,proposedBy:actor.userId}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeFitment',row.id,'drive.costume.fitment.proposed',{...input,market:env.REGION});return {id:row.id,status:row.status,version:row.version};
  }});
 });
 app.post(base+'/:id',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'admin.feature_flags');const id=logisticsParam(req),input=z.object({version:z.number().int().positive(),action:z.enum(['APPROVE','WITHDRAW']),reason:logisticsReason,evidenceReference:logisticsEvidence,safeRemovableConfirmed:z.boolean().optional(),visibilityAndSafetyConfirmed:z.boolean().optional()}).strict().parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.costume.fitment.review:'+id,key:logisticsKey(req),payload:input,execute:async tx=>{
   const row=await tx.driveCostumeFitment.findUnique({where:{id}});if(!row||row.version!==input.version||row.market!==env.REGION)conflict('Refresh this regional fitment review.');
   const status=input.action==='APPROVE'?'APPROVED':'WITHDRAWN';
   if(input.action==='APPROVE'&&(row.status==='APPROVED'||row.proposedBy===actor.userId||!input.safeRemovableConfirmed||!input.visibilityAndSafetyConfirmed))conflict('A separate authorized safety reviewer must verify removable materials, visibility and safety systems.');
   if(input.action==='WITHDRAW'&&row.status==='WITHDRAWN')conflict('This fitment is already withdrawn.');
   const changed=await tx.driveCostumeFitment.update({where:{id},data:{status,version:{increment:1},evidenceReference:input.evidenceReference,...(status==='APPROVED'?{approvedBy:actor.userId}:{})}});
   await logisticsAudit(tx,req,actor.userId,'DriveCostumeFitment',id,'drive.costume.fitment.'+input.action.toLowerCase(),{before:row.status,after:status,reason:input.reason,evidenceReference:input.evidenceReference,safeRemovableConfirmed:input.safeRemovableConfirmed??false,visibilityAndSafetyConfirmed:input.visibilityAndSafetyConfirmed??false});return {id,status,version:changed.version};
  }});
 });
}
