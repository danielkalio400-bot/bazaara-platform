import {db,type Prisma} from '@bazaara/db';
import {z} from 'zod';
import {DRIVE_CELEBRATIONS,DRIVE_SEASONAL_ART_VERSION,DRIVE_SEASONAL_RULES_VERSION,programmeRelease,driveSeasonalLocalDate,type DriveSeasonalMarket,type DriveSeasonalRelease,type SeasonalProgramme} from '@bazaara/contracts';
import {driveTransaction} from './transactions.js';
export const programmeConfig=z.object({startsYear:z.number().int().min(2000).max(9998),priorities:z.record(z.string(),z.number().int().min(0).max(100)).default({}).refine(v=>Object.keys(v).every(k=>DRIVE_CELEBRATIONS.includes(k as typeof DRIVE_CELEBRATIONS[number])),'Unknown priority event'),events:z.array(z.enum(DRIVE_CELEBRATIONS)).min(1).max(24).refine(v=>new Set(v).size===v.length,'Duplicate event'),mothersDayRule:z.enum(['MOTHERING_SUNDAY','SECOND_SUNDAY_MAY']),artVersion:z.literal(DRIVE_SEASONAL_ART_VERSION),rulesVersion:z.literal(DRIVE_SEASONAL_RULES_VERSION)}).strict();
type Store=Pick<Prisma.TransactionClient,'driveSeasonalControl'|'driveSeasonalSchedule'|'driveSeasonalProgramme'>;
export async function resolveDriveSeason(market:DriveSeasonalMarket,now=new Date(),store:Store=db){
 if(process.env.DRIVE_SEASONAL_SUSPENDED==='true')return null;
 const [control,overrides,latest]=await Promise.all([store.driveSeasonalControl.findUnique({where:{market}}),store.driveSeasonalSchedule.findMany({where:{market,localDate:driveSeasonalLocalDate(now,market)}}),store.driveSeasonalProgramme.findFirst({where:{market,state:{in:['APPROVED','WITHDRAWN']}},orderBy:{version:'desc'}})]);
 // Existing dated schedules continue if an annual programme has not been approved.
 let programme:SeasonalProgramme|null=null;
 if(latest){const parsed=programmeConfig.safeParse({startsYear:latest.startsYear,priorities:latest.priorities,events:latest.events,mothersDayRule:latest.mothersDayRule,artVersion:latest.artVersion,rulesVersion:latest.rulesVersion});if(parsed.success)programme={...parsed.data,market,version:latest.version,state:latest.state};}
 return programmeRelease(programme,overrides as DriveSeasonalRelease[],market,now,Boolean(control?.suspended));
}
export async function runSeasonalAutomationPass(now=new Date()){
 for(const market of ['NG','GH'] as const)await driveTransaction(async tx=>{
  const release=await resolveDriveSeason(market,now,tx),activeKey=release?`${release.id}@${release.version}`:null,previous=await tx.driveSeasonalRuntime.findUnique({where:{market}});
  await tx.driveSeasonalRuntime.upsert({where:{market},create:{market,activeKey,checkedAt:now},update:{activeKey,checkedAt:now}});
  if((previous?.activeKey??null)!==activeKey)await tx.auditLog.create({data:{action:activeKey?'drive.seasonal.activated':'drive.seasonal.default_restored',resourceType:'DriveSeasonalRuntime',resourceId:market,metadata:{before:previous?.activeKey??null,after:activeKey,evaluatedAt:now.toISOString()}}});
 });
}
export function startSeasonalAutomationWorker(log:{warn:(...args:any[])=>void}){
 let stopped=false,running=false;const tick=async()=>{if(stopped||running)return;running=true;try{await runSeasonalAutomationPass();}catch{log.warn('Seasonal automation monitoring will retry; core Drive remains independent.');}finally{running=false;}};
 const timer=setInterval(()=>void tick(),30000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};
}
