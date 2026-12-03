import {db,type Prisma} from '@bazaara/db';import {env} from '../config.js';import {AppError} from '../errors.js';import {activeDutyPolicy} from './duty-policy.js';import {dutyStatus} from './duty-status.js';
type Store=Pick<Prisma.TransactionClient,'driveDriverDuty'|'driveDriverDutyEvent'|'regionalConfig'|'$queryRaw'>;
export async function dutyStorageReady(store:Store){
 if(typeof store.driveDriverDuty?.findUnique!=='function'||typeof store.driveDriverDutyEvent?.create!=='function')return false;
 const [row]=await store.$queryRaw<{ready:boolean}[]>`SELECT to_regclass('"DriveDriverDuty"') IS NOT NULL AND to_regclass('"DriveDriverDutyEvent"') IS NOT NULL AND (SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='DriveDriverDuty' AND column_name=ANY(ARRAY['id','userId','market','workedMs','onlineSince','offlineSince','observedAt','pauseRequested','policyId','version']))=10 AND (SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='DriveDriverDutyEvent' AND column_name=ANY(ARRAY['id','userId','market','type','policyId','workedMs','createdAt']))=7 AS ready`;
 return row?.ready===true;
}
async function requireDutyStorage(store:Store){if(!await dutyStorageReady(store))throw new AppError('CONFIGURATION_REQUIRED','Your duty status could not be confirmed. New offers are paused. Finish any active trip safely and contact Drive Operations before resuming.',503);}
export async function readDriverDuty(userId:string,store:Store=db,now=new Date()){
 await requireDutyStorage(store);
 const [state,policy]=await Promise.all([store.driveDriverDuty.findUnique({where:{userId_market:{userId,market:env.REGION}}}),activeDutyPolicy(store,now)]);return dutyStatus(state,policy,now);
}
export async function dutyEligible(store:Store,userId:string,now:Date){try{return(await readDriverDuty(userId,store,now)).newOffersAllowed;}catch(error){if(error instanceof AppError&&error.statusCode===503)return false;throw error;}}
export async function dutyEligibleUsers(store:Store,userIds:string[],now:Date){
 if(!await dutyStorageReady(store))return new Set<string>();
 let policy;try{policy=await activeDutyPolicy(store,now);}catch(error){if(error instanceof AppError&&error.statusCode===503)return new Set<string>();throw error;}const states=await store.driveDriverDuty.findMany({where:{market:env.REGION,userId:{in:userIds}}});const byUser=new Map(states.map(row=>[row.userId,row]));return new Set(userIds.filter(id=>dutyStatus(byUser.get(id)??null,policy,now).newOffersAllowed));
}
async function writeEvent(tx:Store,userId:string,type:string,policyId:string|null,workedMs:bigint,now:Date){await tx.driveDriverDutyEvent.create({data:{userId,market:env.REGION,type,policyId,workedMs,createdAt:now}});}
export async function beginDriverDuty(tx:Store,userId:string,now=new Date()){
 await requireDutyStorage(tx);
 const where={userId_market:{userId,market:env.REGION}},row=await tx.driveDriverDuty.findUnique({where}),policy=await activeDutyPolicy(tx,now),status=dutyStatus(row,policy,now);
 // An explicit resume may clear a voluntary pause; it never waives an approved
 // limit, unknown history or a required rest interval.
 if(status.limitReached||status.needsReconciliation||!status.clockValid)throw new AppError('CONFLICT',status.message,409);
 const data={policyId:policy?.id??null,workedMs:status.breakReady?0n:row?.workedMs??0n,onlineSince:row?.onlineSince??now,offlineSince:null,pauseRequested:false,observedAt:now};
 const updated=await tx.driveDriverDuty.upsert({where,create:{userId,market:env.REGION,...data},update:{...data,version:{increment:1}}});
 if(!row?.onlineSince||row.pauseRequested)await writeEvent(tx,userId,'ON_DUTY',data.policyId,data.workedMs,now);return updated;
}
export async function stopDriverDuty(tx:Store,userId:string,now=new Date()){
 const where={userId_market:{userId,market:env.REGION}},row=await tx.driveDriverDuty.findUnique({where});
 const invalidClock=Boolean(row&&(+row.observedAt>+now||row.onlineSince&&+row.onlineSince>+now||row.offlineSince&&+row.offlineSince>+now));
 const elapsed=row?.onlineSince?BigInt(Math.max(0,+now-+row.onlineSince)):0n,workedMs=(row?.workedMs??0n)+elapsed;
 const updated=await tx.driveDriverDuty.upsert({where,create:{userId,market:env.REGION,workedMs,offlineSince:now,observedAt:now},update:{workedMs,...(invalidClock?{policyId:null}:{}),onlineSince:null,offlineSince:invalidClock?now:row?.offlineSince??now,observedAt:now,version:{increment:1}}});
 if(!row||row.onlineSince)await writeEvent(tx,userId,'OFF_DUTY',row?.policyId??null,workedMs,now);return updated;
}
export async function requestDriverBreak(tx:Prisma.TransactionClient,userId:string,hasActiveRide:boolean,now=new Date()){
 await requireDutyStorage(tx);
 const where={userId_market:{userId,market:env.REGION}};
 if(!hasActiveRide){await stopDriverDuty(tx,userId,now);await tx.driveDriverProfile.update({where:{userId},data:{availability:'OFFLINE'}});}
 const existing=await tx.driveDriverDuty.findUnique({where});
 const row=await tx.driveDriverDuty.upsert({where,create:{userId,market:env.REGION,onlineSince:hasActiveRide?now:null,offlineSince:hasActiveRide?null:now,pauseRequested:true,observedAt:now},update:{pauseRequested:true,observedAt:now,version:{increment:1}}});
 if(!existing?.pauseRequested)await writeEvent(tx,userId,hasActiveRide?'BREAK_AFTER_TRIP_REQUESTED':'BREAK_STARTED',row.policyId,row.workedMs,now);
 await tx.driveDispatchOffer.updateMany({where:{driverUserId:userId,status:'OFFERED'},data:{status:'WITHDRAWN',respondedAt:now}});
 return readDriverDuty(userId,tx,now);
}
export async function stopDriverDutyIfReady(tx:Prisma.TransactionClient,userId:string,now=new Date()){
 if(await dutyStorageReady(tx))await stopDriverDuty(tx,userId,now);
}
export async function pauseAfterDutyTrip(tx:Prisma.TransactionClient,userId:string,now=new Date(),forceOffline=false){
 // Optional duty storage/configuration must never abort a valid trip payment.
 // Missing storage safely pauses new availability; it does not fake a break.
 if(!await dutyStorageReady(tx))return true;
 if(!forceOffline){try{if(await dutyEligible(tx,userId,now))return false;}catch(error){if(!(error instanceof AppError&&error.statusCode===503))throw error;}}
 await stopDriverDuty(tx,userId,now);return true;
}

export async function observeDriverDuty(tx:Store,userId:string,now=new Date()){
 if(!await dutyStorageReady(tx))return;
 const where={userId_market:{userId,market:env.REGION}},row=await tx.driveDriverDuty.findUnique({where});
 const inconsistent=Boolean(row&&(!row.onlineSince||+row.observedAt>+now));
 return tx.driveDriverDuty.upsert({where,create:{userId,market:env.REGION,onlineSince:now,observedAt:now},update:{...(inconsistent?{policyId:null,onlineSince:row?.onlineSince??now,offlineSince:null}:{}),observedAt:now,version:{increment:1}}});
}
