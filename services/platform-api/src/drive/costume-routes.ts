import {driveCostumeSettlementRoutes} from './costume-settlement-routes.js';
import {driveCostumeCatalogueRoutes,reusableCatalogue,costumeCatalogue} from './costume-catalogue-routes.js';
import {driveCostumeReuseRoutes} from './costume-reuse-routes.js';
import {reconcileCostumeBooking} from './costume-reconciliation.js';
import {driveCostumeEvidenceRoutes,assertCostumeEvidence} from './costume-evidence-routes.js';
import {driveCostumePurchaseRoutes} from './costume-purchase-routes.js';
import {driveCostumeRecallRoutes} from './costume-recall.js';
import {driveCostumeReconciliationRoutes} from './costume-reconciliation-routes.js';
import {driveCostumeFitmentRoutes,approvedVehicleFitment,assertBookingFitment} from './costume-fitment-routes.js';
import {driveCostumeTransferRoutes} from './costume-transfer-routes.js';
import {driveCostumeReturnRoutes} from './costume-return-routes.js';
import {driveCostumeQuarantineRoutes} from './costume-quarantine-routes.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { db } from '@bazaara/db';
import { requireAuth } from '../auth.js';
import { requirePermission } from '../authorization.js';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { requireDriveDriverScope } from './access.js';
import { driveCommand } from './finance.js';
import { transferWallet } from './wallet-ledger.js';
import { costumeBookingInput, costumeCanTransition, costumeCentreInput, costumePackageInput } from './costume-policy.js';

const base = '/v1/admin/drive/costumes';
const id = (req: FastifyRequest) => z.object({ id: z.string().min(1).max(100) }).parse(req.params).id;
const key = (req: FastifyRequest) => z.string().min(8).max(120).parse(req.headers['idempotency-key']);
async function operator(req: FastifyRequest, commercial = false) {
  const actor = await requirePermission(req, 'operations.mobility.manage');
  if (commercial) await requirePermission(req, 'admin.feature_flags');
  return actor;
}
function pass(bookingId: string, version: number) {
  if (!env.DRIVE_PIN_ENCRYPTION_KEY) throw new AppError('CONFIGURATION_REQUIRED', 'Secure collection signing is unavailable.', 503);
  return createHmac('sha256', env.DRIVE_PIN_ENCRYPTION_KEY).update('drive-costume:' + bookingId + ':' + version).digest('base64url');
}

