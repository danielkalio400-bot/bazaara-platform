import {createHash,randomInt,randomUUID} from 'node:crypto';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {db,Prisma} from '@bazaara/db';
import {evidenceIssues,EXPIRING_DOCUMENTS,VEHICLE_PHOTO_KINDS,requiredEvidence,selectionIssue,type VehicleSelection} from '@bazaara/contracts';
import {requireAuth} from '../auth.js';import {requirePermission} from '../authorization.js';import {requireDriveDriverScope} from './access.js';import {AppError} from '../errors.js';import {audit} from '../audit.js';import {driveCommand} from './finance.js';import {driveTransaction} from './transactions.js';import {privateBucket,writePrivate,readPrivate} from './private-media.js';
import {factoryCatalog,factoryEntrySchema,resolveSelection,vehicleMakes,vehicleModels} from './vehicle-catalog.js';
import {draftSchema,evidenceReviewSchema,evidenceSchema,editable,isPose,poseIssue,profileDraftSchema,revision,reviewSchema,validEvidenceBytes,vehicleSelectionSchema} from './verification-policy.js';
import {notifyDriverApplicationSubmitted,notifyDriverApplicationDecision} from './verification-notifications.js';
import {checkVerification,createVerification,parseVerificationDecision,reviewerPortalURL,sessionSolution,signedBodyValid,verificationConfig} from './verification-provider.js';
import { registerDocumentVault, vaultDocumentKind } from './document-vault.js';
import { reverseOperatingArea } from './road-routing.js';
type CaseRow=Prisma.DriveVerificationCaseGetPayload<{include:{evidence:true}}>;
const include={evidence:true} as const;
const requiredVerificationSolution = () => 'DOCUMENT_SELFIE' as const;
const verificationAvailable = () => process.env.DRIVE_VERIFF_SOLUTION === 'DOCUMENT_SELFIE' && Boolean(verificationConfig('DOCUMENT_SELFIE'));
const providerReadiness = () => ({
  ninStatus: 'NOT_CONFIGURED' as const,
  faceStatus: verificationAvailable() ? 'CONFIGURED' as const : 'NOT_CONFIGURED' as const,
});
const guideChecksums = new Set(['d6d39d92f151ad11b74eb3de576a1a27aa00ee780636b05c644c19545c35b2b4', '1e3d19cf2d3688ec8e64408b9491b813550d72b215a712681d8e1add3926939c', '968c07cbee5096f6b100a4e6434cf3676efad39d03540e5bbc692a2be4810ce5', '7076024527798b8aadc61a616455963ea3bb9b33892f2596379405851a028ff3', 'd5a9284fc7970420fe402543fcf167f1caef7b33a1082c5b79e2485940f40a25']);
const verificationFileParams = z.object({ id: z.string().min(1).max(120), evidenceId: z.string().min(1).max(120) });
type EvidenceDecision = { version: number; evidenceId: string; decision: 'VERIFIED' | 'UPDATE_REQUIRED' | 'REJECTED'; expiresAt: string | null; note: string };
async function evidenceDecisions(tx: Prisma.TransactionClient | typeof db, caseId: string, version: number) {
  const rows = await tx.auditLog.findMany({
    where: { resourceType: 'DriveVerificationCase', resourceId: caseId, action: 'drive.verification.evidence.reviewed', metadata: { path: ['version'], equals: version } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1000, select: { metadata: true, createdAt: true },
  });
  const latest = new Map<string, EvidenceDecision & { reviewedAt: string }>();
  for (const row of rows) {
    const review = row.metadata as EvidenceDecision | null;
    if (review && !latest.has(review.evidenceId)) latest.set(review.evidenceId, { ...review, reviewedAt: row.createdAt.toISOString() });
  }
  return latest;
}
const key=(r:FastifyRequest)=>z.string().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/).parse(r.headers['idempotency-key']);
const params=z.object({id:z.string().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/)});
async function driver(req:FastifyRequest){const a=await requireAuth(req);requireDriveDriverScope(a);return a;}
const conflict=()=>new AppError('CONFLICT','This application changed. Reload its latest status before retrying.',409);
function editCase(r:CaseRow|null,version:number){if(!r||r.version!==version||!editable(r.status))throw conflict();return r;}
async function noTrip(tx:Prisma.TransactionClient,userId:string){if(await tx.driveRide.count({where:{driverUserId:userId,status:{notIn:['COMPLETED','CANCELLED','CUSTOMER_CANCELLED','DRIVER_CANCELLED','CUSTOMER_NO_SHOW','DRIVER_NO_SHOW']}}}))throw new AppError('CONFLICT','Finish your active trip before changing the application.',409);}
const resetPresence={providerSessionId:null,providerUrl:null,providerStatus:'NOT_STARTED',providerBinding:null,providerStartedAt:null,providerDecisionAt:null,providerPolledAt:null};
function view(r: CaseRow & { providerNotice?: string }, driverView = true) {
  const providerSolution = r.providerBinding ? sessionSolution(r.providerBinding) : null;
  return {
    id: r.id, version: r.version, status: r.status, vehicle: r.vehicle,
    ...(driverView ? { operatingArea: r.operatingArea } : {}),
    ninStatus: providerReadiness().ninStatus,
    identityType: r.identityType, identityCountry: r.identityCountry,
    providerStatus: r.providerStatus, providerConfigured: verificationAvailable(),
    providerName: r.providerSessionId ? providerSolution === 'DOCUMENT_SELFIE' ? 'Veriff Document + Selfie' : 'Veriff Presence' : null,
    providerSolution, requiredProviderSolution: requiredVerificationSolution(),
    providerNotice: r.providerNotice ?? null, providerDecisionAt: r.providerDecisionAt?.toISOString() ?? null,
    challengeId: r.challengeId, challengeOrder: r.challengeOrder, challengeExpiresAt: r.challengeExpiresAt?.toISOString() ?? null,
    consentedAt: r.consentedAt?.toISOString() ?? null, reviewNote: r.reviewNote,
    submittedAt: r.submittedAt?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString(),
    evidence: r.evidence.map(e => ({
      id: e.id, kind: e.kind, expiresAt: e.expiresAt?.toISOString() ?? null,
      capturedAt: e.capturedAt?.toISOString() ?? null, createdAt: e.createdAt.toISOString(),
    })),
  };
}
async function persistProviderDecision(row: CaseRow, result: { status: string; at: Date | null }, source: 'POLL' | 'WEBHOOK') {
  if (result.status === 'PENDING') return;
  await driveTransaction(async tx => {
    const updated = await tx.driveVerificationCase.updateMany({
      where: { id: row.id, version: row.version, providerSessionId: row.providerSessionId, providerBinding: row.providerBinding, providerStatus: 'PENDING' },
      data: {
        providerStatus: result.status, providerDecisionAt: result.at,
        ...(result.status === 'FAILED' && row.status === 'SUBMITTED' ? { status: 'NEEDS_CHANGES' } : {}),
        version: { increment: 1 },
      },
    });
    if (updated.count) await tx.auditLog.create({ data: {
      action: 'drive.verification.provider_decided', resourceType: 'DriveVerificationCase', resourceId: row.id,
      metadata: { status: result.status, solution: sessionSolution(row.providerBinding), source, decidedAt: result.at?.toISOString() ?? null },
    }});
  });
}
async function poll(r:CaseRow){if(r.providerStatus!=='PENDING'||!r.providerSessionId||!r.providerBinding||!r.providerStartedAt||r.providerPolledAt&&Date.now()-r.providerPolledAt.getTime()<30000)return r;
 const claimed=await db.driveVerificationCase.updateMany({where:{id:r.id,version:r.version,providerStatus:'PENDING',providerPolledAt:r.providerPolledAt},data:{providerPolledAt:new Date()}});if(!claimed.count)return db.driveVerificationCase.findUniqueOrThrow({where:{id:r.id},include});
 let result;try{result=Date.now()-r.providerStartedAt.getTime()>24*3600000?{status:'FAILED',at:null}:await checkVerification(r.providerSessionId,r.providerBinding,r.providerStartedAt,{type:r.identityType,country:r.identityCountry});}catch{return{...r,providerNotice:'The live-check result could not be confirmed. It remains pending and will retry while open.'};}
 if(result.status==='PENDING'&&result.notice)return{...r,providerNotice:result.notice};
 await persistProviderDecision(r,result,'POLL');return db.driveVerificationCase.findUniqueOrThrow({where:{id:r.id},include});
}
async function replay(actorId:string,scope:string,commandKey:string,payload:unknown){const p=await db.driveCommand.findUnique({where:{actorId_scope_key:{actorId,scope,key:commandKey}}});if(!p)return null;if(p.requestHash!==createHash('sha256').update(JSON.stringify(payload)).digest('hex'))throw new AppError('IDEMPOTENCY_CONFLICT','This key was used with different data.',409);return p.response;}
async function bytesForAsset(userId: string, caseId: string, kind: string, assetId: string) {
  const asset = await db.mediaAsset.findFirst({ where: {
    id: assetId, ownerUserId: userId, status: 'READY', visibility: 'PRIVATE',
    objectKey: { startsWith: 'drive-verification/' + userId + '/' + caseId + '/' + kind + '/' },
  }});
  if (!asset) throw new AppError('NOT_FOUND', 'Private evidence is unavailable.', 404);
  if (Number(asset.byteSize) > 4 * 1024 * 1024) throw new AppError('PROVIDER_UNAVAILABLE', 'Evidence is too large.', 503);
  const bytes = await readPrivate(asset.bucket, asset.objectKey);
  if (bytes.length !== Number(asset.byteSize) || !validEvidenceBytes(bytes, asset.contentType) ||
      createHash('sha256').update(bytes).digest('hex') !== asset.checksumSha256) {
    throw new AppError('PROVIDER_UNAVAILABLE', 'Evidence integrity could not be confirmed.', 503);
  }
  return { contentType: asset.contentType, data: bytes.toString('base64') };
}
async function bytesFor(row: CaseRow, id: string) {
  const evidence = row.evidence.find(item => item.id === id);
  if (!evidence) throw new AppError('NOT_FOUND', 'Evidence not found.', 404);
  return bytesForAsset(row.userId, row.id, evidence.kind, evidence.assetId);
}
export async function driveVerificationRoutes(app:FastifyInstance){
 app.addHook('onSend',async(req,reply,payload)=>{if(req.url.includes('/drive/')&&req.url.includes('/verification'))reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff');return payload;});
 registerDocumentVault(app, {
   async evidence(userId, id) {
     const row = await db.driveVerificationCase.findUnique({ where: { userId }, include });
     if (!row) throw new AppError('NOT_FOUND', 'Document unavailable.', 404);
     return bytesFor(row, id);
   },
   historical: bytesForAsset,
 });
 await app.register(async webhook => {
   webhook.removeContentTypeParser('application/json');
   webhook.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
   webhook.post('/v1/drive/verification/veriff/decision', { bodyLimit: 1_000_000 }, async (req, reply) => {
     const config = verificationAvailable() && verificationConfig('DOCUMENT_SELFIE');
     if (!config) throw new AppError('CONFIGURATION_REQUIRED', 'Live verification is awaiting configuration.', 503);
     const signature = req.headers['x-hmac-signature'];
     if (!Buffer.isBuffer(req.body) || req.headers['x-auth-client'] !== config.key ||
         typeof signature !== 'string' || !signedBodyValid(req.body, signature, config.secret)) {
       throw new AppError('FORBIDDEN', 'Invalid provider signature.', 403);
     }
     let payload: unknown;
     try { payload = JSON.parse(req.body.toString('utf8')); }
     catch { throw new AppError('BAD_REQUEST', 'Invalid provider decision.', 400); }
     const { verification } = z.object({
       verification: z.object({ id: z.string().uuid(), vendorData: z.string().max(120) }),
     }).parse(payload);
     const row = await db.driveVerificationCase.findFirst({ where: {
       providerSessionId: verification.id, providerBinding: verification.vendorData, providerStatus: 'PENDING',
     }, include });
     if (row?.providerBinding && row.providerStartedAt && row.consentedAt &&
         sessionSolution(row.providerBinding) === 'DOCUMENT_SELFIE' &&
         Date.now() - row.providerStartedAt.getTime() <= 24 * 3600_000) {
       const result = parseVerificationDecision(payload, verification.id, row.providerBinding, row.providerStartedAt,
         { type: row.identityType, country: row.identityCountry });
       if (result.at && result.at >= row.providerStartedAt && result.at.getTime() <= Date.now() + 60_000) {
         await persistProviderDecision(row, result, 'WEBHOOK');
       }
     }
     return reply.code(204).send();
   });
 });
 app.get('/v1/drive/vehicle-catalog/makes',async req=>{await driver(req);return{makes:await vehicleMakes(),updatedAt:'2026-11-08',coverage:'US-intended NHTSA car/MPV registry plus sourced additions; not all global/historic vehicles.'};});
 app.get('/v1/admin/drive/verification/governance', async req => {
   await requirePermission(req, 'operations.command.read');
   await requirePermission(req, 'operations.mobility.manage');
   const outcomes = await db.driveVerificationCase.groupBy({
     by: ['providerStatus'], where: { submittedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: true,
   });
   return { providers: providerReadiness(), outcomes: outcomes.map(row => ({ status: row.providerStatus, count: row._count })) };
 });
 app.get('/v1/drive/vehicle-catalog/models',async req=>{await driver(req);const q=z.object({makeId:z.string().min(1).max(120)}).parse(req.query);return{models:await vehicleModels(q.makeId)};});
 app.get('/v1/drive/vehicle-catalog/options',async req=>{await driver(req);const q=z.object({makeId:z.string().max(120),modelId:z.string().max(120)}).parse(req.query);return{entries:await factoryCatalog(q)};});
 app.get('/v1/drive/driver/verification', async req => {
   const a = await driver(req);
   const record = await db.driveVerificationCase.findUnique({ where: { userId: a.userId }, include });
   if (!record) return { case: null, evidenceStatus: {}, providerConfigured: verificationAvailable() };
   const row = await poll(record);
   const required = new Set<string>(requiredEvidence(row.identityType));
   const reviews = row.status === 'SUBMITTED' || row.status === 'CATALOG_REVIEW'
     ? await evidenceDecisions(db, row.id, row.version) : new Map<string, EvidenceDecision>();
   const documents = row.status === 'APPROVED' ? await db.driveDriverDocument.findMany({
     where: { driverProfile: { userId: a.userId }, type: { in: [...EXPIRING_DOCUMENTS] }, status: { not: 'SUPERSEDED' } },
     orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
     select: { type: true, status: true, expiresAt: true },
   }) : [];
   const evidenceStatus = Object.fromEntries(row.evidence.map(evidence => {
     const review = reviews.get(evidence.id);
     const document = documents.find(candidate => candidate.type === evidence.kind);
     const expiry = document ? document.expiresAt : review?.expiresAt ?? evidence.expiresAt;
     const expired = expiry !== null && new Date(expiry).getTime() <= Date.now();
     const previouslyVerified = row.status === 'APPROVED' && (required.has(evidence.kind) ||
       ['DRIVER_LICENCE_BACK', 'OWNERSHIP_REVERSE', 'VEHICLE_USE_AUTHORIZATION'].includes(evidence.kind));
     const status = expired ? 'EXPIRED'
       : document ? (document.status === 'APPROVED' && expiry ? 'VERIFIED' : document.status === 'REJECTED' ? 'REJECTED' : 'PENDING')
       : previouslyVerified ? 'VERIFIED' : review?.decision ?? 'PENDING';
     return [evidence.kind, status];
   }));
   return { case: view(row), evidenceStatus, providerConfigured: verificationAvailable() };
 });
 app.post('/v1/drive/driver/verification/operating-area/lookup', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async req => {
   await driver(req);
   const point = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).strict().parse(req.body);
   return { label: await reverseOperatingArea(point) };
 });
 app.post('/v1/drive/driver/verification/profile', async req => {
   const actor = await driver(req);
   const input = profileDraftSchema.parse(req.body);
   return driveCommand({ actorId: actor.userId, scope: 'drive.verification.profile', key: key(req), payload: input, execute: async tx => {
     await noTrip(tx, actor.userId);
     const previous = await tx.driveVerificationCase.findUnique({ where: { userId: actor.userId }, include });
     const data = { operatingArea: input.operatingArea };
     if (!previous && input.version === 0) {
       const row = await tx.driveVerificationCase.create({ data: { userId: actor.userId, ...data }, include });
       return { case: view(row) };
     }
     const current = editCase(previous, input.version);
     const result = await tx.driveVerificationCase.updateMany({
       where: { id: current.id, version: input.version }, data: { ...data, version: { increment: 1 } },
     });
     if (!result.count) throw conflict();
     return { case: view(await tx.driveVerificationCase.findUniqueOrThrow({ where: { id: current.id }, include })) };
   } });
 });
 app.post('/v1/drive/driver/verification/draft',async req=>{const a=await driver(req),input=draftSchema.parse(req.body);await resolveSelection(input.vehicle,true);return driveCommand({actorId:a.userId,scope:'drive.verification.draft',key:key(req),payload:input,execute:async tx=>{
  await noTrip(tx,a.userId);const old=await tx.driveVerificationCase.findUnique({where:{userId:a.userId},include});if((old?.version??0)!==input.version||old?.status==='SUBMITTED')throw conflict();
  const stored = vehicleSelectionSchema.safeParse(old?.vehicle);
  const before = stored.success ? stored.data : null;
  const sameMapping = before && !before.catalogId && input.vehicle.catalogId &&
    JSON.stringify({ ...before, catalogId: null, paintId: null }) === JSON.stringify({ ...input.vehicle, catalogId: null, paintId: null });
  const changed = (!sameMapping && JSON.stringify(before) !== JSON.stringify(input.vehicle)) ||
    old?.identityType !== input.identityType || old?.identityCountry !== input.identityCountry;
  if (old && changed) {
    const kinds = old.vehicle ? undefined : old.evidence.filter(item => isPose(item.kind) || item.kind.startsWith('GOVERNMENT_ID_')).map(item => item.kind);
    await tx.driveVerificationEvidence.deleteMany({ where: { caseId: old.id, ...(kinds ? { kind: { in: kinds } } : {}) } });
  }
  const data={vehicle:input.vehicle as unknown as Prisma.InputJsonValue,identityType:input.identityType,identityCountry:input.identityCountry,status:'DRAFT',reviewNote:null,reviewedBy:null,reviewedAt:null,...changed?{...resetPresence,consentedAt:null,challengeId:null,challengeOrder:[],challengeExpiresAt:null}:{}};
  const r=await tx.driveVerificationCase.upsert({where:{userId:a.userId},create:{userId:a.userId,...data},update:{...data,version:{increment:1}},include});return{case:view(r)};
 }});});
 app.post('/v1/drive/driver/verification/challenge',async req=>{const a=await driver(req),input=revision.extend({consent:z.literal(true),profilePhotoConsent:z.literal(true).optional()}).strict().parse(req.body);return driveCommand({actorId:a.userId,scope:'drive.verification.challenge',key:key(req),payload:input,execute:async tx=>{
  await noTrip(tx,a.userId);const r=editCase(await tx.driveVerificationCase.findUnique({where:{userId:a.userId},include}),input.version);await tx.driveVerificationEvidence.deleteMany({where:{caseId:r.id,kind:{startsWith:'SELFIE_'}}});const order=['SELFIE_LEFT','SELFIE_RIGHT','SELFIE_UP'];for(let i=order.length-1;i>0;i--){const j=randomInt(i+1);[order[i],order[j]]=[order[j]!,order[i]!];}
  const challengeId = randomUUID();
  const row = await tx.driveVerificationCase.update({where:{id:r.id},data:{...resetPresence,version:{increment:1},consentedAt:new Date(),challengeId,challengeOrder:[...order,'SELFIE_FRONT'],challengeExpiresAt:new Date(Date.now()+15*60000)},include});
  await tx.auditLog.create({ data: { actorUserId: a.userId, action: 'drive.verification.consent.recorded',
    resourceType: 'DriveVerificationCase', resourceId: r.id, requestId: req.id, metadata: { challengeId, profilePhoto: input.profilePhotoConsent === true } } });
  return { case: view(row) };
 }});});
 app.post('/v1/drive/driver/verification/evidence',{bodyLimit:6*1024*1024,config:{rateLimit:{max:20,timeWindow:'10 minutes'}}},async req=>{
  const a=await driver(req),input=evidenceSchema.parse(req.body);if(!/^[A-Za-z0-9+/]+={0,2}$/.test(input.data)||input.data.length%4!==0)throw new AppError('BAD_REQUEST','Invalid file encoding.',400);const b=Buffer.from(input.data,'base64'),checksum=createHash('sha256').update(b).digest('hex'),payload={...input,data:checksum},cached=await replay(a.userId,'drive.verification.evidence',key(req),payload);if(cached)return cached;
  const old=editCase(await db.driveVerificationCase.findUnique({where:{userId:a.userId},include}),input.version);if(old.providerSessionId||old.providerStatus==='STARTING')throw new AppError('CONFLICT','Restart face capture before replacing evidence linked to a live check.',409);
  if(!validEvidenceBytes(b,input.contentType)||input.contentType==='application/pdf'&&(isPose(input.kind)||(VEHICLE_PHOTO_KINDS as readonly string[]).includes(input.kind)))throw new AppError('BAD_REQUEST','Choose a valid image or PDF up to 4 MB. Car and face photos must be images.',400);
  if (guideChecksums.has(checksum)) throw new AppError('BAD_REQUEST','Upload the actual document. The supplied sample guide cannot be submitted.',400);
  const expiry = input.expiresAt ? new Date(input.expiresAt) : null;
  if (expiry && expiry <= new Date()) throw new AppError('BAD_REQUEST','Upload a current document.',400);
  if(isPose(input.kind)){const issue=poseIssue(old,input);if(issue)throw new AppError('CONFLICT',issue,409);const others=await db.mediaAsset.findMany({where:{id:{in:old.evidence.filter(e=>isPose(e.kind)).map(e=>e.assetId)}}});if(others.some(x=>x.checksumSha256===checksum))throw new AppError('BAD_REQUEST','Take a different photo for each pose.',400);}
  const objectKey='drive-verification/'+a.userId+'/'+old.id+'/'+input.kind+'/'+input.uploadId,asset=await db.mediaAsset.upsert({where:{objectKey},create:{ownerUserId:a.userId,bucket:privateBucket(),objectKey,mediaType:input.contentType==='application/pdf'?'DOCUMENT':'IMAGE',contentType:input.contentType,byteSize:BigInt(b.length),checksumSha256:checksum,visibility:'PRIVATE',variants:{purpose:'DRIVE_DRIVER_VERIFICATION',caseId:old.id,kind:input.kind}},update:{}});
  if(asset.ownerUserId!==a.userId||asset.checksumSha256!==checksum||asset.contentType!==input.contentType)throw new AppError('IDEMPOTENCY_CONFLICT','This upload identifier belongs to another file.',409);if(asset.status!=='READY'){await writePrivate(asset.bucket,objectKey,b,input.contentType);await db.mediaAsset.update({where:{id:asset.id},data:{status:'READY'}});}
  return driveCommand({actorId:a.userId,scope:'drive.verification.evidence',key:key(req),payload,execute:async tx=>{await noTrip(tx,a.userId);const r=editCase(await tx.driveVerificationCase.findUnique({where:{userId:a.userId},include}),input.version);if(r.providerSessionId||r.providerStatus==='STARTING')throw conflict();if(isPose(input.kind)){const issue=poseIssue(r,input);if(issue)throw new AppError('CONFLICT',issue,409);const others=await tx.mediaAsset.findMany({where:{id:{in:r.evidence.filter(e=>isPose(e.kind)).map(e=>e.assetId)}}});if(others.some(x=>x.checksumSha256===checksum))throw new AppError('BAD_REQUEST','Take a different photo for each pose.',400);}
   if ((VEHICLE_PHOTO_KINDS as readonly string[]).includes(input.kind)) {
     const otherIds = r.evidence.filter(e => e.kind !== input.kind && (VEHICLE_PHOTO_KINDS as readonly string[]).includes(e.kind)).map(e => e.assetId);
     if (await tx.mediaAsset.findFirst({ where: { id: { in: otherIds }, checksumSha256: checksum }, select: { id: true } }))
       throw new AppError('BAD_REQUEST','Upload a separate photo for each vehicle view.',400);
   }
   const previous = r.evidence.find(item => item.kind === input.kind);
   await tx.driveVerificationEvidence.upsert({where:{caseId_kind:{caseId:r.id,kind:input.kind}},create:{caseId:r.id,kind:input.kind,assetId:asset.id,expiresAt:expiry,capturedAt:input.capturedAt?new Date(input.capturedAt):null},update:{assetId:asset.id,expiresAt:expiry,capturedAt:input.capturedAt?new Date(input.capturedAt):null,createdAt:new Date()}});
   await tx.auditLog.create({ data: { actorUserId: a.userId, action: 'drive.verification.evidence.submitted',
     resourceType: 'DriveVerificationCase', resourceId: r.id, requestId: req.id,
     metadata: { version: r.version + 1, kind: input.kind, replaced: Boolean(previous) } } });
   return{case:view(await tx.driveVerificationCase.update({where:{id:r.id},data:{version:{increment:1}},include}))};
  }});
 });
 app.post('/v1/drive/driver/verification/presence', async req => {
   const auth = await driver(req);
   const input = revision.parse(req.body);
   const solution = requiredVerificationSolution();
   if (!verificationAvailable()) {
     throw new AppError('CONFIGURATION_REQUIRED', 'Live verification is awaiting configuration. Documents can be submitted for preliminary review.', 503);
   }
   const lock = await driveTransaction(async tx => {
     await noTrip(tx, auth.userId);
     const row = await tx.driveVerificationCase.findUnique({ where: { userId: auth.userId }, include });
     if (!row || row.version !== input.version || !['DRAFT', 'NEEDS_CHANGES', 'CATALOG_REVIEW', 'SUBMITTED'].includes(row.status)) throw conflict();
     const issues = evidenceIssues(row.evidence.map(e => ({ ...e, expiresAt: e.expiresAt?.toISOString() ?? null })), row.identityType, Date.now(), false);
     if (!row.consentedAt || issues.length) throw new AppError('CONFLICT', 'Complete documents and face captures first.', 409);
     if (row.providerBinding && sessionSolution(row.providerBinding) === solution) {
       if (row.providerStatus === 'FAILED') throw new AppError('CONFLICT', 'Restart face capture before retrying the live check.', 409);
       if (row.providerSessionId && row.providerUrl) return { id: row.id, binding: row.providerBinding, url: row.providerUrl };
       if (row.providerStatus === 'STARTING' && row.providerStartedAt && Date.now() - row.providerStartedAt.getTime() < 300_000) {
         throw new AppError('CONFLICT', 'The live session is being created. Wait before trying again.', 409);
       }
     }
     const binding = (solution === 'DOCUMENT_SELFIE' ? 'idv-' : '') + randomUUID();
     await tx.driveVerificationCase.update({
       where: { id: row.id },
       data: { ...resetPresence, providerStatus: 'STARTING', providerBinding: binding, providerStartedAt: new Date(), version: { increment: 1 } },
     });
     return { id: row.id, binding, url: null };
   });
   if (lock.url) return { url: lock.url, case: view(await db.driveVerificationCase.findUniqueOrThrow({ where: { id: lock.id }, include })) };
   const starting = { id: lock.id, providerBinding: lock.binding, providerStatus: 'STARTING' };
   let session;
   try {
     session = await createVerification(lock.binding);
   } catch (error) {
     await db.driveVerificationCase.updateMany({ where: starting, data: { ...resetPresence, version: { increment: 1 } } });
     throw error;
   }
   await db.driveVerificationCase.updateMany({
     where: starting,
     data: { providerSessionId: session.id, providerUrl: session.url, providerStatus: 'PENDING', version: { increment: 1 } },
   });
   const row = await db.driveVerificationCase.findUniqueOrThrow({ where: { id: lock.id }, include });
   if (row.providerSessionId !== session.id) throw conflict();
   return { url: session.url, case: view(row) };
 });
 app.post('/v1/drive/driver/verification/submit',async req=>{const a=await driver(req),input=revision.extend({declaration:z.literal(true).optional()}).parse(req.body),old=await db.driveVerificationCase.findUnique({where:{userId:a.userId},include});if(!old?.vehicle)throw conflict();const resolved=await resolveSelection(old.vehicle as unknown as VehicleSelection,true);return driveCommand({actorId:a.userId,scope:'drive.verification.submit',key:key(req),payload:input,execute:async tx=>{
  await noTrip(tx,a.userId);const r=editCase(await tx.driveVerificationCase.findUnique({where:{userId:a.userId},include}),input.version),issues=evidenceIssues(r.evidence.map(e=>({...e,expiresAt:e.expiresAt?.toISOString()??null})),r.identityType, Date.now(), false);if(!r.consentedAt||issues.length)throw new AppError('CONFLICT',issues[0]??'Consent to identity review first.',409);
  if (r.operatingArea && !input.declaration) throw new AppError('BAD_REQUEST', 'Confirm that your application is current and accurate.', 400);
  if (r.operatingArea) {
    const portrait = await tx.driveProfilePhoto.findUnique({ where: { userId: a.userId }, select: { approvedAssetId: true, pendingAssetId: true } });
    if (!portrait?.approvedAssetId && !portrait?.pendingAssetId) throw new AppError('CONFLICT', 'Submit your driver profile photograph first.', 409);
  }
  if ((await tx.driveDriverProfile.findUnique({where:{userId:a.userId},select:{approvalStatus:true}}))?.approvalStatus === 'SUSPENDED')
    throw new AppError('FORBIDDEN','Contact Operations before submitting a new application while suspended.',403);
  const p=await tx.driveDriverProfile.upsert({where:{userId:a.userId},create:{userId:a.userId,approvalStatus:'PENDING',availability:'OFFLINE'},update:{approvalStatus:'PENDING',availability:'OFFLINE'}});let vehicleId:string|null=null;
  if(resolved.entry&&resolved.paint){const v=r.vehicle as unknown as VehicleSelection,existing=await tx.driveVehicle.findUnique({where:{plateNumber:v.plateNumber}});if(existing&&existing.driverProfileId!==p.id)throw new AppError('CONFLICT','This plate belongs to another driver registration. Ask Operations to review it.',409);await tx.driveVehicle.updateMany({where:{driverProfileId:p.id},data:{active:false}});const values={rideClass:v.rideClass,make:resolved.entry.make,model:resolved.entry.model,color:resolved.paint.name,plateNumber:v.plateNumber,capacity:v.capacity,modelYear:v.year,modelYearVerifiedAt:null,status:'PENDING',active:false};const vehicle=existing?await tx.driveVehicle.update({where:{id:existing.id},data:values}):await tx.driveVehicle.create({data:{driverProfileId:p.id,...values}});vehicleId=vehicle.id;await tx.driveDriverProfile.update({where:{id:p.id},data:{serviceClasses:[v.rideClass]}});}
  const row=await tx.driveVerificationCase.update({where:{id:r.id},data:{status:resolved.entry?'SUBMITTED':'CATALOG_REVIEW',vehicleId,submittedAt:new Date(),version:{increment:1}},include});await tx.auditLog.create({data:{actorUserId:a.userId,action:'drive.verification.submitted',resourceType:'DriveVerificationCase',resourceId:r.id,metadata:{version:row.version,catalogReview:!resolved.entry,declaration:input.declaration===true}}});await notifyDriverApplicationSubmitted(tx,row);return{case:view(row)};
 }});});
 app.get('/v1/drive/driver/verification/evidence/:id', async req => {
   const actor = await driver(req);
   const row = await db.driveVerificationCase.findUnique({ where: { userId: actor.userId }, include });
   if (!row) throw new AppError('NOT_FOUND', 'Application not found.', 404);
   const { id } = params.parse(req.params);
   const evidence = row.evidence.find(item => item.id === id);
   if (evidence && vaultDocumentKind(evidence.kind) &&
       await db.driveDocumentVault.findUnique({ where: { userId: actor.userId }, select: { userId: true } })) {
     throw new AppError('FORBIDDEN', 'Open My Documents from your driver profile to view protected documents.', 403);
   }
   return bytesFor(row, id);
 });
 app.get('/v1/admin/drive/verification',async req=>{await requirePermission(req,'operations.mobility.manage');const q=z.object({userId:z.string().max(120).optional()}).parse(req.query),rows=await db.driveVerificationCase.findMany({where:{userId:q.userId,status:{not:'DRAFT'}},include,orderBy:{updatedAt:'desc'},take:200}),users=await db.user.findMany({where:{id:{in:rows.map(r=>r.userId)}},select:{id:true,displayName:true}}),profiles=await db.driveDriverProfile.findMany({where:{userId:{in:rows.map(r=>r.userId)}},select:{userId:true,approvalStatus:true}}),catalog=await factoryCatalog({ids:rows.flatMap(r=>{const v=r.vehicle as unknown as VehicleSelection|null;return v?.catalogId?[v.catalogId]:[];})}),makes=await vehicleMakes(),modelLists=await Promise.all([...new Set(rows.flatMap(r=>{const v=r.vehicle as unknown as VehicleSelection|null;return v?[v.makeId]:[];}))].map(vehicleModels)),models=modelLists.flat();return{cases:await Promise.all(rows.map(async row=>{const r=await poll(row),v=r.vehicle as unknown as VehicleSelection|null,e=catalog.find(e=>e.id===v?.catalogId)??null;return{...view(r, false),userId:r.userId,accountStanding:profiles.find(profile=>profile.userId===r.userId)?.approvalStatus??null,displayName:users.find(u=>u.id===r.userId)?.displayName||'Driver',makeName:e?.make||makes.find(m=>m.id===v?.makeId)?.name||'Make under review',modelName:e?.model||models.find(m=>m.makeId===v?.makeId&&m.id===v?.modelId)?.name||'Model under review',catalogEntry:e,providerSessionId:r.providerSessionId,providerPortalUrl:reviewerPortalURL()};})),providers:providerReadiness()};});
 app.get('/v1/admin/drive/verification/:id/evidence/:evidenceId',async req=>{const a=await requirePermission(req,'operations.mobility.manage'),p=params.extend({evidenceId:z.string().min(1).max(120)}).parse(req.params),r=await db.driveVerificationCase.findFirst({where:{id:p.id,status:{not:'DRAFT'}},include});if(!r)throw new AppError('NOT_FOUND','Application not found.',404);const data=await bytesFor(r,p.evidenceId);await audit({actorUserId:a.userId,action:'drive.verification.evidence.opened',resourceType:'DriveVerificationCase',resourceId:r.id,requestId:req.id,metadata:{version:r.version,evidenceId:p.evidenceId}});return data;});
 app.get('/v1/admin/drive/verification/:id/contact', async req => {
   const actor = await requirePermission(req, 'operations.mobility.manage');
   await requirePermission(req, 'support.manage');
   const { id } = params.parse(req.params);
   const row = await db.driveVerificationCase.findFirst({ where: { id, status: { not: 'DRAFT' } }, select: { userId: true } });
   if (!row) throw new AppError('NOT_FOUND','Application not found.',404);
   const user = await db.user.findUnique({ where: { id: row.userId }, select: {
     emails: { where: { verifiedAt: { not: null } }, orderBy: { isPrimary: 'desc' }, take: 1, select: { email: true } },
     phones: { where: { verifiedAt: { not: null } }, orderBy: { isPrimary: 'desc' }, take: 1, select: { e164: true } },
   } });
   await audit({ actorUserId: actor.userId, action: 'drive.verification.contact.opened', resourceType: 'DriveVerificationCase', resourceId: id, requestId: req.id });
   return { email: user?.emails[0]?.email ?? null, phone: user?.phones[0]?.e164 ?? null };
 });
 app.get('/v1/admin/drive/verification/:id/evidence-reviews', async req => {
   await requirePermission(req, 'operations.mobility.manage');
   const { id } = params.parse(req.params);
   const row = await db.driveVerificationCase.findFirst({ where: { id, status: { not: 'DRAFT' } }, select: { version: true, status: true } });
   if (!row) throw new AppError('NOT_FOUND','Application not found.',404);
   const history = await db.auditLog.findMany({
     where: { resourceId: id, resourceType: 'DriveVerificationCase', action: { in: ['drive.verification.evidence.submitted','drive.verification.evidence.reviewed','drive.verification.submitted','drive.verification.reviewed'] } },
     orderBy: { createdAt: 'desc' }, take: 60, select: { action: true, createdAt: true, actorUserId: true, metadata: true },
   });
   return { history, reviews: [...(await evidenceDecisions(db, id, row.status === 'APPROVED' || row.status === 'REJECTED' || row.status === 'NEEDS_CHANGES' ? row.version - 1 : row.version)).values()] };
 });
 app.post('/v1/admin/drive/verification/:id/evidence/:evidenceId/review', async req => {
   const actor = await requirePermission(req, 'operations.mobility.manage');
   const { id, evidenceId } = verificationFileParams.parse(req.params);
   const input = evidenceReviewSchema.parse(req.body);
   return driveCommand({ actorId: actor.userId, scope: 'drive.verification.evidence.review.' + id + '.' + evidenceId,
     key: key(req), payload: input, execute: async tx => {
       const row = await tx.driveVerificationCase.findUnique({ where: { id }, include });
       if (!row || row.version !== input.version || !['SUBMITTED','CATALOG_REVIEW'].includes(row.status)) throw conflict();
       if (row.userId === actor.userId) throw new AppError('FORBIDDEN','A different reviewer must review your documents.',403);
       const evidence = row.evidence.find(e => e.id === evidenceId);
       if (!evidence) throw new AppError('NOT_FOUND','Evidence not found.',404);
       const opened = await tx.auditLog.findFirst({ where: {
         actorUserId: actor.userId, resourceId: id, action: 'drive.verification.evidence.opened',
         AND: [{ metadata: { path: ['version'], equals: row.version } }, { metadata: { path: ['evidenceId'], equals: evidenceId } }],
       }, select: { id: true } });
       if (!opened) throw new AppError('CONFLICT','Open the current evidence before recording its review.',409);
       const requiresDate = (EXPIRING_DOCUMENTS as readonly string[]).includes(evidence.kind)
         || evidence.kind === 'GOVERNMENT_ID_FRONT' && row.identityType !== 'NATIONAL_ID';
       if (input.decision === 'VERIFIED' && (requiresDate && !input.expiresAt || input.expiresAt && Date.parse(input.expiresAt) <= Date.now()))
         throw new AppError('BAD_REQUEST','Record the current expiry shown on the actual document.',400);
       const decision = { ...input, evidenceId, expiresAt: input.decision === 'VERIFIED' ? input.expiresAt ?? null : null };
       const saved = await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.verification.evidence.reviewed',
         resourceType: 'DriveVerificationCase', resourceId: id, requestId: req.id, metadata: decision }, select: { createdAt: true } });
       return { review: { ...decision, reviewedAt: saved.createdAt.toISOString() } };
     } });
 });
 app.post('/v1/admin/drive/verification/:id/review',async req=>{const a=await requirePermission(req,'operations.mobility.manage'),id=params.parse(req.params).id,input=reviewSchema.parse(req.body),before=await db.driveVerificationCase.findUnique({where:{id}}),selected=before?.vehicle as unknown as VehicleSelection|null,catalog=await factoryCatalog({ids:selected?.catalogId?[selected.catalogId]:[]});return driveCommand({actorId:a.userId,scope:'drive.verification.review.'+id,key:key(req),payload:input,execute:async tx=>{
  const r=await tx.driveVerificationCase.findUnique({where:{id},include});if(!r||r.version!==input.version||!['SUBMITTED','CATALOG_REVIEW'].includes(r.status))throw conflict();
  if(input.decision==='APPROVED'){
   if (sessionSolution(r.providerBinding) !== 'DOCUMENT_SELFIE') {
     throw new AppError('CONFLICT', 'The driver must complete the document and selfie check before approval.', 409);
   }
   if(a.userId===r.userId)throw new AppError('FORBIDDEN','Another authorized Operations reviewer must approve your application.',403);const v=r.vehicle as unknown as VehicleSelection,e=catalog.find(e=>e.id===v.catalogId)??null,issue=selectionIssue(v,e);if(issue||!e||!r.vehicleId)throw new AppError('CONFLICT',issue??'The vehicle needs catalog review.',409);
   const decisions = await evidenceDecisions(tx, r.id, r.version);
   const requiredKinds = new Set<string>(requiredEvidence(r.identityType));
   const requiresReview = r.evidence.filter(evidence => requiredKinds.has(evidence.kind)
     || ['DRIVER_LICENCE_BACK','OWNERSHIP_REVERSE','VEHICLE_USE_AUTHORIZATION'].includes(evidence.kind));
   if (requiresReview.some(evidence => decisions.get(evidence.id)?.decision !== 'VERIFIED'))
     throw new AppError('CONFLICT','Verify every required document and photo before approving.',409);
   const issues = evidenceIssues(r.evidence.map(x => ({ kind: x.kind, expiresAt: decisions.get(x.id)?.expiresAt ?? null })), r.identityType);if(issues.length)throw new AppError('CONFLICT',issues[0]!,409);if(r.providerStatus!=='PASSED'||!r.providerDecisionAt||Date.now()-r.providerDecisionAt.getTime()>7*86400000)throw new AppError('CONFLICT','A current trusted live-presence result is required. Pose photos alone do not prove liveness.',409);if(!input.verifiedPassengerSeats||input.verifiedPassengerSeats<v.capacity||input.verifiedPassengerSeats+1>e.maxTotalSeats)throw new AppError('CONFLICT','Verify passenger seats and seat belts, excluding the driver.',409);
   const opened=await tx.auditLog.findMany({where:{actorUserId:a.userId,action:'drive.verification.evidence.opened',resourceId:r.id,createdAt:{gte:r.submittedAt??r.createdAt}},select:{metadata:true},take:1000}),seen=new Set(opened.flatMap(x=>{const m=x.metadata as {version?:number;evidenceId?:string}|null;return m?.version===r.version&&m.evidenceId?[m.evidenceId]:[];}));if(requiredEvidence(r.identityType).some(k=>!seen.has(r.evidence.find(e=>e.kind===k)!.id)))throw new AppError('CONFLICT','Open every required evidence item at this revision before approving.',409);
   const required=requiresReview,available=await tx.mediaAsset.findMany({where:{id:{in:required.map(e=>e.assetId)},ownerUserId:r.userId,status:'READY',visibility:'PRIVATE',objectKey:{startsWith:'drive-verification/'+r.userId+'/'+r.id+'/'}}});if(available.length!==required.length)throw new AppError('CONFLICT','Required private evidence is unavailable. Request new uploads.',409);
   const profile=await tx.driveDriverProfile.findUniqueOrThrow({where:{userId:r.userId}});
   if (profile.approvalStatus === 'SUSPENDED') throw new AppError('FORBIDDEN','The driver account is suspended.',403);
   for (const evidence of requiresReview) {
     const expiry = decisions.get(evidence.id)?.expiresAt;
     await tx.driveVerificationEvidence.update({ where: { id: evidence.id }, data: { expiresAt: expiry ? new Date(expiry) : null } });
     evidence.expiresAt = expiry ? new Date(expiry) : null;
   }
   await tx.driveDriverDocument.updateMany({where:{driverProfileId:profile.id,type:{in:[...EXPIRING_DOCUMENTS]},status:'APPROVED'},data:{status:'SUPERSEDED'}});
   for(const kind of EXPIRING_DOCUMENTS){const doc=r.evidence.find(x=>x.kind===kind)!;await tx.driveDriverDocument.create({data:{driverProfileId:profile.id,type:kind,assetId:doc.assetId,status:'APPROVED',expiresAt:doc.expiresAt,reviewedAt:new Date(),reviewedByUserId:a.userId,metadata:{verificationCaseId:r.id,version:r.version}}});}
   await tx.driveVehicle.updateMany({where:{driverProfileId:profile.id},data:{active:false}});await tx.driveVehicle.update({where:{id:r.vehicleId},data:{status:'APPROVED',active:true,modelYear:v.year,modelYearVerifiedAt:new Date(),insuranceDueAt:r.evidence.find(x=>x.kind==='VEHICLE_INSURANCE')!.expiresAt,inspectionDueAt:r.evidence.find(x=>x.kind==='VEHICLE_INSPECTION')!.expiresAt}});await tx.driveDriverProfile.update({where:{id:profile.id},data:{approvalStatus:'APPROVED',approvedAt:new Date(),availability:'OFFLINE'}});
   const photoConsent = r.challengeId && await tx.auditLog.findFirst({ where: {
     actorUserId: r.userId, resourceId: id, action: 'drive.verification.consent.recorded',
     AND: [{ metadata: { path: ['challengeId'], equals: r.challengeId } }, { metadata: { path: ['profilePhoto'], equals: true } }],
   }, select: { id: true } });
   if (photoConsent) {
   const portrait = r.evidence.find(evidence => evidence.kind === 'SELFIE_FRONT')!;
   const previousPhoto = await tx.driveProfilePhoto.findUnique({ where: { userId: r.userId } });
   const now = new Date();
   await tx.driveProfilePhoto.upsert({ where: { userId: r.userId },
     create: { userId: r.userId, approvedAssetId: portrait.assetId, status: 'APPROVED', version: 1, reviewedAt: now, reviewedBy: a.userId },
     update: { approvedAssetId: portrait.assetId, version: { increment: 1 }, ...(!previousPhoto?.pendingAssetId ? { status: 'APPROVED', reviewedAt: now, reviewedBy: a.userId } : {}) },
   });
   await tx.auditLog.create({ data: { actorUserId: a.userId, action: 'drive.profile.photo.approved_from_onboarding',
     resourceType: 'DriveProfilePhoto', resourceId: r.userId, requestId: req.id, metadata: { caseId: id, evidenceId: portrait.id } } });
   }
  }
  const row=await tx.driveVerificationCase.update({where:{id:r.id},data:{status:input.decision,reviewedBy:a.userId,reviewedAt:new Date(),reviewNote:input.note||null,verifiedPassengerSeats:input.verifiedPassengerSeats,version:{increment:1}},include});await tx.auditLog.create({data:{actorUserId:a.userId,action:'drive.verification.reviewed',resourceType:'DriveVerificationCase',resourceId:r.id,metadata:{version:input.version,decision:input.decision,checks:input.checks,verifiedPassengerSeats:input.verifiedPassengerSeats??null,note:input.note}}});await notifyDriverApplicationDecision(tx,row);return{case:view(row)};
 }});});
 app.post('/v1/admin/drive/vehicle-catalog',async req=>{const a=await requirePermission(req,'operations.mobility.manage'),input=z.object({entry:factoryEntrySchema,manufacturerEvidenceReviewed:z.literal(true)}).strict().parse(req.body),makes=await vehicleMakes(),knownMake=makes.find(m=>m.name.toLowerCase()===input.entry.make.toLowerCase());if(knownMake)input.entry.makeId=knownMake.id;const models=await vehicleModels(input.entry.makeId),known=models.find(m=>m.name.toLowerCase()===input.entry.model.toLowerCase());if(known)input.entry.modelId=known.id;if(makes.some(m=>m.id===input.entry.makeId&&m.name.toLowerCase()!==input.entry.make.toLowerCase())||models.some(m=>m.id===input.entry.modelId&&m.name.toLowerCase()!==input.entry.model.toLowerCase()))throw new AppError('BAD_REQUEST','Catalog identifiers must match their make and model names.',400);if(await db.driveVehicleCatalogEntry.findUnique({where:{id:input.entry.id}}))throw new AppError('CONFLICT','This immutable catalog identifier already exists. Use a new revision identifier.',409);await driveTransaction(async tx=>{const e=input.entry;await tx.driveVehicleCatalogEntry.create({data:{id:e.id,makeId:e.makeId,make:e.make,modelId:e.modelId,model:e.model,year:e.year,market:e.market,payload:e as unknown as Prisma.InputJsonValue,createdBy:a.userId}});await tx.auditLog.create({data:{actorUserId:a.userId,action:'drive.vehicle.catalog.added',resourceType:'DriveVehicleCatalogEntry',resourceId:e.id,metadata:{sourceURLs:e.sources.map(s=>s.url),makeId:e.makeId,modelId:e.modelId,year:e.year,market:e.market}}});});return{entry:input.entry};});
}
