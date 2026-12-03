/** BazID WebAuthn ceremonies. Credentials and single-use challenges belong to BazID. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse, type RegistrationResponseJSON, type AuthenticationResponseJSON } from '@simplewebauthn/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { db, bad, json, doc, createDoc } from '../social/bchat-store.js';

type Credential = { id:string; publicKey:string; counter:number; transports:string[]; deviceType:string; backedUp:boolean; label:string; createdAt:string; lastUsedAt?:string };
type Challenge = { challenge:string; sessionId:string; origin:string; rpID:string; type:'register'|'authenticate' };
const prefix='/v1/bazid/recovery-passkeys';
const cid=(credentialId:string)=>'bazid-passkey:'+createHash('sha256').update(credentialId).digest('hex');
function relyingParty(req:FastifyRequest) {
  const origin=String(req.headers.origin??'');
  let u:URL; try { u=new URL(origin); } catch { throw bad('A valid browser origin is required',403); }
  const allowed=(process.env.BAZID_PASSKEY_ORIGINS??'http://localhost:3013,http://localhost:3004').split(',').map(s=>s.trim()).filter(Boolean);
  if(!allowed.includes(u.origin)||!(u.protocol==='https:'||u.hostname==='localhost'))throw bad('This origin is not registered for BazID passkeys',403);
  const rpID=process.env.BAZID_PASSKEY_RP_ID??'localhost';
  if(u.hostname!==rpID&&!u.hostname.endsWith('.'+rpID))throw bad('BazID passkey relying-party domain does not match this app',403);
  return {origin:u.origin,rpID};
}
async function credentials(userId:string) {
  const rows=await db.bChatRecord.findMany({where:{kind:'BAZID_PASSKEY',ownerUserId:userId},take:20});
  return rows.map(r=>r.data as unknown as Credential);
}
async function consume(req:FastifyRequest,ceremonyId:string,type:Challenge['type']) {
  const auth=await requireAuth(req);const row=await db.bChatRecord.findFirst({where:{id:ceremonyId,kind:'BAZID_CHALLENGE',ownerUserId:auth.userId,expiresAt:{gt:new Date()}}});
  const c=row?.data as unknown as Challenge|undefined;const rp=relyingParty(req);
  if(!row||!c||c.type!==type||c.sessionId!==auth.sessionId||c.origin!==rp.origin||c.rpID!==rp.rpID)throw bad('Passkey request expired. Start again.',409);
  const used=await db.bChatRecord.deleteMany({where:{id:row.id,version:row.version}});if(!used.count)throw bad('Passkey request was already used',409);
  return {auth,c};
}
export async function requireRecentPasskey(req:FastifyRequest) {
  const a=await requireAuth(req);const proof=await doc<{verifiedAt:string}>('bazid-proof:'+a.sessionId);
  const verifiedAt=proof?Date.parse(proof.verifiedAt):NaN;
  if(!Number.isFinite(verifiedAt)||verifiedAt>Date.now()||Date.now()-verifiedAt>5*60_000)throw bad('Verify your BazID passkey before changing recovery or device trust',403);
  return a;
}
export async function passkeyRoutes(app:FastifyInstance) {
  app.get(prefix,async req=>{const a=await requireAuth(req);const rp=relyingParty(req);return {rpID:rp.rpID,credentials:(await credentials(a.userId)).map(({publicKey,counter,...c})=>c)};});
  app.post(prefix+'/registration/options',{config:{rateLimit:{max:8,timeWindow:'10 minutes'}}},async req=>{
    const a=await requireAuth(req);const rp=relyingParty(req);const cs=await credentials(a.userId);if(cs.length>=10)throw bad('Remove a passkey before adding another');
    const user=await db.user.findUniqueOrThrow({where:{id:a.userId},select:{displayName:true}});
    const options=await generateRegistrationOptions({rpName:'BazID · Bazaara',rpID:rp.rpID,userID:new TextEncoder().encode(a.userId),userName:user.displayName??a.userId,attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'},excludeCredentials:cs.map(c=>({id:c.id,transports:c.transports as any}))});
    const ceremonyId='bazid-ceremony:'+crypto.randomUUID();await createDoc('BAZID_CHALLENGE',a.userId,{...rp,type:'register',challenge:options.challenge,sessionId:a.sessionId},a.sessionId,[],new Date(Date.now()+300_000),ceremonyId);
    return {ceremonyId,options};
  });
  app.post(prefix+'/registration/verify',{config:{rateLimit:{max:12,timeWindow:'10 minutes'}}},async req=>{
    const p=z.object({ceremonyId:z.string().max(100),label:z.string().trim().min(1).max(80),response:z.record(z.string(),z.unknown())}).strict().parse(req.body);const {auth,c}=await consume(req,p.ceremonyId,'register');
    let v:Awaited<ReturnType<typeof verifyRegistrationResponse>>;try{v=await verifyRegistrationResponse({response:p.response as unknown as RegistrationResponseJSON,expectedChallenge:c.challenge,expectedOrigin:c.origin,expectedRPID:c.rpID,requireUserVerification:true});}catch{throw bad('BazID could not verify this passkey',403);}
    if(!v.verified||!v.registrationInfo)throw bad('Passkey verification failed',403);
    const r=v.registrationInfo;const credential:Credential={id:r.credential.id,publicKey:Buffer.from(r.credential.publicKey).toString('base64url'),counter:r.credential.counter,transports:r.credential.transports??[],deviceType:r.credentialDeviceType,backedUp:r.credentialBackedUp,label:p.label,createdAt:new Date().toISOString()};
    try{await createDoc('BAZID_PASSKEY',auth.userId,credential,auth.userId,[],undefined,cid(credential.id));}catch{throw bad('This passkey is already registered',409);}
    await db.bChatRecord.upsert({where:{id:'bazid-proof:'+auth.sessionId},create:{id:'bazid-proof:'+auth.sessionId,kind:'BAZID_PROOF',ownerUserId:auth.userId,scopeId:auth.sessionId,data:json({verifiedAt:new Date().toISOString(),credentialId:credential.id})},update:{data:json({verifiedAt:new Date().toISOString(),credentialId:credential.id}),version:{increment:1}}});
    return {verified:true,credentialId:credential.id};
  });
  app.post(prefix+'/authentication/options',{config:{rateLimit:{max:15,timeWindow:'10 minutes'}}},async req=>{
    const a=await requireAuth(req);const rp=relyingParty(req);const p=z.object({credentialId:z.string().max(2000).optional()}).strict().parse(req.body??{});const cs=(await credentials(a.userId)).filter(c=>!p.credentialId||c.id===p.credentialId);if(!cs.length)throw bad('Add a BazID passkey first',409);
    const options=await generateAuthenticationOptions({rpID:rp.rpID,userVerification:'required',allowCredentials:cs.map(c=>({id:c.id,transports:c.transports as any}))});const ceremonyId='bazid-ceremony:'+crypto.randomUUID();await createDoc('BAZID_CHALLENGE',a.userId,{...rp,type:'authenticate',challenge:options.challenge,sessionId:a.sessionId},a.sessionId,[],new Date(Date.now()+300_000),ceremonyId);return {ceremonyId,options};
  });
  app.post(prefix+'/authentication/verify',{config:{rateLimit:{max:15,timeWindow:'10 minutes'}}},async req=>{
    const p=z.object({ceremonyId:z.string().max(100),response:z.record(z.string(),z.unknown())}).strict().parse(req.body);const {auth,c}=await consume(req,p.ceremonyId,'authenticate');const response=p.response as unknown as AuthenticationResponseJSON;
    const row=await db.bChatRecord.findFirst({where:{id:cid(response.id??''),kind:'BAZID_PASSKEY',ownerUserId:auth.userId}});if(!row)throw bad('This passkey does not belong to your BazID account',403);const credential=row.data as unknown as Credential;
    let v:Awaited<ReturnType<typeof verifyAuthenticationResponse>>;try{v=await verifyAuthenticationResponse({response,expectedChallenge:c.challenge,expectedOrigin:c.origin,expectedRPID:c.rpID,requireUserVerification:true,credential:{id:credential.id,publicKey:new Uint8Array(Buffer.from(credential.publicKey,'base64url')),counter:credential.counter,transports:credential.transports as any}});}catch{throw bad('BazID passkey verification failed',403);}
    if(!v.verified)throw bad('BazID passkey verification failed',403);const at=new Date().toISOString();const changed=await db.bChatRecord.updateMany({where:{id:row.id,version:row.version},data:{data:json({...credential,counter:v.authenticationInfo.newCounter,backedUp:v.authenticationInfo.credentialBackedUp,lastUsedAt:at}),version:{increment:1}}});if(!changed.count)throw bad('Passkey was used on another device. Verify again.',409);
    await db.bChatRecord.upsert({where:{id:'bazid-proof:'+auth.sessionId},create:{id:'bazid-proof:'+auth.sessionId,kind:'BAZID_PROOF',ownerUserId:auth.userId,scopeId:auth.sessionId,data:json({verifiedAt:at,credentialId:credential.id})},update:{data:json({verifiedAt:at,credentialId:credential.id}),version:{increment:1}}});return {verified:true,credentialId:credential.id};
  });
  app.delete(prefix+'/:credentialId',async req=>{
    const a=await requireRecentPasskey(req);const {credentialId}=z.object({credentialId:z.string().max(2000)}).parse(req.params);
    await db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${a.userId+'|recovery-passkeys'}))`;
      const protectedKeys=await tx.bChatRecord.findMany({where:{kind:'BCHAT_KEY_WRAP',ownerUserId:a.userId,data:{path:['credentialId'],equals:credentialId}}});
      if(protectedKeys.length){const proof=await tx.bChatRecord.findUnique({where:{id:'bazid-proof:'+a.sessionId}});const verifiedId=(proof?.data as {credentialId?:string})?.credentialId;if(!verifiedId||verifiedId===credentialId)throw bad('Verify a different recovery passkey before removing this passkey',409);
        const other=await tx.bChatRecord.findFirst({where:{id:cid(verifiedId),kind:'BAZID_PASSKEY',ownerUserId:a.userId}});if(!other)throw bad('The alternative recovery passkey is not registered',409);
        for(const wrap of protectedKeys){const keyId=(wrap.data as {keyId:string}).keyId;const alternative=await tx.bChatRecord.findFirst({where:{kind:'BCHAT_KEY_WRAP',ownerUserId:a.userId,AND:[{data:{path:['keyId'],equals:keyId}},{data:{path:['credentialId'],equals:verifiedId}}]}});if(!alternative)throw bad('This passkey protects BChat recovery. Add and verify another recovery passkey for every protected key first.',409);}
      }
      const r=await tx.bChatRecord.deleteMany({where:{id:cid(credentialId),kind:'BAZID_PASSKEY',ownerUserId:a.userId}});if(!r.count)throw bad('Passkey not found',404);await tx.bChatRecord.deleteMany({where:{kind:'BCHAT_KEY_WRAP',ownerUserId:a.userId,data:{path:['credentialId'],equals:credentialId}}});
    });return {deleted:true};
  });
}
