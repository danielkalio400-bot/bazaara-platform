import {resolveDriveSeason} from './seasonal-engine.js';
import {createHash} from 'node:crypto';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {DRIVE_CELEBRATIONS,DRIVE_SEASONAL_ZONES,activeDriveSeasonalRelease,driveSeasonalLocalDate,type DriveSeasonalRelease} from '@bazaara/contracts';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {AppError} from '../errors.js';
import {driveCommand} from './finance.js';
import {TERMINAL} from './domain.js';
import {seasonalWavDuration,validateAudioPlaybackPolicy,withinAudioWindow,type SeasonalPlaybackPolicy} from './seasonal-audio-policy.js';
const base='/v1/admin/drive/seasonal-audio',market=z.enum(['NG','GH']),role=z.enum(['RIDER','DRIVER']);
const metadata={id:true,market:true,event:true,audience:true,kind:true,language:true,text:true,voiceName:true,playbackPolicy:true,sha256:true,durationMs:true,state:true,version:true,authoredBy:true,approvedBy:true,createdAt:true} as const;
const playbackPolicy=z.object({usage:z.enum(['GREETING','NOTIFICATION','PREVIEW','OPENING','GAME']),scary:z.boolean(),nightOnly:z.boolean(),startHour:z.number().int().min(0).max(23).optional(),endHour:z.number().int().min(0).max(23).optional()}).strict();
const draft=z.object({market,event:z.enum(DRIVE_CELEBRATIONS),audience:z.enum(['RIDER','DRIVER','BOTH']),kind:z.enum(['GREETING','EFFECT']),language:z.enum(['en-NG','en-GH']),text:z.string().trim().max(400),voiceName:z.enum(['Lilly','Original effect']),playbackPolicy:playbackPolicy.optional(),data:z.string().min(60).max(2800000),rightsConfirmed:z.literal(true),reason:z.string().trim().min(10).max(500)}).strict();
const decision=z.object({version:z.number().int().positive(),decision:z.enum(['APPROVED','WITHDRAWN']),listened:z.boolean(),reason:z.string().trim().min(10).max(500)}).strict();
const idSchema=z.object({id:z.string().min(1).max(120)});
export async function driveSeasonalAudioRoutes(app:FastifyInstance){
 app.get(base,async req=>{await requirePermission(req,'operations.mobility.manage');const scope=z.object({market,event:z.enum(DRIVE_CELEBRATIONS).optional()}).parse(req.query);return {recordings:await db.driveSeasonalAudio.findMany({where:scope,select:metadata,orderBy:{createdAt:'desc'},take:100})};});
 app.post(base,{bodyLimit:3*1024*1024,config:{rateLimit:{max:12,timeWindow:'1 hour'}}},async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage'),input=draft.parse(req.body);
  if(input.kind==='GREETING'?(!input.text||input.voiceName!=='Lilly'):(!!input.text||input.voiceName!=='Original effect'))throw new AppError('BAD_REQUEST','Lilly greetings require an exact transcript. Effects must have no transcript.',400);
  const policy=input.playbackPolicy??{usage:input.kind==='GREETING'?'GREETING' as const:'NOTIFICATION' as const,scary:false,nightOnly:false};
  try{validateAudioPlaybackPolicy(policy,input.event,input.kind);if(input.event==='halloween'&&input.kind==='EFFECT'&&!input.playbackPolicy)throw Error('Classify the Halloween effect and explicitly approve its context.');}catch(error){throw new AppError('BAD_REQUEST',(error as Error).message,400);}
  if(input.language!==(input.market==='NG'?'en-NG':'en-GH'))throw new AppError('BAD_REQUEST','Choose the market language.',400);
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(input.data)||input.data.length%4)throw new AppError('BAD_REQUEST','Invalid recording encoding.',400);
  const bytes=Buffer.from(input.data,'base64');let duration:number;
  try{duration=seasonalWavDuration(bytes);}catch(error){throw new AppError('BAD_REQUEST',(error as Error).message,400);}
  const sha256=createHash('sha256').update(bytes).digest('hex');
  return driveCommand({actorId:actor.userId,scope:'drive.seasonal.audio.draft',key:z.string().uuid().parse(req.headers['idempotency-key']),payload:{...input,data:sha256},execute:async tx=>{
   const row=await tx.driveSeasonalAudio.create({data:{market:input.market,event:input.event,audience:input.audience,kind:input.kind,language:input.language,text:input.text,voiceName:input.voiceName,playbackPolicy:policy,bytes:new Uint8Array(bytes),sha256,durationMs:Math.round(duration*1000),authoredBy:actor.userId},select:metadata});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.seasonal.audio.draft',resourceType:'DriveSeasonalAudio',resourceId:row.id,requestId:req.id,metadata:{reason:input.reason,sha256,rightsConfirmed:true}}});return row;
  }});
 });
 app.get(base+'/:id/preview',async(req,reply)=>{await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');const {id}=idSchema.parse(req.params),row=await db.driveSeasonalAudio.findUnique({where:{id}});if(!row)throw new AppError('NOT_FOUND','Recording not found.',404);return {data:Buffer.from(row.bytes).toString('base64'),sha256:row.sha256};});
 app.post(base+'/:id/decision',async req=>{
  const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'admin.feature_flags');
  const {id}=idSchema.parse(req.params),input=decision.parse(req.body);
  return driveCommand({actorId:actor.userId,scope:'drive.seasonal.audio.decision:'+id,key:z.string().uuid().parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
   const row=await tx.driveSeasonalAudio.findUnique({where:{id}});
   if(!row)throw new AppError('NOT_FOUND','Recording not found.',404);
   if(row.version!==input.version)throw new AppError('CONFLICT','Refresh this recording before deciding.',409);
   if(input.decision==='APPROVED'&&(!input.listened||row.authoredBy===actor.userId||row.state!=='DRAFT'))throw new AppError('CONFLICT','A different authorized reviewer must approve a draft after listening.',409);
   if(input.decision==='WITHDRAWN'&&row.state==='WITHDRAWN')throw new AppError('CONFLICT','Recording already withdrawn.',409);
   const replaced=input.decision==='APPROVED'?await tx.driveSeasonalAudio.findMany({where:{market:row.market,event:row.event,audience:row.audience,kind:row.kind,state:'APPROVED'},select:{id:true,version:true,playbackPolicy:true,kind:true,event:true}}):[];
   const context=(value:{playbackPolicy:unknown;kind:string;event:string})=>(value.playbackPolicy as SeasonalPlaybackPolicy|null)?.usage??(value.kind==='GREETING'?'GREETING':value.event==='halloween'?'PREVIEW':'NOTIFICATION');
   for(const old of replaced.filter(old=>context(old)===context(row))){
    await tx.driveSeasonalAudio.update({where:{id:old.id},data:{state:'WITHDRAWN',version:{increment:1}}});
    await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.seasonal.audio.replaced',resourceType:'DriveSeasonalAudio',resourceId:old.id,requestId:req.id,metadata:{replacementId:id,reason:input.reason,before:old.version,after:old.version+1}}});
   }
   const saved=await tx.driveSeasonalAudio.update({where:{id},data:{state:input.decision,version:{increment:1},...(input.decision==='APPROVED'?{approvedBy:actor.userId}:{})},select:metadata});
   await tx.auditLog.create({data:{actorUserId:actor.userId,action:'drive.seasonal.audio.'+input.decision.toLowerCase(),resourceType:'DriveSeasonalAudio',resourceId:id,requestId:req.id,metadata:{reason:input.reason,before:row.version,after:saved.version,listened:true,sha256:row.sha256}}});return saved;
  }});
 });
 app.get('/v1/drive/seasonal-audio',async(req,reply)=>{
  const actor=await requireAuth(req),input=z.object({role,recordingId:z.string().max(120).optional()}).strict().parse(req.query);
  if(actor.channel==='NATIVE')requireNativeScope(actor,input.role==='DRIVER'?'drive.driver':'drive.rider');
  reply.header('Cache-Control','private, no-store');const area=market.safeParse(env.REGION),now=new Date();
  if(!area.success||process.env.DRIVE_SEASONAL_SUSPENDED==='true'||process.env.DRIVE_SEASONAL_AUDIO_SUSPENDED==='true')return {release:null,recordings:[]};
  try{
   if((await db.driveSeasonalControl.findUnique({where:{market:area.data}}))?.suspended)return {release:null,recordings:[]};
   const account=await db.user.findUnique({where:{id:actor.userId},select:{region:true}});
   if(account?.region!==area.data)return {release:null,recordings:[]};
   if(await db.driveRide.count({where:{OR:[{driverUserId:actor.userId},{riderUserId:actor.userId}],status:{notIn:TERMINAL}}}))return {release:null,recordings:[]};
   if(input.role==='DRIVER'){
    const profile=await db.driveDriverProfile.findUnique({where:{userId:actor.userId},select:{availability:true}});
    if(profile?.availability!=='OFFLINE')return {release:null,recordings:[]};
   }
   const release=await resolveDriveSeason(area.data,now);if(!release)return {release:null,recordings:[]};
   const localHour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:DRIVE_SEASONAL_ZONES[area.data],hour:'2-digit',hourCycle:'h23'}).format(now));
   const rows=await db.driveSeasonalAudio.findMany({where:{market:area.data,event:release.event,state:'APPROVED',audience:{in:[input.role,'BOTH']}},select:{...metadata,bytes:Boolean(input.recordingId)},orderBy:[{createdAt:'desc'},{id:'asc'}],take:10});
   const kinds=new Set<string>();
   const selected=rows.filter(row=>{const policy=row.playbackPolicy as SeasonalPlaybackPolicy|null;if(policy&&(!['GREETING','NOTIFICATION'].includes(policy.usage)||policy.scary)||row.event==='halloween'&&row.kind==='EFFECT'&&!policy||!withinAudioWindow(policy,localHour)||kinds.has(row.kind))return false;kinds.add(row.kind);return true;});
   return {release,localHour,checkedAt:now.toISOString(),recordings:selected.filter(row=>!input.recordingId||row.id===input.recordingId).map(row=>({id:row.id,version:row.version,kind:row.kind,text:row.text,voiceName:row.voiceName,playbackPolicy:row.playbackPolicy,sha256:row.sha256,durationMs:row.durationMs,...(input.recordingId?{data:Buffer.from(row.bytes).toString('base64')}:{})}))};
  }catch(error){app.log.warn({err:error},'Seasonal audio unavailable; core Drive remains available.');return {release:null,recordings:[]};}
 });
}
