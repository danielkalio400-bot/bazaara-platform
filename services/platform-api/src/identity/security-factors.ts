import { createCipheriv,createDecipheriv,randomBytes,timingSafeEqual } from "node:crypto";
import { db,Prisma } from "@bazaara/db";
import { sha256Base64Url,verifyPassword } from "@bazaara/security";
import { generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse,type RegistrationResponseJSON,type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { AppError } from "../errors.js";
import { queueNotificationTx } from "../notifications/service.js";
import { createSession } from "./service.js";
import { base32,totpCode } from "./factor-crypto.js";
import { relyingParty } from "./webauthn-policy.js";
export { webauthnConfigured } from "./webauthn-policy.js";
const invalid = () => new AppError("UNAUTHENTICATED","Authentication proof is invalid, expired or already used.",401);
async function factorTransaction<T>(work:(tx:Prisma.TransactionClient)=>Promise<T>,options?:{isolationLevel:Prisma.TransactionIsolationLevel}){try{return await db.$transaction(work,options);}catch(cause){if(["P2034","P2002"].includes((cause as {code?:string}).code||""))throw invalid();throw cause;}}
function key(){const raw=process.env.BAZID_SECURITY_ENCRYPTION_KEY;const bytes=raw?Buffer.from(raw,"base64"):Buffer.alloc(0);if(bytes.length!==32)throw new AppError("CONFIGURATION_REQUIRED","Authenticator setup requires the server security encryption key.",503);return bytes;}
export const totpConfigured = () => {try{key();return true;}catch{return false;}};
function seal(bytes:Uint8Array){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);return [iv,cipher.getAuthTag(),encrypted].map(v=>v.toString("base64url")).join(".");}
function unseal(value:string){const [iv,tag,ciphertext]=value.split(".");if(!iv||!tag||!ciphertext)throw invalid();const decipher=createDecipheriv("aes-256-gcm",key(),Buffer.from(iv,"base64url"));decipher.setAuthTag(Buffer.from(tag,"base64url"));return Buffer.concat([decipher.update(Buffer.from(ciphertext,"base64url")),decipher.final()]);}
const equal=(a:string,b:string)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
async function failureFor(userId:string):Promise<never>{const row=await db.passwordCredential.update({where:{userId},data:{failedAttempts:{increment:1}}});if(row.failedAttempts>=5)await db.passwordCredential.update({where:{userId},data:{lockedUntil:new Date(Date.now()+900000)}});throw invalid();}
async function currentPassword(userId:string,password:string){const credential=await db.passwordCredential.findUnique({where:{userId},include:{user:{select:{status:true}}}});if(!credential||credential.user.status!=="ACTIVE"||credential.lockedUntil&&credential.lockedUntil>new Date())throw invalid();if(!await verifyPassword(credential.passwordHash,password))return failureFor(userId);return credential;}
function proofDigest(passwordHash:string,factor:{id:string;secretCiphertext:string;verifiedAt:Date|null}|null){return sha256Base64Url(passwordHash+(factor?.verifiedAt?":"+factor.id+":"+factor.secretCiphertext+":"+factor.verifiedAt.toISOString():":no-totp"));}
export async function assertCredentialProofCurrent(tx:Prisma.TransactionClient,userId:string,digest:string){const credential=await tx.passwordCredential.findUnique({where:{userId},include:{user:{select:{status:true}}}}),factor=await tx.identityTotp.findUnique({where:{userId}});if(!credential||credential.user.status!=="ACTIVE"||credential.lockedUntil&&credential.lockedUntil>new Date()||!equal(proofDigest(credential.passwordHash,factor),digest))throw invalid();}
export async function consumeTotp(userId:string,code:string,verifiedOnly=true){
 const row=await db.identityTotp.findUnique({where:{userId}});if(!row||(verifiedOnly&&!row.verifiedAt)||!/^\d{6}$/.test(code))return failureFor(userId);
 const secret=unseal(row.secretCiphertext),current=BigInt(Math.floor(Date.now()/30000));let match:bigint|undefined;
 for(const step of [current-1n,current,current+1n])if(step>=0&&equal(totpCode(secret,step),code))match=step;
 if(match===undefined||row.lastUsedStep!==null&&match<=row.lastUsedStep)return failureFor(userId);
 const result=await db.identityTotp.updateMany({where:{id:row.id,secretCiphertext:row.secretCiphertext,lastUsedStep:row.lastUsedStep},data:{lastUsedStep:match,...(!verifiedOnly?{verifiedAt:new Date()}:{} )}});
 if(result.count!==1)throw invalid();return true;
}
export async function requireCredentialProof(userId:string,password:string,code?:string){const credential=await currentPassword(userId,password);const factor=await db.identityTotp.findUnique({where:{userId}});if(factor?.verifiedAt)await consumeTotp(userId,code||"");return proofDigest(credential.passwordHash,factor);}
export async function beginTotp(userId:string,password:string,code?:string){
 const digest=await requireCredentialProof(userId,password,code);
 const secret=randomBytes(20),user=await db.user.findUniqueOrThrow({where:{id:userId}}),encoded=base32(secret);
 const secretCiphertext=seal(secret);await factorTransaction(async tx=>{await assertCredentialProofCurrent(tx,userId,digest);const prior=await tx.identityTotp.findUnique({where:{userId}});if(prior?.verifiedAt)throw new AppError("CONFLICT","Remove the current authenticator before setting up another.",409);await tx.identityTotp.upsert({where:{userId},create:{userId,secretCiphertext},update:{secretCiphertext,lastUsedStep:null,verifiedAt:null,createdAt:new Date()}});},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 return {secret:encoded,uri:"otpauth://totp/Bazaara:"+encodeURIComponent(user.handle||user.id)+"?secret="+encoded+"&issuer=Bazaara&algorithm=SHA1&digits=6&period=30"};
}
export async function confirmTotp(userId:string,code:string){const row=await db.identityTotp.findUnique({where:{userId}});if(!row||row.verifiedAt||Date.now()-row.createdAt.getTime()>600000)throw invalid();await consumeTotp(userId,code,false);await notify(userId,"Authenticator enabled","Authenticator-app verification is required for password sign-in.");return {ok:true};}
export async function removeTotp(userId:string,password:string,code:string){const digest=await requireCredentialProof(userId,password,code);await factorTransaction(async tx=>{await assertCredentialProofCurrent(tx,userId,digest);await tx.identityTotp.deleteMany({where:{userId}});await queueNotificationTx(tx,{userId,category:"SECURITY",title:"Authenticator removed",body:"Authenticator-app verification was removed from your account.",mandatory:true,channels:["EMAIL"]});},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});return {ok:true};}
async function notify(userId:string,title:string,body:string){await factorTransaction(tx=>queueNotificationTx(tx,{userId,category:"SECURITY",title,body,mandatory:true,channels:["EMAIL"]}));}
async function challenge(kind:string,value:string,userId?:string,payload:Prisma.InputJsonObject={}){return db.identitySecurityChallenge.create({data:{kind,userId,challengeHash:sha256Base64Url(value),payload,expiresAt:new Date(Date.now()+300000)}});}
async function take(id:string,kind:string,userId?:string){const row=await db.identitySecurityChallenge.findUnique({where:{id}});if(!row||row.kind!==kind||row.expiresAt<=new Date()||row.consumedAt||userId&&row.userId!==userId)throw invalid();return row;}
export async function registrationOptions(userId:string,password:string,code?:string){
 const credentialDigest=await requireCredentialProof(userId,password,code);const {rpID}=relyingParty();const [user,passkeys]=await Promise.all([db.user.findUniqueOrThrow({where:{id:userId}}),db.identityPasskey.findMany({where:{userId,revokedAt:null}})]);
 const options=await generateRegistrationOptions({rpName:"Bazaara",rpID,userID:Buffer.from(userId),userName:user.handle||userId,userDisplayName:user.displayName||user.handle||"Bazaara account",attestationType:"none",supportedAlgorithmIDs:[-7,-257],authenticatorSelection:{residentKey:"required",userVerification:"required"},excludeCredentials:passkeys.map(p=>({id:p.credentialId}))});
 const record=await challenge("PASSKEY_REGISTER",options.challenge,userId,{credentialDigest});return{challengeId:record.id,options};
}
export async function registerPasskey(userId:string,id:string,response:RegistrationResponseJSON,nickname:string){
 const row=await take(id,"PASSKEY_REGISTER",userId),{rpID,origin}=relyingParty();let result;try{result=await verifyRegistrationResponse({response,expectedChallenge:value=>equal(sha256Base64Url(value),row.challengeHash),expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]});}catch{throw invalid();}
 if(!result.verified)throw invalid();const info=result.registrationInfo;
 await factorTransaction(async tx=>{await assertCredentialProofCurrent(tx,userId,String((row.payload as {credentialDigest?:string}).credentialDigest||""));if((await tx.identitySecurityChallenge.updateMany({where:{id,userId,consumedAt:null,expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}})).count!==1)throw invalid();await tx.identityPasskey.create({data:{userId,credentialId:info.credential.id,publicKey:info.credential.publicKey,counter:BigInt(info.credential.counter),transports:response.response.transports||[],deviceType:info.credentialDeviceType,backedUp:info.credentialBackedUp,nickname:nickname.trim().slice(0,80)||"Passkey"}});await queueNotificationTx(tx,{userId,category:"SECURITY",title:"New passkey added",body:"A passkey was registered for your BazID account.",mandatory:true,channels:["EMAIL"]});},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});return{ok:true};
}
export async function authenticationOptions(){const {rpID}=relyingParty();const options=await generateAuthenticationOptions({rpID,userVerification:"required"});const record=await challenge("PASSKEY_AUTH",options.challenge);return{challengeId:record.id,options};}
export async function authenticatePasskey(id:string,response:AuthenticationResponseJSON,meta:{ipAddress?:string;userAgent?:string}){
 const row=await take(id,"PASSKEY_AUTH"),passkey=await db.identityPasskey.findUnique({where:{credentialId:response.id},include:{user:true}});if(!passkey||passkey.revokedAt||passkey.user.status!=="ACTIVE")throw invalid();
 if(response.response.userHandle&&Buffer.from(response.response.userHandle,"base64url").toString()!==passkey.userId)throw invalid();
 const {rpID,origin}=relyingParty();let result;try{result=await verifyAuthenticationResponse({response,expectedChallenge:value=>equal(sha256Base64Url(value),row.challengeHash),expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,credential:{id:passkey.credentialId,publicKey:passkey.publicKey,counter:Number(passkey.counter)}});}catch{throw invalid();}if(!result.verified)throw invalid();
 return factorTransaction(async tx=>{
  if((await tx.identitySecurityChallenge.updateMany({where:{id,consumedAt:null,expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}})).count!==1)throw invalid();
  if((await tx.identityPasskey.updateMany({where:{id:passkey.id,revokedAt:null,counter:passkey.counter,user:{status:"ACTIVE"}},data:{counter:BigInt(result.authenticationInfo.newCounter),lastUsedAt:new Date(),backedUp:result.authenticationInfo.credentialBackedUp}})).count!==1)throw invalid();
  const session=await createSession(passkey.userId,meta,tx);await queueNotificationTx(tx,{userId:passkey.userId,category:"SECURITY",title:"Passkey sign-in",body:"A passkey signed in to your BazID account. Review your sessions if this was not you.",mandatory:true,channels:["EMAIL"]});return{...session,user:passkey.user};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function removePasskey(userId:string,id:string,password:string,code?:string){const digest=await requireCredentialProof(userId,password,code);await factorTransaction(async tx=>{await assertCredentialProofCurrent(tx,userId,digest);if((await tx.identityPasskey.updateMany({where:{id,userId,revokedAt:null},data:{revokedAt:new Date()}})).count!==1)throw new AppError("NOT_FOUND","Passkey not found.",404);await queueNotificationTx(tx,{userId,category:"SECURITY",title:"Passkey removed",body:"A passkey was removed from your account.",mandatory:true,channels:["EMAIL"]});},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});return{ok:true};}
