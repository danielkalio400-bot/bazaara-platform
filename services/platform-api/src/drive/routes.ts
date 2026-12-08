import { driveRecognitionRoutes } from './recognition-routes.js';
import {drivePoolRoutes} from './pool-routes.js';
import {driveDriversDayRoutes} from './drivers-day-routes.js';
import {driveAssistanceRoutes} from './assistance-routes.js';
import {captureAssignedIdentity,readAssignedIdentity} from './assigned-identity.js';
import {driveDutyRoutes} from './duty-routes.js';
import {beginDriverDuty,observeDriverDuty,dutyEligible,stopDriverDutyIfReady} from './duty-service.js';
import {driveSeasonalAudioRoutes} from './seasonal-audio-routes.js';
import {driveCampaignInteractionRoutes} from './campaign-interaction-routes.js';
import { driveCampaignRoutes } from './campaign-routes.js';
import { driveCostumeRoutes } from './costume-routes.js';
import {driverCommission} from "./program-service.js";
import {splitEntitlement} from "./program-policy.js";
import {ledgerBalance} from './finance.js';
import { BAZAARA_PASSENGER_SEATS, TERMINAL } from "./domain.js";
import {requireDriveDriverScope} from "./access.js";
import { randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db, Prisma } from "@bazaara/db";
import { constantTimeStringEqual, sha256Base64Url } from "@bazaara/security";
import type { DriveDispatchOfferContract, DriveDriverProfileContract, DriveDriverWalletContract, DrivePricingQuoteContract, DriveRideContract, DriveRideRequestResponseContract, DriveWalletContextContract } from "@bazaara/contracts";
import { requireAuth, requireNativeScope, resolveAuth } from "../auth.js";
import { requirePermission } from "../authorization.js";
import { audit } from "../audit.js";
import { AppError } from "../errors.js";
import { withIdempotency } from "../idempotency.js";
import { appendOutboxEvent } from "../outbox.js";
import { captureAcceptedFare } from "./finance.js";
import { assertTransportAvailable } from "../transport/workload.js";
import { env } from "../config.js";
import {
  DRIVE_DEFAULT_MAX_PICKUP_DISTANCE_METERS, DRIVE_DEFAULT_MAX_PICKUP_ETA_SECONDS, DRIVE_DRIVER_CANCEL_FEE_BPS, DRIVE_DROPOFF_VIOLATION_FEE_BPS,
  DRIVE_OFFER_TTL_SECONDS, DRIVE_PLATFORM_FEE_BPS, DRIVE_PRICING_RULE_VERSION, applyDriverPenalty, assignNearestDriver, calculateDrivePrice, currentDriveRules,
  estimatePickupEtaSeconds, getDriveFinanceSnapshot, getDriverWalletReconciliation, haversineMeters, listDriverPayouts, moveDriverEarningsToWallet, pickupPointFromJson, releaseRideFare, reserveRideFare, safeMinor, securePlatformCharge, settleRideFare,
} from "./service.js";
import { areaAvailability, driveServiceAreaRoutes, readServiceAreas } from "./service-areas.js";
import { currentDriverDocumentsWhere, driverCanGoOnline } from "./driver-compliance.js";
import { driveOperationsReadRoutes } from "./operations-read.js";
import { queueNotificationTx } from "../notifications/service.js";
import { driveTransaction } from "./transactions.js";
import { expireDriveOffers } from "./dispatch-worker.js";
import { driveOfferPolicyRoutes, recordOfferNonAcceptance } from "./offer-policy.js";
import { driveVoiceRoutes } from "./voice-routes.js";
import {driveUiRoutes} from "./ui-routes.js";
import {driveReadiness, localAvailabilityEnabled} from "./readiness.js";
import {driveVerificationRoutes} from "./verification-routes.js";
import {vehicleModelYearWhere} from "./vehicle-eligibility.js";
import {categoryPassengers,vehicleModelYearEligible,vehicleModelYearIssue} from "@bazaara/contracts";
import { driveTripRoutes } from "./trip-routes.js";
import { driveWebsiteRoutes } from "./website-routes.js";
import { driveSeasonalRoutes } from "./seasonal-routes.js";
import { rideView, pricingView,pricingForDriver } from "./views.js";
import { listActivity, walletContract } from "../pay/service.js";

const locationSchema = z.object({ label: z.string().trim().min(2).max(240), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
const priceSchema = z.object({ pickup: locationSchema, dropoff: locationSchema, rideClass: z.enum(["GO","COMFORT","XL","PREMIUM","TRAVELLERS"]), distanceMeters: z.number().int().min(200).max(500_000), durationSeconds: z.number().int().min(60).max(86400), tollsMinor: z.number().int().min(0).max(100_000_000).default(0), feesMinor: z.number().int().min(0).max(100_000_000).default(0), discountsMinor: z.number().int().min(0).max(100_000_000).default(0) });
const rideSchema = z.object({ quoteId: z.string().min(1), scheduledFor: z.string().datetime().optional(), pickupNotes: z.string().trim().max(500).optional() });
const statusSchema = z.object({ status: z.enum(["DRIVER_ARRIVING","DRIVER_ARRIVED","WAITING","RIDER_VERIFIED","IN_PROGRESS","COMPLETED","CANCELLED"]), reason: z.string().trim().min(3).max(500).optional(), riderPin: z.string().regex(/^\d{4}$/).optional(), actualLocation: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(), forceOutsideDropoff: z.boolean().default(false) }).superRefine((input,ctx)=>{ if(input.status==="CANCELLED"&&!input.reason)ctx.addIssue({code:"custom",path:["reason"],message:"Cancellation reason is required"}); if(input.status==="RIDER_VERIFIED"&&!input.riderPin)ctx.addIssue({code:"custom",path:["riderPin"],message:"Rider PIN is required"}); if(input.status==="COMPLETED"&&!input.actualLocation)ctx.addIssue({code:"custom",path:["actualLocation"],message:"Actual drop-off location is required"}); if(input.status==="COMPLETED"&&input.forceOutsideDropoff&&!input.reason)ctx.addIssue({code:"custom",path:["reason"],message:"A reason is required for an outside-drop-off override"}); });
const driverProfileSchema = z.object({ serviceClasses: z.array(z.enum(["GO","COMFORT","XL","PREMIUM","TRAVELLERS"])).min(1).max(5).default(["GO"]), maxPickupDistanceMeters: z.number().int().min(1000).max(30_000).default(DRIVE_DEFAULT_MAX_PICKUP_DISTANCE_METERS), maxPickupEtaSeconds: z.number().int().min(120).max(3600).default(DRIVE_DEFAULT_MAX_PICKUP_ETA_SECONDS), vehicle: z.object({ rideClass:z.enum(["GO","COMFORT","XL","PREMIUM","TRAVELLERS"]),make:z.string().trim().min(2).max(80),model:z.string().trim().min(1).max(80),color:z.string().trim().min(2).max(40),plateNumber:z.string().trim().min(3).max(32),capacity:z.number().int().min(1).max(12).default(4) }).optional() });
const driverLocationSchema=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),accuracyMeters:z.number().min(0).max(5000).optional(),recordedAt:z.string().datetime().optional(),mocked:z.boolean().optional(),online:z.boolean().optional()});
const driverDocumentSchema=z.object({type:z.enum(["DRIVER_LICENCE","VEHICLE_INSURANCE","VEHICLE_INSPECTION","IDENTITY_SUPPORTING"]),assetId:z.string().min(1),documentNumber:z.string().trim().min(2).max(120).optional(),expiresAt:z.string().datetime().optional()});
const fuelPriceSchema=z.object({priceMinorPerLitre:z.number().int().positive().max(10_000_000),referencePriceMinorPerLitre:z.number().int().positive().max(10_000_000).optional(),source:z.string().trim().min(2).max(160),evidenceUrl:z.string().trim().url().refine(value=>value.startsWith("https://"),"An HTTPS evidence URL is required").optional(),effectiveFrom:z.string().datetime().optional(),metadata:z.record(z.string(),z.unknown()).optional()});
const driverTransitions:Record<string,readonly string[]>={DRIVER_ASSIGNED:["DRIVER_ARRIVING"],DRIVER_ARRIVING:["DRIVER_ARRIVED"],DRIVER_ARRIVED:["WAITING","RIDER_VERIFIED"],WAITING:["RIDER_VERIFIED"],RIDER_VERIFIED:["IN_PROGRESS"],IN_PROGRESS:["COMPLETED"],COMPLETED:[],CANCELLED:[]};
const riderCancellationStates=new Set(["REQUESTED","MATCHING","DRIVER_ASSIGNED","DRIVER_ARRIVING","DRIVER_ARRIVED","WAITING"]);
function assertDriverTransition(current:string,next:string){if(!(driverTransitions[current]??[]).includes(next))throw new AppError("CONFLICT",`Cannot transition ride from ${current} to ${next}`,409)}
const quoteContract = pricingView;
const rideContract = rideView;
function profileContract(p:any):DriveDriverProfileContract{return{userId:p.userId,approvalStatus:p.approvalStatus,availability:p.availability,serviceClasses:p.serviceClasses,walletBalanceMinor:safeMinor(p.walletBalanceMinor),platformDebtMinor:safeMinor(p.platformDebtMinor),maxPickupDistanceMeters:p.maxPickupDistanceMeters,maxPickupEtaSeconds:p.maxPickupEtaSeconds,lastLocationAt:p.lastLocationAt?.toISOString()??null}}
function offerContract(o:any,rate=1500):DriveDispatchOfferContract{return{id:o.id,rideId:o.rideId,status:o.status,pickupDistanceMeters:o.pickupDistanceMeters,pickupEtaSeconds:o.pickupEtaSeconds,searchRadiusMeters:o.searchRadiusMeters,expiresAt:o.expiresAt.toISOString(),quote:pricingForDriver(o.ride.quote,rate)}}
async function expireOffers(driverUserId:string){for(const rideId of await expireDriveOffers({driverUserId}))await assignNearestDriver(rideId)}