export async function driveCostumeRoutes(app: FastifyInstance) {
  await driveCostumeSettlementRoutes(app);await driveCostumeCatalogueRoutes(app);await driveCostumeReuseRoutes(app);
  await driveCostumeEvidenceRoutes(app);
  await driveCostumePurchaseRoutes(app);await driveCostumeReconciliationRoutes(app);await driveCostumeRecallRoutes(app);
  await driveCostumeFitmentRoutes(app);await driveCostumeTransferRoutes(app);await driveCostumeReturnRoutes(app);await driveCostumeQuarantineRoutes(app);
  app.get('/v1/drive/costumes', async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    const actor = await requireAuth(req);
    requireDriveDriverScope(actor);
    const market = env.REGION;
    const profile = await db.driveDriverProfile.findUnique({ where: { userId: actor.userId }, include: { vehicles: { where: { active: true } } } });
    const result={
      vehicles: profile?.approvalStatus === 'APPROVED' ? profile.vehicles.filter(vehicle => vehicle.status === 'APPROVED').map(({id, make, model, plateNumber, rideClass,modelYear,modelYearVerifiedAt}) => ({id, make, model, plateNumber, rideClass,modelYear,modelYearVerified:Boolean(modelYearVerifiedAt)})) : [],
      centres: await db.driveCostumeCentre.findMany({ where: { market, active: true,contactPhone:{not:''},openingHours:{not:''} }, include: {
        stock: { where: { available: { gt: 0 }, package: { approved: true,terms:{not:''},contents:{isEmpty:false} } }, include: { package: {include:{fitments:{where:{market,status:'APPROVED'},select:{id:true,makeKey:true,modelKey:true,yearFrom:true,yearTo:true}}}} } },
        slots: { where: { startsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' }, take: 100 },
      } }),
      bookings: await db.driveCostumeBooking.findMany({ where: { userId: actor.userId }, include: { removal:{select:{id:true,status:true,version:true,disposition:true,inventoryCredited:true,slot:{select:{id:true,startsAt:true,centre:{select:{id:true,name:true,address:true,market:true,contactPhone:true,openingHours:true}}}}}}, package: true, slot: true, stock: { include: { centre: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      voluntary: true, driverShareBps: 5000, subsidyBps: 5000,
    };
    const publicKit=<T extends {catalogue:unknown}>(kit:T)=>{const {catalogue,...rest}=kit;return rest;};
    const publicSnapshot=(value:unknown)=>{const parsed=costumeCatalogue.safeParse(value);return parsed.success?{family:parsed.data.family,reuseEvents:parsed.data.reuseEvents,components:parsed.data.components.map(c=>({ownership:c.ownership,reuseClass:c.reuseClass}))}:null;};
    return {...result,centres:result.centres.map(c=>({...c,stock:c.stock.map(stock=>({...stock,package:publicKit(stock.package)}))})),bookings:result.bookings.map(b=>({...b,catalogueSnapshot:publicSnapshot(b.catalogueSnapshot),package:publicKit(b.package)}))};
  });
  app.post('/v1/drive/costumes/book', async req => {
    const actor = await requireAuth(req);
    requireDriveDriverScope(actor);
    const input = costumeBookingInput.parse(req.body);
    const requestKey = key(req);
    // Check configuration before taking either participant's funds.
    pass('configuration-check', 1);
    return driveCommand({ actorId: actor.userId, scope: 'drive.costume.book', key: requestKey, payload: input, execute: async tx => {
      const stock = await tx.driveCostumeStock.findUnique({ where: { id: input.stockId }, include: { centre: true, package: true } });
      const slot = await tx.driveCostumeSlot.findUnique({ where: { id: input.slotId } });
      const profile = await tx.driveDriverProfile.findUnique({ where: { userId: actor.userId } });
      const vehicle = profile && await tx.driveVehicle.findFirst({ where: { id: input.vehicleId, driverProfileId: profile.id, active: true, status: 'APPROVED' } });
      if (!stock || !slot || !stock.centre.active || stock.centre.market !== env.REGION ||
          slot.centreId !== stock.centreId || slot.startsAt <= new Date() || slot.reserved >= slot.capacity) {
        throw new AppError('CONFLICT', 'The centre, stock or appointment is no longer available.', 409);
      }
      const kit = stock.package;
      if (profile?.approvalStatus !== 'APPROVED' || !vehicle || !kit.vehicleClasses.includes(vehicle.rideClass)) {
        throw new AppError('CONFLICT', 'Choose an approved compatible vehicle.', 409);
      }
      if (!kit.approved || kit.terms.length < 30 || !kit.contents.length || !stock.centre.contactPhone || !stock.centre.openingHours || kit.currency !== 'NGN' || stock.centre.market !== 'NG' ||
          kit.version !== input.packageVersion || kit.totalMinor !== input.totalMinor) {
        throw new AppError('CONFLICT', 'Review the current approved package and price before paying.', 409);
      }
      if(kit.catalogue){const current=await tx.driveCostumeBooking.findMany({where:{userId:actor.userId,vehicleId:vehicle.id,reuseBlocked:false,status:{in:['INSPECTED','CLOSED']},removal:{isNot:{inventoryCredited:true}}},select:{catalogueSnapshot:true},take:100});const family=(kit.catalogue as {family?:string}).family;if(current.some(b=>reusableCatalogue(b.catalogueSnapshot,kit.event)?.family===family))throw new AppError('CONFLICT','Your retained kit may serve this related celebration. Book its free reuse inspection instead of paying for another complete kit.',409);}
      const fitmentSnapshot=await approvedVehicleFitment(tx,kit,vehicle,env.REGION);
      const stockChange = await tx.driveCostumeStock.updateMany({ where: { id: stock.id, available: { gt: 0 } }, data: { available: { decrement: 1 } } });
      if (stockChange.count !== 1) throw new AppError('CONFLICT', 'The selected size is no longer in stock.', 409);
      await tx.driveCostumeSlot.update({ where: { id: slot.id }, data: { reserved: { increment: 1 } } });
      const bookingId = randomUUID();
      const half = BigInt(kit.totalMinor / 2);
      const escrow = 'system:drive-costume-escrow';
      await transferWallet(tx, { reference: 'costume-driver:' + bookingId, kind: 'DRIVE_COSTUME_PAYMENT', amountMinor: half,
        currency: kit.currency, sourceOwner: 'user:' + actor.userId, sourceUserId: actor.userId, destinationOwner: escrow, description: 'Authorized driver 50% seasonal kit share' });
      await transferWallet(tx, { reference: 'costume-subsidy:' + bookingId, kind: 'DRIVE_COSTUME_SUBSIDY', amountMinor: half,
        currency: kit.currency, sourceOwner: 'system:drive-costume-subsidy', destinationOwner: escrow, description: 'Bazaara 50% funded seasonal kit share' });
      const booking = await tx.driveCostumeBooking.create({ data: {
        id: bookingId, userId: actor.userId, vehicleId: vehicle.id, stockId: stock.id, slotId: slot.id,
        ...(kit.catalogue?{catalogueSnapshot:kit.catalogue}:{}),...(fitmentSnapshot?{fitmentSnapshot}:{}),packageId: kit.id, packageVersion: kit.version, totalMinor: kit.totalMinor, currency: kit.currency,
      } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.costume.book', resourceType: 'DriveCostumeBooking', resourceId: booking.id, requestId: req.id, metadata: { totalMinor: kit.totalMinor, driverMinor: kit.totalMinor / 2, subsidyMinor: kit.totalMinor / 2 } } });
      return { id: booking.id, status: booking.status };
    } });
  });
  app.post('/v1/drive/costumes/:id/appointment', async req => {
    const actor=await requireAuth(req);requireDriveDriverScope(actor);
    const bookingId=id(req),input=z.object({version:z.number().int().positive(),stockId:z.string().min(1).max(100),slotId:z.string().min(1).max(100)}).strict().parse(req.body);
    return driveCommand({actorId:actor.userId,scope:'drive.costume.reschedule:'+bookingId,key:key(req),payload:input,execute:async tx=>{
      const booking=await tx.driveCostumeBooking.findFirst({where:{id:bookingId,userId:actor.userId}});
      if(!booking||booking.status!=='PAID_RESERVED'||booking.version!==input.version)throw new AppError('CONFLICT','Only your uncollected current reservation can be changed.',409);
      const stock=await tx.driveCostumeStock.findUnique({where:{id:input.stockId},include:{centre:true,package:true}}),slot=await tx.driveCostumeSlot.findUnique({where:{id:input.slotId}});
      if(!stock||!slot||stock.packageId!==booking.packageId||!stock.package.approved||!stock.centre.active||stock.centre.market!==env.REGION||slot.centreId!==stock.centreId||slot.startsAt<=new Date())throw new AppError('CONFLICT','Choose an available appointment and size for the same approved package.',409);
      if(stock.id!==booking.stockId){
        const taken=await tx.driveCostumeStock.updateMany({where:{id:stock.id,available:{gt:0}},data:{available:{decrement:1}}});
        if(taken.count!==1)throw new AppError('CONFLICT','The replacement size is no longer available.',409);
        await tx.driveCostumeStock.update({where:{id:booking.stockId},data:{available:{increment:1}}});
      }
      if(slot.id!==booking.slotId){
        if(slot.reserved>=slot.capacity)throw new AppError('CONFLICT','This appointment is full.',409);
        await tx.driveCostumeSlot.update({where:{id:slot.id},data:{reserved:{increment:1}}});
        await tx.driveCostumeSlot.update({where:{id:booking.slotId},data:{reserved:{decrement:1}}});
      }
      const changed=await tx.driveCostumeBooking.update({where:{id:bookingId},data:{stockId:stock.id,slotId:slot.id,version:{increment:1}}});
      await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.costume.reschedule',resourceType:'DriveCostumeBooking',resourceId:bookingId,requestId:req.id,metadata:{fromSlot:booking.slotId,toSlot:slot.id,fromStock:booking.stockId,toStock:stock.id,noAdditionalCharge:true}}});
      return{id:changed.id,version:changed.version,status:changed.status};
    }});
  });
  app.get('/v1/drive/costumes/:id/receipt',async(req,reply)=>{
    const actor=await requireAuth(req);requireDriveDriverScope(actor);reply.header('Cache-Control','private, no-store');
    const booking=await db.driveCostumeBooking.findFirst({where:{id:id(req),userId:actor.userId},include:{package:true,stock:{include:{centre:true}},slot:true}});if(!booking)throw new AppError('NOT_FOUND','Booking receipt not found.',404);
    const journals=await db.ledgerTransaction.findMany({where:{reference:{in:['costume-driver:','costume-subsidy:','costume-driver-refund:','costume-subsidy-reversal:'].map(prefix=>prefix+booking.id)}},include:{entries:{include:{account:{select:{currency:true,wallet:{select:{ownerKey:true}}}}}}}});
    const reconciliation=reconcileCostumeBooking(booking,journals);if(reconciliation.status!=='MATCHED')throw new AppError('CONFLICT','Finance must reconcile this booking before issuing a payment receipt.',409);
    const inspection=await db.auditLog.findFirst({where:{resourceType:'DriveCostumeBooking',resourceId:booking.id,action:'drive.costume.status',metadata:{path:['after'],equals:'INSPECTED'}},orderBy:{createdAt:'desc'},select:{createdAt:true}});
    return {receipt:{bookingId:booking.id,packageName:booking.package.name,packageVersion:booking.packageVersion,status:booking.status,centre:booking.stock.centre.name,size:booking.stock.size,appointment:booking.slot.startsAt,totalMinor:booking.totalMinor,driverShareMinor:booking.totalMinor/2,subsidyShareMinor:booking.totalMinor/2,currency:booking.currency,paymentReference:'costume-driver:'+booking.id,subsidyReference:'costume-subsidy:'+booking.id,inspectionRecordedAt:inspection?.createdAt??null,terms:booking.package.terms,noAdditionalCharge:true,refunded:booking.status==='REFUNDED'}};
  });
  app.get('/v1/drive/costumes/:id/pass', async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    const actor = await requireAuth(req);
    requireDriveDriverScope(actor);
    const booking = await db.driveCostumeBooking.findFirst({ where: { id: id(req), userId: actor.userId, status: 'PAID_RESERVED' } });
    if (!booking) throw new AppError('NOT_FOUND', 'An unused collection pass is unavailable.', 404);
    return { bookingId: booking.id, version: booking.version, token: pass(booking.id, booking.version) };
  });

  app.get(base, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    await operator(req);
    return {
      centres: await db.driveCostumeCentre.findMany({ include: { stock: { include: { package: true } }, slots: { orderBy: { startsAt: 'desc' }, take: 100 } } }),
      packages: await db.driveCostumePackage.findMany({ orderBy: { createdAt: 'desc' } }),
      bookings: await db.driveCostumeBooking.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { removal:true,slot: true, stock: { include: { centre: true } }, package: true } }),
    };
  });
  app.post(base + '/centres', async req => {
    const actor = await operator(req);
    const input = costumeCentreInput.parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.costume.centre', key: key(req), payload: input, execute: async tx => {
      const centre = await tx.driveCostumeCentre.create({ data: input });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.costume.centre', resourceType: 'DriveCostumeCentre', resourceId: centre.id, requestId: req.id } });
      return { id: centre.id };
    } });
  });
  app.post(base + '/packages', async req => {
    const actor = await operator(req, true);
    const input = costumePackageInput.parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.costume.package', key: key(req), payload: input, execute: async tx => {
      const { safetyApproved, supplierValidated, ...data } = input;
      const kit = await tx.driveCostumePackage.create({ data: { ...data, approved: true } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.costume.package.approved', resourceType: 'DriveCostumePackage', resourceId: kit.id, requestId: req.id, metadata: { safetyApproved, supplierValidated, requiresVehicleFitment:kit.requiresVehicleFitment, totalMinor: kit.totalMinor } } });
      return { id: kit.id };
    } });
  });
  app.post(base+'/packages/:id/availability',async req=>{
    const actor=await operator(req,true),packageId=id(req),input=z.object({version:z.number().int().positive(),approved:z.boolean(),reason:z.string().trim().min(10).max(500)}).strict().parse(req.body);
    return driveCommand({actorId:actor.userId,scope:'drive.costume.package.availability:'+packageId,key:key(req),payload:input,execute:async tx=>{
      const old=await tx.driveCostumePackage.findUnique({where:{id:packageId}});
      if(!old||old.version!==input.version)throw new AppError('CONFLICT','Reload the package before changing availability.',409);
      const changed=await tx.driveCostumePackage.update({where:{id:packageId},data:{approved:input.approved,version:{increment:1}}});
      await tx.auditLog.create({data:{actorUserId:actor.userId,action:input.approved?'drive.costume.package.reapproved':'drive.costume.package.recalled',resourceType:'DriveCostumePackage',resourceId:packageId,requestId:req.id,metadata:{before:old.version,after:changed.version,reason:input.reason}}});
      return{id:changed.id,version:changed.version,approved:changed.approved};
    }});
  });
  app.post(base + '/stock', async req => {
    const actor = await operator(req);
    const input = z.object({ centreId: z.string(), packageId: z.string(), size: z.string().trim().min(1).max(20), quantity: z.number().int().min(1).max(1000), reason: z.string().trim().min(10).max(500) }).strict().parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.costume.stock', key: key(req), payload: input, execute: async tx => {
      const row = await tx.driveCostumeStock.upsert({
        where: { centreId_packageId_size: { centreId: input.centreId, packageId: input.packageId, size: input.size } },
        create: { centreId: input.centreId, packageId: input.packageId, size: input.size, available: input.quantity },
        update: { available: { increment: input.quantity } },
      });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.costume.stock.receive', resourceType: 'DriveCostumeStock', resourceId: row.id, requestId: req.id, metadata: { quantity: input.quantity, reason: input.reason } } });
      return { id: row.id, available: row.available };
    } });
  });
  app.post(base + '/fund', async req => {
    await requirePermission(req,'payout.manage');
    const actor = await operator(req, true);
    const input = z.object({ amountMinor: z.number().int().min(1).max(100000000), reason: z.string().trim().min(10).max(500) }).strict().parse(req.body);
    const requestKey = key(req);
    return driveCommand({actorId: actor.userId, scope: 'drive.costume.fund', key: requestKey, payload: input, execute: async tx => {
      await transferWallet(tx, { reference: 'costume-funding:' + actor.userId + ':' + requestKey, kind: 'DRIVE_COSTUME_BUDGET',
        amountMinor: BigInt(input.amountMinor), currency: 'NGN', sourceOwner: 'system:drive-platform', destinationOwner: 'system:drive-costume-subsidy', description: input.reason });
      await tx.auditLog.create({data:{actorUserId:actor.userId, action:'drive.costume.fund', resourceType:'DriveCostumeBudget', requestId:req.id, metadata:input}});
      return {fundedMinor:input.amountMinor};
    }});
  });
  app.post(base + '/slots', async req => {
    const actor = await operator(req);
    const input = z.object({ centreId: z.string(), startsAt: z.string().datetime(), capacity: z.number().int().min(1).max(100) }).strict().parse(req.body);
    if (Date.parse(input.startsAt) <= Date.now()) throw new AppError('BAD_REQUEST', 'Choose a future appointment.', 400);
    return driveCommand({ actorId: actor.userId, scope: 'drive.costume.slot', key: key(req), payload: input, execute: async tx => {
      const slot = await tx.driveCostumeSlot.create({ data: { ...input, startsAt: new Date(input.startsAt) } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.costume.slot.create', resourceType: 'DriveCostumeSlot', resourceId: slot.id, requestId: req.id } });
      return { id: slot.id };
    } });
  });
  app.post(base + '/bookings/:id/status', async req => {
    const actor = await operator(req);
    const bookingId = id(req);
    const input = z.object({ version: z.number().int().positive(), status: z.enum(['CHECKED_IN', 'KIT_ISSUED', 'INSTALLED', 'INSPECTED', 'DEFECT_REVIEW', 'REMOVAL_DUE', 'CLOSED', 'REFUNDED']), reason: z.string().trim().min(10).max(500), token: z.string().max(100).optional(), safetyConfirmed: z.boolean().optional(), evidenceAssetIds:z.array(z.string().min(1).max(120)).min(1).max(6).optional(), issuedItems:z.array(z.object({sku:z.string().trim().min(2).max(100),lot:z.string().trim().min(2).max(100),quantity:z.number().int().min(1).max(100)}).strict()).min(1).max(30).optional(), inspectionChecklist:z.object({edges:z.literal(true),visibility:z.literal(true),sensors:z.literal(true),paint:z.literal(true),identification:z.literal(true)}).strict().optional(), removalConfirmed:z.boolean().optional(), returnDisposition:z.string().trim().min(15).max(500).optional() }).strict().parse(req.body);
    if (input.status === 'REFUNDED') {await requirePermission(req, 'admin.feature_flags');await requirePermission(req,'payout.manage');}
    return driveCommand({ actorId: actor.userId, scope: 'drive.costume.status:' + bookingId, key: key(req), payload: input, execute: async tx => {
      const booking = await tx.driveCostumeBooking.findUnique({ where: { id: bookingId } });
      if (!booking || booking.version !== input.version || !costumeCanTransition(booking.status, input.status)) throw new AppError('CONFLICT', 'Refresh the booking before changing its status.', 409);
      if(input.status==='CLOSED'){const removal=await tx.driveCostumeReturn.findUnique({where:{bookingId}});if(removal&&removal.status!=='CANCELLED')throw new AppError('CONFLICT','Close the scheduled return through the independent returns workflow.',409);}
      const kit=await tx.driveCostumePackage.findUnique({where:{id:booking.packageId}});
      if(!kit?.approved&&['CHECKED_IN','KIT_ISSUED','INSTALLED','INSPECTED'].includes(input.status))throw new AppError('CONFLICT','This package is withdrawn. Use defect review, safe removal or the authorized refund process.',409);
      if (input.status === 'CHECKED_IN') {
        const expected = pass(booking.id, booking.version);
        if (!input.token || Buffer.byteLength(input.token) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(input.token), Buffer.from(expected))) throw new AppError('FORBIDDEN', 'Collection pass is invalid or already used.', 403);
      }
      if(kit&&['CHECKED_IN','KIT_ISSUED','INSTALLED','INSPECTED'].includes(input.status))await assertBookingFitment(tx,booking,kit);
      if(input.status==='KIT_ISSUED'&&!input.issuedItems?.length)throw new AppError('CONFLICT','Record the issued item SKU, lot and quantity.',409);
      if(input.status==='KIT_ISSUED'){const spec=costumeCatalogue.safeParse(booking.catalogueSnapshot);if(spec.success&&(input.issuedItems!.length!==spec.data.components.length||spec.data.components.some(c=>!input.issuedItems!.some(i=>i.sku===c.sku&&i.quantity===c.quantity))))throw new AppError('CONFLICT','Issue the complete approved SKU bundle and record every lot and quantity.',409);}
      if(['INSTALLED','INSPECTED'].includes(input.status))await assertCostumeEvidence(tx,input.evidenceAssetIds,booking.id,input.status==='INSTALLED'?'INSTALLATION':'INSPECTION',actor.userId);
      if(input.status==='INSPECTED'&&!input.inspectionChecklist)throw new AppError('CONFLICT','Complete the vehicle release inspection checklist.',409);
      if (input.status === 'INSPECTED' && (!input.safetyConfirmed || actor.userId === booking.installedBy)) throw new AppError('CONFLICT', 'A separate inspector must confirm safe installation.', 409);
      if (input.status === 'CLOSED' && (!input.removalConfirmed || !input.returnDisposition)) throw new AppError('CONFLICT','Confirm safe removal and record retained, quarantined and returned property before closure.',409);
      if (input.status === 'REFUNDED') {
        const half = BigInt(booking.totalMinor / 2);
        await transferWallet(tx, { reference: 'costume-driver-refund:' + booking.id, kind: 'DRIVE_COSTUME_REFUND', amountMinor: half, currency: booking.currency,
          sourceOwner: 'system:drive-costume-escrow', destinationOwner: 'user:' + booking.userId, destinationUserId: booking.userId, description: 'Reversal of driver kit payment' });
        await transferWallet(tx, { reference: 'costume-subsidy-reversal:' + booking.id, kind: 'DRIVE_COSTUME_SUBSIDY_REVERSAL', amountMinor: half, currency: booking.currency,
          sourceOwner: 'system:drive-costume-escrow', destinationOwner: 'system:drive-costume-subsidy', description: 'Reversal of Bazaara kit contribution' });
        if (booking.status === 'PAID_RESERVED' || booking.status === 'CHECKED_IN') await tx.driveCostumeStock.update({ where: { id: booking.stockId }, data: { available: { increment: 1 } } });
        await tx.driveCostumeSlot.update({ where: { id: booking.slotId }, data: { reserved: { decrement: 1 } } });
      }
      const changed = await tx.driveCostumeBooking.update({ where: { id: booking.id }, data: { status: input.status, version: { increment: 1 },
        ...(input.status === 'INSTALLED' ? { installedBy: actor.userId } : {}), ...(input.status === 'INSPECTED' ? { inspectedBy: actor.userId } : {}),
      } });
      // The collection secret is deliberately omitted from audit and command payloads.
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.costume.status', resourceType: 'DriveCostumeBooking', resourceId: booking.id, requestId: req.id, metadata: { before: booking.status, after: changed.status, reason: input.reason, ...(input.issuedItems?{issuedItems:input.issuedItems}:{}),...(input.evidenceAssetIds?{evidenceAssetIds:input.evidenceAssetIds}:{}),...(input.inspectionChecklist?{inspectionChecklist:input.inspectionChecklist}:{}), ...(input.status==='CLOSED'?{removalConfirmed:true,returnDisposition:input.returnDisposition}:{}) } } });
      return { id: changed.id, status: changed.status, version: changed.version };
    } });
  });
}
