import { randomBytes } from "node:crypto";
import { db,Prisma } from "@bazaara/db";
import { sha256Base64Url,hashPassword,verifyPassword } from "@bazaara/security";
import { AppError } from "../errors.js";
import { requireCredentialProof,assertCredentialProofCurrent } from "./security-factors.js";
import { resolveIdentifier } from "./service.js";
import { normalizeRecoveryCode } from "./recovery-service.js";
import { passwordPolicyError } from "./password-policy.js";
import { queueNotificationTx } from "../notifications/service.js";
import { validateDevicePublicKey,verifyDeviceSignature } from "./factor-crypto.js";
const invalid=()=>new AppError("INVALID_GRANT","Recovery proof is invalid, expired or already used.",400);
async function recoveryTransaction<T>(work:(tx:Prisma.TransactionClient)=>Promise<T>,options?:{isolationLevel:Prisma.TransactionIsolationLevel}){try{return await db.$transaction(work,options);}catch(cause){if(["P2034","P2002"].includes((cause as {code?:string}).code||""))throw invalid();throw cause;}}
export function validDeviceKey(value:unknown):JsonWebKey{
 try{return validateDevicePublicKey(value);}catch{throw invalid();}
}
export async function deviceOptions(userId:string,password:string,totpCode?:string){const credentialDigest=await requireCredentialProof(userId,password,totpCode);const value="bazid-device-register:"+randomBytes(32).toString("base64url");const row=await db.identitySecurityChallenge.create({data:{userId,kind:"DEVICE_REGISTER",challengeHash:sha256Base64Url(value),payload:{credentialDigest},expiresAt:new Date(Date.now()+300000)}});return{challengeId:row.id,value};}
export async function registerDevice(userId:string,input:{challengeId:string;value:string;signature:string;publicKey:unknown;nickname:string}){
 const row=await db.identitySecurityChallenge.findUnique({where:{id:input.challengeId}});if(!row||row.userId!==userId||row.kind!=="DEVICE_REGISTER"||row.consumedAt||row.expiresAt<=new Date()||sha256Base64Url(input.value)!==row.challengeHash||!verifyDeviceSignature(input.publicKey,input.value,input.signature))throw invalid();
 const publicKey=validDeviceKey(input.publicKey),keyId=sha256Base64Url(JSON.stringify(publicKey));
 return recoveryTransaction(async tx=>{await assertCredentialProofCurrent(tx,userId,String((row.payload as {credentialDigest?:string}).credentialDigest||""));if((await tx.identitySecurityChallenge.updateMany({where:{id:row.id,userId,consumedAt:null,expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}})).count!==1)throw invalid();const device=await tx.identityTrustedDevice.create({data:{userId,keyId,publicKey:publicKey as Prisma.InputJsonObject,nickname:input.nickname.trim().slice(0,80)||"Trusted browser"}});await queueNotificationTx(tx,{userId,category:"SECURITY",title:"Trusted recovery device added",body:"A browser registered a cryptographic recovery key. A browser session alone cannot approve recovery.",mandatory:true,channels:["EMAIL"]});return{device:{id:device.id,nickname:device.nickname,keyId}};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function revokeDevice(userId:string,id:string,password:string,totpCode?:string){const digest=await requireCredentialProof(userId,password,totpCode);await recoveryTransaction(async tx=>{await assertCredentialProofCurrent(tx,userId,digest);if((await tx.identityTrustedDevice.updateMany({where:{id,userId,revokedAt:null},data:{revokedAt:new Date()}})).count!==1)throw new AppError("NOT_FOUND","Device not found.",404);await tx.identityRecoveryRequest.updateMany({where:{userId,status:"approved",payload:{path:["approvedDeviceId"],equals:id}},data:{status:"cancelled"}});await queueNotificationTx(tx,{userId,category:"SECURITY",title:"Trusted device revoked",body:"A registered recovery device was revoked. It and its outstanding approvals can no longer authorize account recovery.",mandatory:true,channels:["EMAIL"]});},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});return{ok:true};}
export async function beginRecovery(identifier:string){
 const user=await resolveIdentifier(identifier),statusToken=randomBytes(32).toString("base64url"),nonce="bazid-recovery:"+randomBytes(32).toString("base64url");const active=user?.status==="ACTIVE"?user:undefined;
 const devices=active?await db.identityTrustedDevice.count({where:{userId:active.id,revokedAt:null}}):0;
 const request=await db.identityRecoveryRequest.create({data:{userId:active?.id,status:devices?"trusted_device_pending":"challenge_pending",referenceHash:sha256Base64Url(statusToken),proofHash:sha256Base64Url(nonce),expiresAt:new Date(Date.now()+7*86400000),payload:{nonce}}});
 if(active)await recoveryTransaction(tx=>queueNotificationTx(tx,{userId:active.id,category:"SECURITY",title:"Account recovery requested",body:"A recovery request was created. Approve only requests you recognize using a registered trusted device. No password was changed.",mandatory:true,channels:["EMAIL"]}));
 // The same initial response avoids revealing whether an account has methods.
 return{requestId:request.id,statusToken,state:"challenge_pending",message:"Use an existing recovery code, or approve from a previously registered trusted device."};
}
async function requestFor(id:string,token:string){const row=await db.identityRecoveryRequest.findUnique({where:{id}});if(!row||sha256Base64Url(token)!==row.referenceHash||row.expiresAt<=new Date()||["cancelled","completed","expired","denied"].includes(row.status)||row.attempts>=10)throw invalid();return row;}
export async function recoveryStatus(id:string,token:string){
 const row=await db.identityRecoveryRequest.findUnique({where:{id}});if(!row||sha256Base64Url(token)!==row.referenceHash)throw invalid();
 let status=row.status;
 if(row.expiresAt<=new Date()&&!["completed","denied","cancelled"].includes(status)){await db.identityRecoveryRequest.updateMany({where:{id,status:{notIn:["completed","denied","cancelled"]}},data:{status:"expired"}});status="expired";}
 return{requestId:row.id,state:status==="trusted_device_pending"?"challenge_pending":status,eligibleAt:row.eligibleAt,message:status==="waiting_period"?"The waiting period does not authorize a reset. Verified proof or a controlled recovery provider is still required.":undefined};
}
export async function recoveryProof(id:string,token:string,input:{method:string;recoveryCode?:string;deviceId?:string;signature?:string}){
 const row=await requestFor(id,token);
 if(input.method==="delayed"){const result=await db.identityRecoveryRequest.updateMany({where:{id,status:{in:["requested","challenge_pending","trusted_device_pending","additional_proof_required"]}},data:{status:"waiting_period",eligibleAt:new Date(Date.now()+48*3600000)}});if(!result.count)throw invalid();return{state:"waiting_period",message:"Waiting alone is insufficient. An independently verified recovery method or configured support process is still required."};}
 const approved=await recoveryTransaction(async tx=>{
  const current=await tx.identityRecoveryRequest.findUnique({where:{id}});if(!current||!["requested","challenge_pending","trusted_device_pending","additional_proof_required","waiting_period"].includes(current.status)||current.attempts>=10||current.expiresAt<=new Date())throw invalid();
  let valid=false;
  if(row.userId&&input.method==="code"){const hash=sha256Base64Url(normalizeRecoveryCode(input.recoveryCode||""));const result=await tx.identityRecoveryCode.updateMany({where:{userId:row.userId,codeHash:hash,usedAt:null,user:{status:"ACTIVE"}},data:{usedAt:new Date()}});valid=result.count===1;}
  if(row.userId&&input.method==="device"&&input.deviceId){const device=await tx.identityTrustedDevice.findFirst({where:{id:input.deviceId,userId:row.userId,revokedAt:null,user:{status:"ACTIVE"}}}),nonce=(row.payload as {nonce?:string}).nonce;if(device&&nonce&&row.proofHash===sha256Base64Url(nonce)&&verifyDeviceSignature(device.publicKey,nonce,input.signature||"")){valid=true;await tx.identityTrustedDevice.update({where:{id:device.id},data:{lastUsedAt:new Date()}});}}
  await tx.identityRecoveryRequest.update({where:{id},data:{attempts:{increment:1},...(valid?{status:"approved",approvedAt:new Date(),...(input.method==="device"?{payload:{...(row.payload as Prisma.InputJsonObject),approvedDeviceId:input.deviceId!}}:{})}:current.attempts>=9?{status:"denied"}:{})}});return valid;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});if(!approved)throw invalid();return{state:"approved"};
}
const approvableStates=["challenge_pending","trusted_device_pending","additional_proof_required","waiting_period"];
export async function pendingRecovery(userId:string){const rows=await db.identityRecoveryRequest.findMany({where:{userId,status:{in:approvableStates},attempts:{lt:10},expiresAt:{gt:new Date()}},select:{id:true,payload:true,createdAt:true,expiresAt:true}});return rows.map(row=>({id:row.id,nonce:(row.payload as {nonce:string}).nonce,createdAt:row.createdAt,expiresAt:row.expiresAt}));}
export async function approveDeviceRequest(userId:string,id:string,deviceId:string,signature:string,allow:boolean){
 return recoveryTransaction(async tx=>{
  const row=await tx.identityRecoveryRequest.findFirst({where:{id,userId,status:{in:approvableStates},attempts:{lt:10},expiresAt:{gt:new Date()}}}),device=await tx.identityTrustedDevice.findFirst({where:{id:deviceId,userId,revokedAt:null}});const nonce=(row?.payload as {nonce?:string}|undefined)?.nonce;
  if(!row||!device||!nonce||row.proofHash!==sha256Base64Url(nonce)||!verifyDeviceSignature(device.publicKey,nonce+(allow?":allow":":deny"),signature))throw invalid();
  if((await tx.identityTrustedDevice.updateMany({where:{id:device.id,userId,revokedAt:null,user:{status:"ACTIVE"}},data:{lastUsedAt:new Date()}})).count!==1)throw invalid();
  if((await tx.identityRecoveryRequest.updateMany({where:{id,userId,status:{in:approvableStates},attempts:{lt:10},expiresAt:{gt:new Date()}},data:{status:allow?"approved":"denied",approvedAt:allow?new Date():null,payload:{...(row.payload as Prisma.InputJsonObject),approvedDeviceId:device.id}}})).count!==1)throw invalid();
  await queueNotificationTx(tx,{userId,category:"SECURITY",title:allow?"Recovery approved":"Recovery denied",body:allow?"A registered device approved your account recovery. The requesting browser may now reset the credential.":"A registered device denied account recovery.",mandatory:true,channels:["EMAIL"]});
  return{ok:true};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function resetRecovery(id:string,token:string,newPassword:string){
 const row=await requestFor(id,token);if(row.status!=="approved"||!row.userId)throw invalid();const user=await db.user.findUniqueOrThrow({where:{id:row.userId},include:{emails:true,passwordCredential:true}});const error=passwordPolicyError(newPassword,[user.handle||"",user.firstName||"",user.lastName||"",...user.emails.map(e=>e.email)]);if(error)throw new AppError("VALIDATION_ERROR",error,400);if(user.passwordCredential&&await verifyPassword(user.passwordCredential.passwordHash,newPassword))throw new AppError("VALIDATION_ERROR","Choose a new password that differs from the previous password.",400);const hash=await hashPassword(newPassword);
 await recoveryTransaction(async tx=>{
  if((await tx.identityRecoveryRequest.updateMany({where:{id,status:"approved",expiresAt:{gt:new Date()},user:{status:"ACTIVE"}},data:{status:"completed",completedAt:new Date()}})).count!==1)throw invalid();
  await tx.passwordCredential.upsert({where:{userId:user.id},create:{userId:user.id,passwordHash:hash},update:{passwordHash:hash,passwordChangedAt:new Date(),failedAttempts:0,lockedUntil:null}});
  await tx.session.updateMany({where:{userId:user.id,status:"ACTIVE"},data:{status:"REVOKED",revokedAt:new Date()}});
  await tx.nativeSession.updateMany({where:{userId:user.id,status:"ACTIVE"},data:{status:"REVOKED",revokedAt:new Date()}});
  await tx.nativeAuthorizationCode.updateMany({where:{userId:user.id,consumedAt:null},data:{consumedAt:new Date()}});
  await tx.identityRecoveryCode.updateMany({where:{userId:user.id,usedAt:null},data:{usedAt:new Date()}});
  await tx.identitySecurityChallenge.updateMany({where:{userId:user.id,consumedAt:null},data:{consumedAt:new Date()}});
  await tx.identityRecoveryRequest.updateMany({where:{userId:user.id,status:{notIn:["completed","denied","cancelled"]}},data:{status:"cancelled"}});
  await tx.identityTrustedDevice.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:new Date()}});
  await tx.identityPasskey.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:new Date()}});
  await tx.identityTotp.deleteMany({where:{userId:user.id}});
  await tx.auditLog.create({data:{actorUserId:user.id,action:"bazid.recovery.completed",resourceType:"IdentityRecoveryRequest",resourceId:id}});
  await queueNotificationTx(tx,{userId:user.id,category:"SECURITY",title:"BazID recovered",body:"Recovery reset your password, revoked previous sessions and security methods. Sign in and enroll new protections.",mandatory:true,channels:["EMAIL"]});
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});return{ok:true,state:"completed"};
}
export async function cancelRecovery(id:string,token:string){await requestFor(id,token);await db.identityRecoveryRequest.updateMany({where:{id,status:{not:"completed"}},data:{status:"cancelled"}});return{ok:true};}