export async function driveRoutes(app:FastifyInstance){
 app.addHook("onRequest", async (request, reply) => {
   const route = request.routeOptions.url ?? "";
   if (route === "/v1/drive/seasonal") return reply.header("Cache-Control", "no-store").send({ release: null });
   if (/^\/v1\/drive\/(?:seasonal-audio|(?:public-)?campaigns|(?:public-)?drivers-day|pool)(?:\/|$)/.test(route) ||
       /^\/v1\/drive\/costumes(?:$|\/book$|\/:id\/(?:appointment|reuse)$)/.test(route)) {
     throw new AppError("NOT_FOUND", "Route not found", 404);
   }
 });
 await driveRecognitionRoutes(app);
 await driveOfferPolicyRoutes(app);
 await driveUiRoutes(app);
 await driveDutyRoutes(app);
 await driveAssistanceRoutes(app);
 await driveVerificationRoutes(app);
 await driveServiceAreaRoutes(app);
 await driveOperationsReadRoutes(app);
 await driveTripRoutes(app);
 await driveWebsiteRoutes(app);
 await driveSeasonalRoutes(app);
  await driveCostumeRoutes(app);
  await driveDriversDayRoutes(app);
  await drivePoolRoutes(app);
  await driveCampaignRoutes(app);
 await driveSeasonalAudioRoutes(app);
 await driveCampaignInteractionRoutes(app);
 await driveVoiceRoutes(app);
 app.get("/v1/drive/fuel-policy",async()=>{const r=await currentDriveRules();return{status:r.fuelStatus,source:r.fuelSource,evidenceUrl:r.fuelEvidenceUrl,effectiveFrom:r.fuelEffectiveFrom,priceMinorPerLitre:r.fuelPricePerLitreMinor===null?null:safeMinor(r.fuelPricePerLitreMinor),referencePriceMinorPerLitre:r.fuelReferencePricePerLitreMinor===null?null:safeMinor(r.fuelReferencePricePerLitreMinor),fuelIndexBps:r.fuelIndexBps,weightBps:r.fuelWeightBps,maxAdjustmentBps:r.fuelMaxAdjustmentBps,maxAgeDays:r.fuelMaxAgeDays,disclaimer:"BAZAARA fuel adjustment is a commercial pricing policy, not a government-set surcharge. Quote prices are frozen when accepted."}});
 app.get("/v1/drive/capabilities",async()=>{const r=await currentDriveRules();return{rideClasses:["GO","COMFORT","XL","PREMIUM","TRAVELLERS"],pricing:"SERVER_SNAPSHOT",fareNegotiation:false,nearbyAutoDispatch:true,automaticFuelRegulation:false,fareWalletLock:true,platformFeeBps:DRIVE_PLATFORM_FEE_BPS,driverCancellationFeeBps:DRIVE_DRIVER_CANCEL_FEE_BPS,driverNoShowFeeBps:3000,customerCancellationFeeBps:2000,customerNoShowFeeBps:2000,independentDropoffPin:true,pickupOfferTtlSeconds:DRIVE_OFFER_TTL_SECONDS,callUnlockMeters:r.callUnlockMeters,callUnlockEtaSeconds:r.callUnlockEtaSeconds,maxPickupDistanceMeters:r.maxPickupDistanceMeters,maxPickupEtaSeconds:r.maxPickupEtaSeconds,dropoffGeofenceMeters:r.dropoffGeofenceMeters,requestRequiresBazId:true}});
 app.get("/v1/drive/rides", async request => {
  const auth = await requireAuth(request);
  const query = z.object({ status: z.string().trim().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }).parse(request.query);
  const rides = await db.driveRide.findMany({
    where: { riderUserId: auth.userId, status: query.status || undefined },
    include: { quote: true, fareHold: true },
    orderBy: { createdAt: "desc" },
    take: query.limit,
  });
  return { rides: rides.map((row) => ({
    ride: rideContract(row),
    pricing: quoteContract(row.quote),
    pickup: row.quote.pickup,
    dropoff: row.quote.dropoff,
    fareHoldStatus: row.fareHold?.status ?? null,
  })) };
 });

 app.get("/v1/drive/rides/:id",async request=>{const auth=await requireAuth(request);const{id}=z.object({id:z.string()}).parse(request.params);const ride=await db.driveRide.findFirst({where:{id,OR:[{riderUserId:auth.userId},{driverUserId:auth.userId}]},include:{quote:true,events:{orderBy:{createdAt:"asc"}},penalties:true}});if(!ride)throw new AppError("NOT_FOUND","Ride not found",404);let driver:any=null;if(ride.driverUserId){const[user,profile]=await Promise.all([db.user.findUnique({where:{id:ride.driverUserId},select:{displayName:true}}),db.driveDriverProfile.findUnique({where:{userId:ride.driverUserId},include:{vehicles:{where:{active:true,status:"APPROVED",rideClass:ride.quote.rideClass},orderBy:{updatedAt:"desc"},take:1}}})]);const captured=readAssignedIdentity(ride.driverUserId,ride.events);if(profile||captured){const v=captured?.vehicle??profile?.vehicles[0]??null;driver={displayName:captured?.displayName??(user?.displayName?.trim()||"Driver"),ratingAverage:profile?.ratingAverage==null?null:Number(profile.ratingAverage),ratingCount:profile?.ratingCount??0,assignmentSource:captured?"ACCEPTED_ASSIGNMENT":"CURRENT_PROFILE",vehicle:v?{make:v.make,model:v.model,color:v.color,plateNumber:v.plateNumber,rideClass:v.rideClass,capacity:v.capacity}:null}}}const lastDispatch = ride.events.findLast(event => ['DISPATCH_OFFERED','DISPATCH_NO_DRIVER'].includes(event.type));
 const matchingStatus = ride.status !== 'MATCHING' ? null : lastDispatch?.type === 'DISPATCH_NO_DRIVER' ? 'NO_DRIVER'
   : Date.now() - Math.max(+ride.createdAt, +(ride.scheduledFor ?? 0) - 20 * 60_000) >= 30_000 ? 'STILL_SEARCHING' : 'SEARCHING';
 return{ride:rideContract(ride),matchingStatus,pricing:pricingForDriver(ride.quote,ride.platformFeeBps),pickup:ride.quote.pickup,dropoff:ride.quote.dropoff,driver,events:ride.events.filter(event=>!event.type.startsWith('DISPATCH_')).map(e=>({type:e.type,createdAt:e.createdAt.toISOString(),payload:e.payload})),penalties:ride.penalties.map(p=>({type:p.type,rateBps:p.rateBps,amountMinor:safeMinor(p.amountMinor),status:p.status,reason:p.reason}))}});
 app.get("/v1/drive/wallet",async request=>{
  const auth=await requireAuth(request);
  const [wallet,activity,held,settled,recentRides,profile]=await Promise.all([
    walletContract(auth.userId),
    listActivity(auth.userId),
    db.driveFareHold.aggregate({where:{OR:[{payerUserId:auth.userId},{payerUserId:null,riderUserId:auth.userId}],status:"HELD"},_sum:{amountMinor:true},_count:{_all:true}}),
    db.driveFareHold.aggregate({where:{OR:[{payerUserId:auth.userId},{payerUserId:null,riderUserId:auth.userId}],status:"SETTLED"},_sum:{amountMinor:true},_count:{_all:true}}),
    db.driveRide.findMany({where:{riderUserId:auth.userId},include:{quote:true},orderBy:{createdAt:"desc"},take:12}),
    db.driveDriverProfile.findUnique({where:{userId:auth.userId}}),
  ]);
  const reconciliation=profile?await getDriverWalletReconciliation(auth.userId,wallet.currency):null;
  const response: DriveWalletContextContract = {
    wallet,
    heldFareMinor:safeMinor(held._sum.amountMinor??0n),
    activeRideCount:held._count._all,
    completedRideCount:settled._count._all,
    completedSpendMinor:safeMinor(settled._sum.amountMinor??0n),
    recentActivity:activity.filter(item=>item.kind.startsWith("DRIVE_")).slice(0,20),
    recentRides:recentRides.map(row=>({id:row.id,status:row.status,rideClass:row.quote.rideClass,totalMinor:safeMinor(row.quote.totalMinor),currency:row.quote.currency,createdAt:row.createdAt.toISOString()})),
    driver:profile&&reconciliation?{
      approvalStatus:profile.approvalStatus,
      earningsBalanceMinor:safeMinor(profile.walletBalanceMinor),
      platformDebtMinor:safeMinor(profile.platformDebtMinor),
      payoutAvailableMinor:safeMinor(reconciliation.payoutAvailableMinor),
      payWalletBalanceMinor:safeMinor(reconciliation.payWalletBalanceMinor),
      driveLedgerBalanceMinor:safeMinor(reconciliation.driveLedgerBalanceMinor),
      reconciled:reconciliation.reconciled,
    }:null,
  };
  return response;
 });
 app.get("/v1/drive/driver/payouts",async request=>{const auth=await requireAuth(request);return{payouts:await listDriverPayouts(auth.userId)}});
 app.post("/v1/drive/driver/payouts",async(request,reply)=>{const auth=await requireAuth(request);const key=request.headers["idempotency-key"]?.toString().trim();if(!key||key.length<8)throw new AppError("BAD_REQUEST","Idempotency-Key is required",400);const input=z.object({amountMinor:z.number().int().positive().max(100_000_000_000).optional()}).parse(request.body??{});const result=await moveDriverEarningsToWallet({driverUserId:auth.userId,amountMinor:input.amountMinor,idempotencyKey:key});await audit({actorUserId:auth.userId,action:"drive.driver.payout-to-wallet.self",resourceType:"DriveDriverPayout",resourceId:result.payout.id,requestId:request.id,ipAddress:request.ip,metadata:{amountMinor:result.payout.amountMinor,replayed:result.replayed,actionState:result.replayed?"ALREADY_DONE":"COMPLETED"}});return reply.code(result.replayed?200:201).header("x-idempotent-replay",String(result.replayed)).send(result)});
 // Driver onboarding, compliance and dispatch.
 app.post("/v1/drive/driver/profile",async request=>{
  const auth=await requireAuth(request);requireDriveDriverScope(auth);const input=driverProfileSchema.parse(request.body);
  if(input.vehicle)throw new AppError("CONFLICT","Use the vehicle selection and private verification steps before submitting a vehicle.",409);
  const profile=await driveTransaction(async tx=>{
   const active=await tx.driveRide.count({where:{driverUserId:auth.userId,status:{notIn:TERMINAL}}});
   if(active)throw new AppError("CONFLICT","Finish or resolve the active trip before editing driver or vehicle details",409);
   const p=await tx.driveDriverProfile.upsert({where:{userId:auth.userId},update:{serviceClasses:input.serviceClasses,maxPickupDistanceMeters:input.maxPickupDistanceMeters,maxPickupEtaSeconds:input.maxPickupEtaSeconds},create:{userId:auth.userId,serviceClasses:input.serviceClasses,maxPickupDistanceMeters:input.maxPickupDistanceMeters,maxPickupEtaSeconds:input.maxPickupEtaSeconds}});

   return tx.driveDriverProfile.findUniqueOrThrow({where:{id:p.id}});
  });
  return{profile:profileContract(profile)};
 });
 app.get("/v1/drive/driver/profile", async request => {
   const auth = await requireAuth(request);
   requireDriveDriverScope(auth);
   const profile = await db.driveDriverProfile.findUnique({
     where: { userId: auth.userId }, include: { vehicles: true, documents: true },
   });
   if (!profile) throw new AppError("NOT_FOUND", "Driver profile not found", 404);
   const [application, canGoOnline] = await Promise.all([
     db.driveVerificationCase.findUnique({ where: { userId: auth.userId }, select: { status: true, submittedAt: true } }),
     driverCanGoOnline(db, profile.id, new Date()),
   ]);
   return {
     profile: profileContract(profile), vehicles: profile.vehicles, documents: profile.documents,
     destinationMode: profile.destinationMode, application, canGoOnline,
     offerRestrictedUntil: profile.offerRestrictedUntil && profile.offerRestrictedUntil > new Date() ? profile.offerRestrictedUntil : null,
   };
 });
 app.patch("/v1/drive/driver/destination", async request => {
  const auth = await requireAuth(request);
  requireDriveDriverScope(auth);
  const { destination } = z.object({ destination: locationSchema.strict().nullable() }).strict().parse(request.body);
  const mode = destination ? { ...destination, expiresAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString() } : null;
  const updated = await db.driveDriverProfile.updateMany({
    where: { userId: auth.userId, approvalStatus: "APPROVED" },
    data: { destinationMode: mode ?? Prisma.DbNull },
  });
  if (!updated.count) throw new AppError("CONFLICT", "Driver approval is required to set a destination.", 409);
  return { destinationMode: mode };
 });
 app.post("/v1/drive/driver/documents",async(request,reply)=>{const auth=await requireAuth(request);requireDriveDriverScope(auth);const input=driverDocumentSchema.parse(request.body);const profile=await db.driveDriverProfile.findUnique({where:{userId:auth.userId}});if(!profile)throw new AppError("CONFLICT","Complete driver onboarding first",409);const asset=await db.mediaAsset.findUnique({where:{id:input.assetId}});if(!asset||asset.ownerUserId!==auth.userId||asset.status!=="READY"||asset.visibility!=="PRIVATE")throw new AppError("BAD_REQUEST","A ready private document asset owned by this driver is required",400);const document=await db.driveDriverDocument.create({data:{driverProfileId:profile.id,type:input.type,assetId:input.assetId,documentNumber:input.documentNumber,expiresAt:input.expiresAt?new Date(input.expiresAt):undefined,status:"PENDING"}});return reply.code(201).send({document})});
 app.post("/v1/drive/driver/offline",async request=>{
  const auth=await requireAuth(request);requireDriveDriverScope(auth);
  return driveTransaction(async tx=>{
   const active=await tx.driveRide.count({where:{driverUserId:auth.userId,status:{notIn:TERMINAL}}});
   if(active)throw new AppError("CONFLICT","Finish or resolve your active trip before going offline",409);
   await stopDriverDutyIfReady(tx,auth.userId);
   await tx.driveDispatchOffer.updateMany({where:{driverUserId:auth.userId,status:"OFFERED"},data:{status:"WITHDRAWN",respondedAt:new Date()}});
   const profile=await tx.driveDriverProfile.update({where:{userId:auth.userId},data:{availability:"OFFLINE"}});return{profile:profileContract(profile)};
  });
 });
 app.post("/v1/drive/driver/location",async request=>{
  const auth=await requireAuth(request);requireDriveDriverScope(auth);const input=driverLocationSchema.parse(request.body);
  const sampled=input.recordedAt?new Date(input.recordedAt):new Date();
  if(Date.now()-sampled.getTime()>30000||sampled.getTime()>Date.now()+5000)throw new AppError("CONFLICT","A fresh driver location is required",409);
  if((env.DRIVE_LIVE_ENABLED||localAvailabilityEnabled())&&(!input.recordedAt||input.mocked))throw new AppError("CONFLICT","Use a current location from this device",409);
  if (input.online === true && (await driveReadiness()).availabilityMode === "CLOSED") {
   throw new AppError("CONFIGURATION_REQUIRED", "Driver availability is closed in this region. Contact Drive Operations for launch status.", 503);
  }
  const updated=await driveTransaction(async tx=>{
   const profile=await tx.driveDriverProfile.findUnique({where:{userId:auth.userId}});
   if(!profile)throw new AppError("CONFLICT","Complete driver onboarding first",409);
   if(input.online!==undefined){
    const active=await tx.driveRide.count({where:{driverUserId:auth.userId,status:{notIn:TERMINAL}}});
    if(active)throw new AppError("CONFLICT","Use location updates without changing availability during an active trip",409);
   }
   if(input.online===true){
    if(profile.approvalStatus!=="APPROVED")throw new AppError("FORBIDDEN","Operations approval is required before going online",403);
    if(!await driverCanGoOnline(tx,profile.id,new Date()))throw new AppError("FORBIDDEN","Valid approved vehicle and current documents are required before going online",403);
   }
   const dutyNow=new Date();
   if(input.online===true)await beginDriverDuty(tx,auth.userId,dutyNow);
   else if(input.online===false)await stopDriverDutyIfReady(tx,auth.userId,dutyNow);
   else if(['ONLINE','BUSY'].includes(profile.availability))await observeDriverDuty(tx,auth.userId,dutyNow);
   let availability = input.online === undefined ? undefined : input.online ? "ONLINE" : "OFFLINE";
   if (input.online === undefined && profile.availability === "ONLINE" &&
       (!await driverCanGoOnline(tx, profile.id, new Date())||!await dutyEligible(tx,auth.userId,dutyNow))) {
     const active = await tx.driveRide.count({ where: { driverUserId: auth.userId, status: { notIn: TERMINAL } } });
     if (!active) {
       availability = "OFFLINE";
       await stopDriverDutyIfReady(tx,auth.userId,dutyNow);
       await tx.auditLog.create({ data: {
         actorUserId: auth.userId, action: "drive.driver.availability.eligibility_revoked",
         resourceType: "DriveDriverProfile", resourceId: profile.id, requestId: request.id,
       } });
       await tx.driveDispatchOffer.updateMany({
         where: { driverUserId: auth.userId, status: "OFFERED" },
         data: { status: "WITHDRAWN", respondedAt: new Date() },
       });
     }
   }
   const newer=!profile.lastLocationAt||sampled.getTime()>=profile.lastLocationAt.getTime();
   return tx.driveDriverProfile.update({where:{id:profile.id},data:{
    ...(newer?{currentLatitude:input.latitude,currentLongitude:input.longitude,locationAccuracyMeters:input.accuracyMeters??null,lastLocationAt:sampled,locationMocked:input.mocked??false}:{}),
    availability,
   }});
  });
  if(env.DRIVE_LIVE_ENABLED&&updated.availability==="ONLINE"){
   const rides=await db.driveRide.findMany({where:{status:{in:["MATCHING","REQUESTED"]},driverUserId:null,OR:[{scheduledFor:null},{scheduledFor:{lte:new Date(Date.now()+20*60000)}}]},orderBy:{createdAt:"asc"},take:10,select:{id:true}});
   for(const ride of rides)await assignNearestDriver(ride.id).catch(()=>request.log.warn("Drive dispatch will retry"));
  }
  return{profile:profileContract(updated)};
 });
 app.get("/v1/drive/driver/wallet", async request => {
  const auth = await requireAuth(request);
  const profile = await db.driveDriverProfile.findUnique({ where: { userId: auth.userId } });
  if (!profile) throw new AppError("NOT_FOUND", "Driver profile not found", 404);
  const [reconciliation, entries, payouts] = await Promise.all([
    getDriverWalletReconciliation(auth.userId),
    db.driveDriverLedgerEntry.findMany({ where: { driverUserId: auth.userId }, orderBy: { createdAt: "desc" }, take: 100 }),
    listDriverPayouts(auth.userId, 20),
  ]);
  const response: DriveDriverWalletContract = {
    currency: reconciliation.currency,
    walletBalanceMinor: safeMinor(profile.walletBalanceMinor),
    ledgerBalanceMinor: safeMinor(reconciliation.driveLedgerBalanceMinor),
    platformDebtMinor: safeMinor(profile.platformDebtMinor),
    payoutAvailableMinor: safeMinor(reconciliation.payoutAvailableMinor),
    payWalletBalanceMinor: safeMinor(reconciliation.payWalletBalanceMinor),
    reconciled: reconciliation.reconciled,
    payouts,
    entries: entries.map((entry) => ({
      id: entry.id,
      rideId: entry.rideId,
      type: entry.type,
      amountMinor: safeMinor(entry.amountMinor),
      balanceAfterMinor: safeMinor(entry.balanceAfterMinor),
      metadata: entry.metadata,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
  return response;
 });
 app.get("/v1/drive/driver/rides/current",async request=>{const auth=await requireAuth(request);requireDriveDriverScope(auth);const ride=await db.driveRide.findFirst({where:{driverUserId:auth.userId,status:{in:["DRIVER_ASSIGNED","DRIVER_ARRIVING","DRIVER_ARRIVED","WAITING","RIDER_VERIFIED","IN_PROGRESS"]}},include:{quote:true,penalties:true},orderBy:{acceptedAt:"desc"}});return ride?{ride:rideContract(ride),pricing:pricingForDriver(ride.quote,ride.platformFeeBps),pickup:ride.quote.pickup,dropoff:ride.quote.dropoff,pickupNotes:ride.pickupNotes,penalties:ride.penalties.map(p=>({type:p.type,rateBps:p.rateBps,amountMinor:safeMinor(p.amountMinor),status:p.status,reason:p.reason}))}:{ride:null}});
 app.get("/v1/drive/driver/offers/current",async request=>{const auth=await requireAuth(request);requireDriveDriverScope(auth);await expireOffers(auth.userId);const now=new Date();const profile=await db.driveDriverProfile.findUnique({where:{userId:auth.userId},select:{id:true,availability:true}});if(profile?.availability!=="ONLINE"||!await driverCanGoOnline(db,profile.id,now)||!await dutyEligible(db,auth.userId,now))return{offer:null};const offer=await db.driveDispatchOffer.findFirst({where:{driverUserId:auth.userId,status:"OFFERED",expiresAt:{gt:new Date()}},orderBy:{createdAt:"desc"},include:{ride:{include:{quote:true}}}});return{offer:offer?offerContract(offer,await driverCommission(db as unknown as Prisma.TransactionClient,auth.userId)):null}});
 app.post("/v1/drive/driver/offers/:id/accept", async request => {
   const auth = await requireAuth(request);
   requireDriveDriverScope(auth);
   const { id } = z.object({ id: z.string() }).parse(request.params);
   const input = z.object({ expectedCommissionBps: z.union([z.literal(0), z.literal(500), z.literal(1500), z.literal(2500)]).optional() }).strict().parse(request.body ?? {});
   const rules = await currentDriveRules();
   const ride = await driveTransaction(async tx => {
     const offer = await tx.driveDispatchOffer.findUnique({ where: { id } });
     if (!offer || offer.driverUserId !== auth.userId) throw new AppError("NOT_FOUND", "Dispatch offer not found", 404);
     const offeredRide = await tx.driveRide.findUniqueOrThrow({ where: { id: offer.rideId }, include: { quote: true } });
     if (offer.status === "ACCEPTED" && offeredRide.driverUserId === auth.userId) return offeredRide;
     if (!env.DRIVE_LIVE_ENABLED) throw new AppError("CONFIGURATION_REQUIRED", "Live bookings are closed", 503);
     const now = new Date();
     if (offer.status !== "OFFERED" || offer.expiresAt <= now) throw new AppError("CONFLICT", "Dispatch offer expired", 409);
     if (offeredRide.riderUserId === auth.userId) throw new AppError("CONFLICT", "You cannot accept your own ride request", 409);
     const [profile, user, areas] = await Promise.all([
       tx.driveDriverProfile.findUnique({ where: { userId: auth.userId } }),
       tx.user.findUnique({ where: { id: auth.userId }, select: { status: true, region: true, deletedAt: true, displayName:true } }),
       readServiceAreas(tx, env.REGION),
     ]);
     const category = offeredRide.quote.rideClass;
     if (!profile || profile.approvalStatus !== "APPROVED" || profile.availability !== "ONLINE" || !profile.serviceClasses.includes(category)
       || (profile.offerRestrictedUntil !== null && profile.offerRestrictedUntil > now)
       || !user || user.status !== "ACTIVE" || user.deletedAt || user.region && user.region !== env.REGION) {
       throw new AppError("CONFLICT", "Driver must be approved and available in this market", 409);
     }
     const pickup = pickupPointFromJson(offeredRide.quote.pickup);
     const position = profile.currentLatitude === null || profile.currentLongitude === null ? null
       : { latitude: profile.currentLatitude, longitude: profile.currentLongitude };
     if (!pickup || !position || !profile.lastLocationAt || +now - +profile.lastLocationAt > 120_000
       || +profile.lastLocationAt - +now > 5_000 || profile.locationMocked) {
       throw new AppError("CONFLICT", "A current driver location is required to accept the offer", 409);
     }
     const tripTime = offeredRide.scheduledFor ?? now;
     const distance = haversineMeters(pickup, position);
     if (!areaAvailability(areas, env.REGION, pickup, category, tripTime).allowed
       || !areaAvailability(areas, env.REGION, position, category, tripTime).allowed
       || distance > Math.min(profile.maxPickupDistanceMeters, rules.maxPickupDistanceMeters)
       || estimatePickupEtaSeconds(distance) > Math.min(profile.maxPickupEtaSeconds, rules.maxPickupEtaSeconds)) {
       throw new AppError("CONFLICT", "This offer is outside your current pickup limits or service area", 409);
     }
     const [selectedVehicle, documentsCurrent, committed] = await Promise.all([
       tx.driveVehicle.findFirst({ where: {
         driverProfileId: profile.id, active: true, status: "APPROVED", rideClass: category,
         capacity: { gte: categoryPassengers(category) }, ...vehicleModelYearWhere(category),
         AND: [{ OR: [{ insuranceDueAt: null }, { insuranceDueAt: { gt: now } }] },
           { OR: [{ inspectionDueAt: null }, { inspectionDueAt: { gt: now } }] }],
       },orderBy:[{updatedAt:"desc"},{id:"asc"}] }),
       tx.driveDriverProfile.count({ where: { id: profile.id, AND: currentDriverDocumentsWhere(now) } }),
       tx.driveRide.count({ where: { driverUserId: auth.userId, status: { notIn: TERMINAL } } }),
     ]);
     if (!selectedVehicle || !documentsCurrent)
       throw new AppError("CONFLICT", "Current approved vehicle and driver documents are required", 409);
     if (committed) throw new AppError("CONFLICT", "Finish the active trip before accepting another", 409);
     await assertTransportAvailable(tx, auth.userId, "DRIVE");
     if(!await dutyEligible(tx,auth.userId,now))throw new AppError("CONFLICT","A confirmed duty window and any required offline break are needed before accepting another offer.",409);
     const rate = await driverCommission(tx, auth.userId, now);
     if (input.expectedCommissionBps !== undefined && input.expectedCommissionBps !== rate)
       throw new AppError("CONFLICT", "Your plan changed. Refresh this offer before accepting.", 409);
     const acceptedAt = new Date();
     const claimed = await tx.driveDispatchOffer.updateMany({ where: { id, status: "OFFERED", expiresAt: { gt: acceptedAt } },
       data: { status: "ACCEPTED", respondedAt: acceptedAt } });
     if (claimed.count !== 1) throw new AppError("CONFLICT", "Dispatch offer expired", 409);
     const entitlement = splitEntitlement(offeredRide.quote.totalMinor, rate);
     const assignment = await tx.driveRide.updateMany({ where: { id: offer.rideId, status: "MATCHING", driverUserId: null },
       data: { driverUserId: auth.userId, status: "DRIVER_ASSIGNED", acceptedAt, platformFeeBps: rate, driverEarningsMinor: entitlement.driver } });
     if (assignment.count !== 1) throw new AppError("CONFLICT", "Ride is no longer available", 409);
     await captureAcceptedFare(tx, offer.rideId, acceptedAt);
     await appendOutboxEvent(tx, { aggregateType: "DriveRide", aggregateId: offer.rideId, eventType: "drive.offer.accepted", payload: { rideId: offer.rideId, offerId: id } });
     await tx.driveDispatchOffer.updateMany({ where: { rideId: offer.rideId, status: "OFFERED" }, data: { status: "WITHDRAWN", respondedAt: acceptedAt } });
     await tx.driveDriverProfile.update({ where: { userId: auth.userId }, data: { availability: "BUSY" } });
     await tx.driveRideEvent.create({ data: { rideId: offer.rideId, type: "DRIVER_ASSIGNED", payload: { driverUserId: auth.userId, offerId: id, assignment:captureAssignedIdentity(auth.userId,user.displayName,selectedVehicle,acceptedAt) } } });
     await queueNotificationTx(tx, { userId: offeredRide.riderUserId, category: "DRIVE", title: "Driver accepted your ride",
       body: "Open Drive to view your driver and pickup details.", resourceType: "DriveRide", resourceId: offer.rideId, channels: ["IN_APP", "PUSH"], mandatory: true });
     return tx.driveRide.findUniqueOrThrow({ where: { id: offer.rideId } });
   });
   return { ride: rideContract(ride) };
 });
 app.post("/v1/drive/driver/offers/:id/decline", async request => {
   const auth = await requireAuth(request);
   requireDriveDriverScope(auth);
   const { id } = z.object({ id: z.string() }).parse(request.params);
   const input = z.object({ reason: z.string().trim().max(240).optional() }).parse(request.body ?? {});
   const rideId = await driveTransaction(async tx => {
     const offer = await tx.driveDispatchOffer.findUnique({ where: { id } });
     if (!offer || offer.driverUserId !== auth.userId) throw new AppError("NOT_FOUND", "Dispatch offer not found", 404);
     if (offer.status === "DECLINED") return offer.rideId;
     const now = new Date();
     const changed = await tx.driveDispatchOffer.updateMany({ where: { id, status: "OFFERED", expiresAt: { gt: now } },
       data: { status: "DECLINED", respondedAt: now } });
     if (!changed.count) throw new AppError("CONFLICT", "Dispatch offer is no longer active", 409);
     await tx.driveRideEvent.create({ data: { rideId: offer.rideId, type: "DISPATCH_DECLINED", payload: { driverUserId: auth.userId, reason: input.reason ?? null } } });
     if (!input.reason) await recordOfferNonAcceptance(tx, offer.id, now);
     return offer.rideId;
   });
   await assignNearestDriver(rideId).catch(() => request.log.warn({ rideId }, "Drive redispatch will retry"));
   return { ok: true };
 });
 app.get("/v1/drive/driver/earnings",async request=>{const auth=await requireAuth(request);requireDriveDriverScope(auth);const p=await db.driveDriverProfile.findUnique({where:{userId:auth.userId}});if(!p)throw new AppError("NOT_FOUND","Driver profile not found",404);const[entries,reconciliation,payouts]=await Promise.all([db.driveDriverLedgerEntry.findMany({where:{driverUserId:auth.userId},orderBy:{createdAt:"desc"},take:100}),getDriverWalletReconciliation(auth.userId),listDriverPayouts(auth.userId,20)]);const pendingWallet=await db.wallet.findUnique({where:{ownerKey_currency:{ownerKey:`drive-driver-pending:${auth.userId}`,currency:reconciliation.currency}},include:{ledgerAccounts:true}});let pendingFareMinor=0n;const pendingAccountId=pendingWallet?.ledgerAccounts[0]?.id;if(pendingAccountId)pendingFareMinor=await db.$transaction(tx=>ledgerBalance(tx,pendingAccountId));return{pendingFareMinor:safeMinor(pendingFareMinor),currency:reconciliation.currency,walletBalanceMinor:safeMinor(p.walletBalanceMinor),platformDebtMinor:safeMinor(p.platformDebtMinor),payoutAvailableMinor:safeMinor(reconciliation.payoutAvailableMinor),payWalletBalanceMinor:safeMinor(reconciliation.payWalletBalanceMinor),driveLedgerBalanceMinor:safeMinor(reconciliation.driveLedgerBalanceMinor),ledgerBalanceMinor:safeMinor(reconciliation.driveLedgerBalanceMinor),reconciled:reconciliation.reconciled,payouts,entries:entries.map(e=>({id:e.id,rideId:e.rideId,type:e.type,amountMinor:safeMinor(e.amountMinor),balanceAfterMinor:safeMinor(e.balanceAfterMinor),createdAt:e.createdAt.toISOString()}))}});
 // Operations control centre.
 app.get("/v1/admin/drive/rides", async (request, reply) => {
  await requirePermission(request, "operations.mobility.manage");
  reply.header("Cache-Control", "private, no-store");
  const query = z.object({
    status: z.string().optional(), rideId: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  }).parse(request.query);
  const rides = await db.driveRide.findMany({
    where: { status: query.status, id: query.rideId },
    include: { quote: true, penalties: true, fareHold: { select: { firstCapturedAt: true, capturedAt: true, captureTiming: true } } },
    orderBy: { createdAt: "desc" },
    take: query.limit,
  });
  const ride = query.rideId ? rides[0] : undefined;
  let monitor = null;
  if (ride) {
    const [events, location, offers] = await Promise.all([
      db.driveRideEvent.findMany({
        where: { rideId: ride.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
        select: { id: true, type: true, createdAt: true },
      }),
      ride.driverUserId && !TERMINAL.includes(ride.status) && ride.acceptedAt
        ? db.driveDriverProfile.findFirst({
          where: { userId: ride.driverUserId, lastLocationAt: { gte: ride.acceptedAt }, locationMocked: false },
          select: { currentLatitude: true, currentLongitude: true, locationAccuracyMeters: true, lastLocationAt: true },
        })
        : null,
      db.driveDispatchOffer.findMany({
        where: { rideId: ride.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
        select: { id: true, driverUserId: true, status: true, createdAt: true, expiresAt: true, respondedAt: true },
      }),
    ]);
    monitor = {
      driverUserId: ride.driverUserId,
      pickup: locationSchema.safeParse(ride.quote.pickup).data ?? null,
      dropoff: locationSchema.safeParse(ride.quote.dropoff).data ?? null,
      arrivedAt: ride.arrivedAt, pickupVerifiedAt: ride.pickupVerifiedAt,
      dropoffVerifiedAt: ride.dropoffVerifiedAt, settledAt: ride.settledAt, fareCapture: ride.fareHold, events, location, offers,
    };
  }
  return {
    rides: rides.map(r => ({
      ride: rideContract(r), pricing: pricingForDriver(r.quote, r.platformFeeBps),
      penalties: r.penalties.map(p => ({ type: p.type, amountMinor: safeMinor(p.amountMinor), rateBps: p.rateBps })),
    })),
    ...(query.rideId ? { monitor } : {}),
  };
 });
 app.get("/v1/admin/drive/drivers",async request=>{await requirePermission(request,"operations.mobility.manage");const q=z.object({status:z.string().optional()}).parse(request.query);const drivers=await db.driveDriverProfile.findMany({where:{approvalStatus:q.status},include:{vehicles:true,documents:true},orderBy:{updatedAt:"desc"},take:200});return{drivers:drivers.map(d=>({profile:profileContract(d),vehicles:d.vehicles,documents:d.documents}))}});
 app.patch("/v1/admin/drive/drivers/:userId", async request => {
   const actor = await requirePermission(request, "operations.mobility.manage");
   const { userId } = z.object({ userId: z.string().min(1).max(120) }).parse(request.params);
   const input = z.object({ approvalStatus: z.enum(["PENDING","APPROVED","SUSPENDED","REJECTED"]),
     note: z.string().trim().max(500).optional() }).parse(request.body);
   return driveTransaction(async tx => {
     const candidate = await tx.driveDriverProfile.findUnique({ where: { userId }, include: { vehicles: true } });
     if (!candidate) throw new AppError("NOT_FOUND", "Driver profile not found", 404);
     const changed = candidate.approvalStatus !== input.approvalStatus;
     const auditChange = (actionState: "COMPLETED" | "ALREADY_DONE") => tx.auditLog.create({ data: {
       actorUserId: actor.userId, action: actionState === "COMPLETED" ? "drive.driver.approval.changed" : "drive.driver.approval.noop",
       resourceType: "DriveDriverProfile", resourceId: candidate.id, requestId: request.id, ipAddress: request.ip,
       metadata: { previousStatus: candidate.approvalStatus, approvalStatus: input.approvalStatus, note: input.note ?? null, actionState },
     } });
     if (!changed) {
       await auditChange("ALREADY_DONE");
       return { profile: profileContract(candidate), actionState: "ALREADY_DONE" as const };
     }
     if (candidate.approvalStatus === "SUSPENDED") await requirePermission(request, "admin.feature_flags");
     if ((candidate.approvalStatus === "SUSPENDED" || input.approvalStatus === "SUSPENDED") && (input.note?.length ?? 0) < 10)
       throw new AppError("BAD_REQUEST","Record a reason for a suspension or restoration.",400);
     if (input.approvalStatus === "APPROVED") {
       const verification = await tx.driveVerificationCase.findUnique({ where: { userId } });
       if (verification?.status !== "APPROVED")
         throw new AppError("CONFLICT","Review the complete vehicle and identity application before approval.",409);
       if (!candidate.vehicles.some(vehicle => vehicle.active && vehicle.status === "APPROVED" && vehicleModelYearEligible(vehicle)))
         throw new AppError("CONFLICT","Approve at least one eligible active vehicle before approving the driver.",409);
       if (!await tx.driveDriverProfile.count({ where: { id: candidate.id, AND: currentDriverDocumentsWhere(new Date()) } }))
         throw new AppError("CONFLICT","Current approved driver documents are required.",409);
     }
     if(!await tx.driveRide.count({where:{driverUserId:userId,status:{notIn:TERMINAL}}}))await stopDriverDutyIfReady(tx,userId);
     const updated = await tx.driveDriverProfile.update({ where: { userId }, data: {
       approvalStatus: input.approvalStatus, availability: "OFFLINE",
       ...(input.approvalStatus === "APPROVED" ? { approvedAt: new Date(), suspendedAt: null }
         : input.approvalStatus === "SUSPENDED" ? { suspendedAt: new Date() } : {}),
     } });
     await auditChange("COMPLETED");
     return { profile: profileContract(updated), actionState: "COMPLETED" as const };
   });
 });
 app.patch("/v1/admin/drive/documents/:id",async request=>{const auth=await requirePermission(request,"operations.mobility.manage");const{id}=z.object({id:z.string()}).parse(request.params);const input=z.object({status:z.enum(["PENDING","APPROVED","REJECTED"]),note:z.string().trim().max(500).optional()}).parse(request.body);const current=await db.driveDriverDocument.findUnique({where:{id}});if(!current)throw new AppError("NOT_FOUND","Driver document not found",404);if(input.status==="APPROVED"&&["DRIVER_LICENCE","VEHICLE_INSURANCE","VEHICLE_INSPECTION"].includes(current.type)&&(!current.expiresAt||current.expiresAt<=new Date()))throw new AppError("BAD_REQUEST","Current document expiry is required before approval",400);if(input.status==="APPROVED"&&current.status!=="APPROVED")throw new AppError("CONFLICT","Approve documents through the complete vehicle and identity application.",409);if(current.status===input.status){await audit({actorUserId:auth.userId,action:"drive.driver-document.status.noop",resourceType:"DriveDriverDocument",resourceId:current.id,requestId:request.id,ipAddress:request.ip,metadata:{status:input.status,note:input.note,type:current.type,actionState:"ALREADY_DONE"}});return{document:current,actionState:"ALREADY_DONE" as const}}const document=await db.driveDriverDocument.update({where:{id},data:{status:input.status,reviewedByUserId:auth.userId,reviewedAt:new Date(),metadata:{operationsNote:input.note??null}}});await audit({actorUserId:auth.userId,action:"drive.driver-document.status.changed",resourceType:"DriveDriverDocument",resourceId:document.id,requestId:request.id,ipAddress:request.ip,metadata:{status:input.status,note:input.note,type:document.type,actionState:"COMPLETED"}});return{document,actionState:"COMPLETED" as const}});
 app.patch("/v1/admin/drive/vehicles/:id",async request=>{const auth=await requirePermission(request,"operations.mobility.manage");const{id}=z.object({id:z.string()}).parse(request.params);const input=z.object({status:z.enum(["PENDING","APPROVED","SUSPENDED","REJECTED"]),note:z.string().trim().max(500).optional()}).parse(request.body);const current=await db.driveVehicle.findUnique({where:{id}});if(!current)throw new AppError("NOT_FOUND","Driver vehicle not found",404);if(input.status==="APPROVED"&&current.rideClass==="GO"&&current.capacity<BAZAARA_PASSENGER_SEATS)throw new AppError("BAD_REQUEST","Bazaara vehicles need at least 4 passenger seats, excluding the driver",400);if(input.status==="APPROVED"){if(!vehicleModelYearEligible(current))throw new AppError("CONFLICT",vehicleModelYearIssue(current.rideClass,current.modelYear)||"Operations must verify the model year against vehicle documents.",409);if(current.status!=="APPROVED"){const verification=await db.driveVerificationCase.findUnique({where:{vehicleId:current.id}});if(!verification||verification.status!=="APPROVED")throw new AppError("CONFLICT","Approve this vehicle through its complete verification application.",409);}}if(current.status===input.status){await audit({actorUserId:auth.userId,action:"drive.vehicle.status.noop",resourceType:"DriveVehicle",resourceId:current.id,requestId:request.id,ipAddress:request.ip,metadata:{status:input.status,note:input.note,plateNumber:current.plateNumber,actionState:"ALREADY_DONE"}});return{vehicle:current,actionState:"ALREADY_DONE" as const}}const vehicle=await db.driveVehicle.update({where:{id},data:{status:input.status,active:input.status==="APPROVED"?true:input.status==="PENDING"?undefined:false}});await audit({actorUserId:auth.userId,action:"drive.vehicle.status.changed",resourceType:"DriveVehicle",resourceId:vehicle.id,requestId:request.id,ipAddress:request.ip,metadata:{status:input.status,note:input.note,plateNumber:vehicle.plateNumber,actionState:"COMPLETED"}});return{vehicle,actionState:"COMPLETED" as const}});
 app.get("/v1/admin/drive/finance",async request=>{await requirePermission(request,"payment.read");return{finance:await getDriveFinanceSnapshot()}});
 app.post("/v1/admin/drive/drivers/:userId/payout-to-wallet",async(request,reply)=>{const auth=await requirePermission(request,"payout.manage");const{userId}=z.object({userId:z.string().min(1)}).parse(request.params);const input=z.object({amountMinor:z.number().int().positive().max(100_000_000_000).optional()}).parse(request.body??{});const key=request.headers["idempotency-key"]?.toString().trim()||`ops-${request.id}`;const result=await moveDriverEarningsToWallet({driverUserId:userId,amountMinor:input.amountMinor,idempotencyKey:key,initiatedByUserId:auth.userId});await audit({actorUserId:auth.userId,action:"drive.driver.payout-to-wallet",resourceType:"DriveDriverProfile",resourceId:userId,requestId:request.id,ipAddress:request.ip,metadata:{payoutId:result.payout.id,amountMinor:result.payout.amountMinor,replayed:result.replayed,actionState:result.replayed?"ALREADY_DONE":"COMPLETED"}});return reply.code(result.replayed?200:201).send({...result,actionState:result.replayed?"ALREADY_DONE":"COMPLETED"})});
 app.post("/v1/admin/drive/drivers/:userId/reconcile-wallet", async request => {
  const auth = await requirePermission(request, "payout.manage");
  const { userId } = z.object({ userId: z.string().min(1) }).parse(request.params);
  const before = await getDriverWalletReconciliation(userId);
  if (before.reconciled) return {
    wallet: {
      currency: before.currency,
      profileBalanceMinor: safeMinor(before.profileBalanceMinor),
      ledgerBalanceMinor: safeMinor(before.driveLedgerBalanceMinor),
      payWalletBalanceMinor: safeMinor(before.payWalletBalanceMinor),
      platformDebtMinor: safeMinor(before.platformDebtMinor),
      payoutAvailableMinor: safeMinor(before.payoutAvailableMinor),
      reconciled: true,
    },
    actionState: "ALREADY_DONE" as const,
  };
  const ledgerBalance = before.driveLedgerBalanceMinor;
  const profile = await db.$transaction(async (tx) => {
    const current = await tx.driveDriverProfile.findUnique({ where: { userId } });
    if (!current) throw new AppError("NOT_FOUND", "Driver profile not found", 404);
    const delta = ledgerBalance - current.walletBalanceMinor;
    const updated = await tx.driveDriverProfile.update({
      where: { userId },
      data: { walletBalanceMinor: ledgerBalance, platformDebtMinor: ledgerBalance < 0n ? -ledgerBalance : 0n },
    });
    await tx.driveDriverLedgerEntry.create({
      data: {
        driverUserId: userId,
        type: "RECONCILIATION_MIRROR",
        amountMinor: delta,
        balanceAfterMinor: ledgerBalance,
        metadata: { actorUserId: auth.userId, source: "LEDGER_SOURCE_OF_TRUTH" },
      },
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await audit({
    actorUserId: auth.userId,
    action: "drive.driver-wallet.reconciled",
    resourceType: "DriveDriverProfile",
    resourceId: profile.id,
    requestId: request.id,
    ipAddress: request.ip,
    metadata: {
      beforeProfileMinor: safeMinor(before.profileBalanceMinor),
      ledgerMinor: safeMinor(before.driveLedgerBalanceMinor),
      actionState: "COMPLETED",
    },
  });
  const after = await getDriverWalletReconciliation(userId);
  return {
    wallet: {
      currency: after.currency,
      profileBalanceMinor: safeMinor(after.profileBalanceMinor),
      ledgerBalanceMinor: safeMinor(after.driveLedgerBalanceMinor),
      payWalletBalanceMinor: safeMinor(after.payWalletBalanceMinor),
      platformDebtMinor: safeMinor(after.platformDebtMinor),
      payoutAvailableMinor: safeMinor(after.payoutAvailableMinor),
      reconciled: after.reconciled,
    },
    actionState: "COMPLETED" as const,
  };
 });
 app.get("/v1/admin/drive/fuel-prices",async request=>{await requirePermission(request,"operations.mobility.manage");const prices=await db.driveFuelPrice.findMany({where:{region:env.REGION,fuelType:"PMS"},orderBy:[{effectiveFrom:"desc"},{createdAt:"desc"}],take:100});return{prices:prices.map(p=>({...p,priceMinorPerLitre:safeMinor(p.priceMinorPerLitre),referencePriceMinorPerLitre:safeMinor(p.referencePriceMinorPerLitre)}))}});
 app.post("/v1/admin/drive/fuel-prices",async(request,reply)=>{
  const auth=await requirePermission(request,"operations.mobility.manage");
  const input=fuelPriceSchema.parse(request.body);
  const latest=await db.driveFuelPrice.findFirst({where:{region:env.REGION,fuelType:"PMS",status:"ACTIVE"},orderBy:[{effectiveFrom:"desc"},{createdAt:"desc"}]});
  const reference=BigInt(input.referencePriceMinorPerLitre??(latest?safeMinor(latest.referencePriceMinorPerLitre):input.priceMinorPerLitre));
  const price=BigInt(input.priceMinorPerLitre);
  const indexBps=Math.max(5000,Math.min(30000,Number((price*10000n+reference/2n)/reference)));
  const row=await db.driveFuelPrice.create({data:{region:env.REGION,fuelType:"PMS",priceMinorPerLitre:price,referencePriceMinorPerLitre:reference,indexBps,source:input.source,status:"PENDING",effectiveFrom:input.effectiveFrom?new Date(input.effectiveFrom):new Date(),metadata:{...(input.metadata??{}),evidenceUrl:input.evidenceUrl??null,submittedByUserId:auth.userId,submittedAt:new Date().toISOString()}}});
  await audit({actorUserId:auth.userId,action:"drive.fuel-price.submitted",resourceType:"DriveFuelPrice",resourceId:row.id,requestId:request.id,ipAddress:request.ip,metadata:{priceMinorPerLitre:input.priceMinorPerLitre,referencePriceMinorPerLitre:safeMinor(reference),indexBps,source:input.source,evidenceUrl:input.evidenceUrl??null}});
  return reply.code(201).send({price:{...row,priceMinorPerLitre:safeMinor(row.priceMinorPerLitre),referencePriceMinorPerLitre:safeMinor(row.referencePriceMinorPerLitre)},newQuoteFuelIndexBps:null,reviewRequired:true});
 });
 app.post("/v1/admin/drive/fuel-prices/:id/approve",async(request,reply)=>{
  const auth=await requirePermission(request,"operations.mobility.manage");
  const {id}=z.object({id:z.string().min(1)}).parse(request.params);
  const row=await db.$transaction(async tx=>{
    const candidate=await tx.driveFuelPrice.findUnique({where:{id}});
    if(!candidate||candidate.region!==env.REGION||candidate.fuelType!=="PMS")throw new AppError("NOT_FOUND","Fuel publication not found",404);
    if(candidate.status!=="PENDING")throw new AppError("CONFLICT","Only pending publications may be approved",409);
    const metadata=candidate.metadata&&typeof candidate.metadata==="object"?candidate.metadata as Record<string,unknown>:{};
    if(metadata.submittedByUserId===auth.userId)throw new AppError("FORBIDDEN","A second Operations reviewer must approve the fuel publication",403);
    if(typeof metadata.evidenceUrl!=="string"||!metadata.evidenceUrl.startsWith("https://"))throw new AppError("BAD_REQUEST","An HTTPS publication or market-evidence URL is required before approval",400);
    return tx.driveFuelPrice.update({where:{id,status:"PENDING"},data:{status:"ACTIVE",metadata:{...metadata,approvedByUserId:auth.userId,approvedAt:new Date().toISOString()}}});
  });
  await audit({actorUserId:auth.userId,action:"drive.fuel-price.approved",resourceType:"DriveFuelPrice",resourceId:row.id,requestId:request.id,ipAddress:request.ip,metadata:{source:row.source,indexBps:row.indexBps,effectiveFrom:row.effectiveFrom.toISOString()}});
  return reply.send({approved:true,price:{...row,priceMinorPerLitre:safeMinor(row.priceMinorPerLitre),referencePriceMinorPerLitre:safeMinor(row.referencePriceMinorPerLitre)}});
 });
}
