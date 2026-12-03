import {readDriverDuty} from './duty-service.js';
import { driverCanGoOnline } from './driver-compliance.js';
import {driveAudioRoutes} from './audio-routes.js';
import {driveExperienceRoutes} from './experience-routes.js';
import {optionalChannels} from './experience-policy.js';
import {driverCommission} from "./program-service.js";
import {driveRiderPlusRoutes} from './rider-plus-routes.js';
import {driveProgramRoutes} from './program-routes.js';
import {drivePhotoRoutes} from './photo-routes.js';
import {driveSupportRoutes} from './support-routes.js';
import {driveSavedPlaceRoutes} from './saved-place-routes.js';
import {driveAccountRoutes} from './account-routes.js';
import {requireDriveDriverScope} from "./access.js";
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db,Prisma} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {AppError} from '../errors.js';
import {env} from '../config.js';
import {roleSchema,settingsSchema,settingsChangesSchema,categories,notificationCategory} from './settings.js';
import {jsonValue} from './policy.js';
import {roadRoute} from './road-routing.js';
import {driveReadiness,localAvailabilityEnabled} from './readiness.js';
import {nearbyDriverCars} from './nearby-cars.js';
import {rideView,pricingView,pricingForDriver} from './views.js';
import {minorNumber, TERMINAL} from './domain.js';
import {driveTransaction} from './transactions.js';
export async function driveUiRoutes(app:FastifyInstance){
 await driveAudioRoutes(app);
 await driveExperienceRoutes(app);
 await driveAccountRoutes(app);
 await driveProgramRoutes(app);
 await driveRiderPlusRoutes(app);
 await drivePhotoRoutes(app);
 await driveSupportRoutes(app);
 await driveSavedPlaceRoutes(app);
 app.addHook('onSend',async(req,reply,payload)=>{if(req.url.startsWith('/v1/drive/'))reply.header('cache-control','no-store');return payload;});
 app.get('/v1/drive/readiness', driveReadiness);
 app.get('/v1/drive/nearby-cars', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async request => {
   const auth = await requireAuth(request);
   if (auth.channel === 'NATIVE') requireNativeScope(auth, 'drive.rider');
   const point = z.object({
     latitude: z.coerce.number().min(-90).max(90),
     longitude: z.coerce.number().min(-180).max(180),
   }).strict().parse(request.query);
   if (localAvailabilityEnabled()) return { cars: await nearbyDriverCars(point, auth.userId, []) };
   const readiness = await driveReadiness();
   const cars = readiness.bookingAvailable ? await nearbyDriverCars(point, auth.userId, readiness.rideClasses) : [];
   return { cars };
 });
 app.get('/v1/drive/account',async req=>{const auth=await requireAuth(req);const user=await db.user.findUnique({where:{id:auth.userId},select:{id:true,displayName:true,verificationLevel:true}});if(!user)throw new AppError('NOT_FOUND','Account not found',404);return{user};});
 app.get('/v1/drive/settings/:role',async req=>{const auth=await requireAuth(req);const{role}=z.object({role:roleSchema}).parse(req.params);if(role==='DRIVER')requireDriveDriverScope(auth);const row=await db.driveUserPreference.findUnique({where:{userId_role:{userId:auth.userId,role}}});const settings=settingsSchema.parse(row?.settings??{});const preferences=await db.notificationPreference.findMany({where:{userId:auth.userId,category:{in:Object.values(optionalChannels).map(base=>base+'_'+role)},channel:{in:['EMAIL','PUSH','SMS']}}});for(const [group,base]of Object.entries(optionalChannels))for(const name of ['email','push','sms'] as const){const preference=preferences.find(p=>p.category===base+'_'+role&&p.channel===name.toUpperCase());if(preference)settings.communication[group as keyof typeof optionalChannels]![name]=preference.enabled;}return{settings,version:row?.version??0};});
 app.patch('/v1/drive/settings/:role',async req=>{const auth=await requireAuth(req);const{role}=z.object({role:roleSchema}).parse(req.params);if(role==='DRIVER')requireDriveDriverScope(auth);const{version,changes}=z.object({version:z.number().int().nonnegative(),changes:settingsChangesSchema}).strict().parse(req.body);return driveTransaction(async tx=>{const row=await tx.driveUserPreference.upsert({where:{userId_role:{userId:auth.userId,role}},create:{userId:auth.userId,role,settings:jsonValue(settingsSchema.parse({}))},update:{}});const previous=settingsSchema.parse(row.settings);const settings=settingsSchema.parse({...previous,...changes,...(changes.communication?{communication:{...previous.communication,...changes.communication},promotions:changes.communication.tips?.push??previous.promotions,productNews:changes.communication.products?.push??previous.productNews}:{})});const saved=await tx.driveUserPreference.updateMany({where:{userId:auth.userId,role,version},data:{settings:jsonValue(settings),version:{increment:1}}});if(saved.count!==1)throw new AppError('CONFLICT','Settings changed on another device. Reload and try again.',409);for(const[field,baseCategory]of Object.entries(categories))if(field in changes){const category=notificationCategory(role,baseCategory);const enabled=settings[field as keyof typeof categories];await tx.notificationPreference.upsert({where:{userId_category_channel:{userId:auth.userId,category,channel:'PUSH'}},create:{userId:auth.userId,category,channel:'PUSH',enabled},update:{enabled}});if(!enabled)await tx.notificationDelivery.updateMany({where:{channel:'PUSH',status:{in:['PENDING','FAILED']},notification:{userId:auth.userId,category}},data:{status:'SUPPRESSED'}});}if(changes.communication){for(const [group,base] of Object.entries(optionalChannels)){const prefs=changes.communication[group as keyof typeof optionalChannels];if(!prefs)continue;for(const [name,enabled] of Object.entries(prefs)){const channel=name.toUpperCase() as 'EMAIL'|'PUSH'|'SMS',category=base+'_'+role;await tx.notificationPreference.upsert({where:{userId_category_channel:{userId:auth.userId,category,channel}},create:{userId:auth.userId,category,channel,enabled},update:{enabled}});if(!enabled)await tx.notificationDelivery.updateMany({where:{channel,status:{in:['PENDING','FAILED']},notification:{userId:auth.userId,category}},data:{status:'SUPPRESSED'}});}}}return{settings,version:version+1};});});
 app.get('/v1/drive/trusted-contacts',async req=>{const auth=await requireAuth(req);return{contacts:await db.driveTrustedContact.findMany({where:{userId:auth.userId},orderBy:{createdAt:'asc'}})};});
 app.post('/v1/drive/trusted-contacts',async(req,reply)=>{const auth=await requireAuth(req);const input=z.object({name:z.string().trim().min(1).max(160),relationship:z.enum(['SPOUSE','PARENT','FAMILY','FRIEND','OTHER']).default('OTHER'),language:z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/).max(24).default('en-NG'),phone:z.string().regex(/^\+[1-9]\d{7,14}$/,'Use an international phone number.')}).strict().parse(req.body);const contact=await driveTransaction(async tx=>{const existing=await tx.driveTrustedContact.findUnique({where:{userId_phone:{userId:auth.userId,phone:input.phone}}});if(!existing&&await tx.driveTrustedContact.count({where:{userId:auth.userId}})>=5)throw new AppError('CONFLICT','You can add up to five trusted contacts.',409);return tx.driveTrustedContact.upsert({where:{userId_phone:{userId:auth.userId,phone:input.phone}},create:{userId:auth.userId,...input},update:input});});return reply.code(201).send({contact});});
 app.delete('/v1/drive/trusted-contacts/:id',async req=>{const auth=await requireAuth(req);const{id}=z.object({id:z.string()}).parse(req.params);if(!(await db.driveTrustedContact.deleteMany({where:{id,userId:auth.userId}})).count)throw new AppError('NOT_FOUND','Trusted contact not found',404);return{deleted:true};});
 app.get('/v1/drive/driver/dashboard',async req=>{const auth=await requireAuth(req);requireDriveDriverScope(auth);const profile=await db.driveDriverProfile.findUnique({where:{userId:auth.userId}});if(!profile)throw new AppError('NOT_FOUND','Complete driver registration first.',404);const now=new Date();const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);const duty=await readDriverDuty(auth.userId,db,now);const canReceiveOffers=profile.availability==='ONLINE'&&await driverCanGoOnline(db,profile.id,now)&&duty.newOffersAllowed;const[today,latest,offer]=await Promise.all([db.driveRide.aggregate({where:{driverUserId:auth.userId,status:'COMPLETED',settledAt:{gte:new Date(date+'T00:00:00+01:00')}},_count:{_all:true},_sum:{driverEarningsMinor:true}}),db.driveRide.findFirst({where:{driverUserId:auth.userId,status:'COMPLETED'},include:{quote:true},orderBy:{completedAt:'desc'}}),canReceiveOffers?db.driveDispatchOffer.findFirst({where:{driverUserId:auth.userId,status:'OFFERED',expiresAt:{gt:now}},include:{ride:{include:{quote:true}}},orderBy:{createdAt:'desc'}}):null]);const active=await db.driveRide.findFirst({where:{driverUserId:auth.userId,status:{notIn:TERMINAL}},orderBy:{acceptedAt:'desc'}});const riderId=active?.riderUserId??offer?.ride.riderUserId;const rider=riderId?await db.user.findUnique({where:{id:riderId},select:{displayName:true}}):null;return{duty,today:{earningsMinor:minorNumber(today._sum.driverEarningsMinor??0n),trips:today._count._all},rating:profile.ratingAverage===null?null:Number(profile.ratingAverage),rider,latest:latest?{ride:rideView(latest),pricing:pricingForDriver(latest.quote,latest.platformFeeBps),pickup:latest.quote.pickup,dropoff:latest.quote.dropoff}:null,offer:offer?{id:offer.id,rideId:offer.rideId,expiresAt:offer.expiresAt.toISOString(),pickupDistanceMeters:offer.pickupDistanceMeters,pickupEtaSeconds:offer.pickupEtaSeconds,pricing:pricingForDriver(offer.ride.quote,await driverCommission(db as unknown as Prisma.TransactionClient,auth.userId)),pickup:offer.ride.quote.pickup,dropoff:offer.ride.quote.dropoff}:null};});
 app.post('/v1/drive/driver/navigation',async req=>{const auth=await requireAuth(req);requireDriveDriverScope(auth);const point=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict().parse(req.body);const ride=await db.driveRide.findFirst({where:{driverUserId:auth.userId,status:{notIn:TERMINAL}},include:{quote:true}});if(!ride)throw new AppError('CONFLICT','An assigned trip is required.',409);const target=z.object({latitude:z.number(),longitude:z.number()}).parse(ride.status==='IN_PROGRESS'?ride.quote.dropoff:ride.quote.pickup);return roadRoute(point,target);});
 app.get('/v1/drive/rides/:id/location-exceptions',async req=>{const auth=await requireAuth(req);const{id}=z.object({id:z.string()}).parse(req.params);const ride=await db.driveRide.findFirst({where:{id,OR:[{riderUserId:auth.userId},{driverUserId:auth.userId}]}});if(!ride)throw new AppError('NOT_FOUND','Trip not found',404);return{exceptions:await db.driveLocationException.findMany({where:{rideId:id,expiresAt:{gt:new Date()},usedAt:null},select:{id:true,status:true,actualLocation:true,decisionReason:true,expiresAt:true},orderBy:{createdAt:'desc'},take:10})};});
}
