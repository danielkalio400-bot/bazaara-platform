import { randomUUID } from 'node:crypto';
import { db, Prisma } from '@bazaara/db';
import { postJournal } from '@bazaara/ledger';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { paymentProvider } from '../payments/registry.js';
import { compareProviderCapture } from '../payments/provider.js';
import { driverPlanCatalogue, driverPlanQuote, driverPlanSelection } from './program-policy.js';
import { walletAccount } from './wallet-ledger.js';

// Local sandbox only. No live Monnify subscription traffic is enabled by this patch.
export function sandboxDriverCheckout() {
 try { const database=new URL(process.env.DATABASE_URL??''); return ['localhost','127.0.0.1','[::1]'].includes(database.hostname) && process.env.DRIVE_MONNIFY_SANDBOX_ENABLED === 'true' && env.NODE_ENV !== 'production' && env.MONNIFY_ENVIRONMENT === 'sandbox'; } catch { return false; }
}
function guard(){if(!sandboxDriverCheckout())throw new AppError('FORBIDDEN','Direct subscription checkout is restricted to the local sandbox.',403);}
const blocked = ['INITIALIZING','INIT_REVIEW','PENDING','REVIEW_REQUIRED'];
type Method = 'MONNIFY_CARD'|'MONNIFY_BANK';
type Quote = ReturnType<typeof driverPlanQuote>;
type Intent = {id:string;userId:string;requestKey:string;plan:string;period:string;amountMinor:bigint;currency:string;commissionBps:number;method:Method;status:string;providerReference:string|null;checkoutUrl:string|null;updatedAt:Date};
function view(row:Intent){return {id:row.id,plan:row.plan,period:row.period,amountMinor:Number(row.amountMinor),currency:row.currency,commissionBps:row.commissionBps,method:row.method,status:row.status,providerReference:row.providerReference,checkoutUrl:row.status==='PENDING'?row.checkoutUrl:null,updatedAt:row.updatedAt.toISOString()};}
async function lock(tx:Prisma.TransactionClient,userId:string){await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${'drive-subscription:'+userId}))::text AS locked`;}
async function byId(tx:Prisma.TransactionClient,id:string){return (await tx.$queryRaw<Intent[]>`SELECT * FROM "DriveSubscriptionSandboxPayment" WHERE id=${id}`)[0];}
async function pending(tx:Prisma.TransactionClient,userId:string){return (await tx.$queryRaw<Intent[]>`SELECT * FROM "DriveSubscriptionSandboxPayment" WHERE "userId"=${userId} AND status IN (${Prisma.join(blocked)}) ORDER BY "updatedAt" DESC LIMIT 1`)[0];}
export async function blockWalletDuringExternalCheckout(tx:Prisma.TransactionClient,userId:string){if(!sandboxDriverCheckout())return;await lock(tx,userId);if(await pending(tx,userId))throw new AppError('CONFLICT','A direct subscription payment is awaiting verification or review.',409);}
export async function latestDriverPayment(userId:string){guard();const row=(await db.$queryRaw<Intent[]>`SELECT * FROM "DriveSubscriptionSandboxPayment" WHERE "userId"=${userId} ORDER BY "updatedAt" DESC LIMIT 1`)[0];return {payment:row?view(row):null};}
export async function createDriverPayment(userId:string,requestKey:string,quote:Quote,method:Method){
 guard();if(!driverPlanCatalogue.purchaseEnabled)throw new AppError('CONFLICT','Driver purchases are unavailable.',409);
 const provider=paymentProvider('MONNIFY');if(!provider?.reconcile)throw new AppError('PROVIDER_UNAVAILABLE','Monnify is unavailable.',503);
 const email=await db.userEmail.findFirst({where:{userId,isPrimary:true,verifiedAt:{not:null}},select:{email:true}});
 if(!email)throw new AppError('CONFLICT','A verified primary BazID email is required.',409);
 const result=await db.$transaction(async tx=>{
  await lock(tx,userId);
  const existing=(await tx.$queryRaw<Intent[]>`SELECT * FROM "DriveSubscriptionSandboxPayment" WHERE "userId"=${userId} AND "requestKey"=${requestKey}`)[0];
  if(existing){if(existing.plan!==quote.plan||existing.period!==quote.period||existing.method!==method||existing.amountMinor!==BigInt(quote.priceMinor))throw new AppError('CONFLICT','This payment key was used for different terms.',409);return {row:existing,created:false};}
  if(await pending(tx,userId))throw new AppError('CONFLICT','Verify or resolve your previous payment before starting another.',409);
  const profile=await tx.driveDriverProfile.findUnique({where:{userId}});
  if(profile?.approvalStatus!=='APPROVED')throw new AppError('FORBIDDEN','Driver approval is required.',403);
  const old=await tx.drivePlusSubscription.findUnique({where:{userId}});
  if(old&&old.endsAt>new Date())throw new AppError('CONFLICT','You already have an active plan.',409);
  const age=Date.now()-Date.parse(quote.startsAt);if(age<0||age>120000)throw new AppError('CONFLICT','This quote expired. Request a new quote.',409);
  const id=randomUUID();
  const rows=await tx.$queryRaw<Intent[]>`INSERT INTO "DriveSubscriptionSandboxPayment" (id,"userId","requestKey",plan,period,"amountMinor",currency,"commissionBps",method,status) VALUES (${id},${userId},${requestKey},${quote.plan},${quote.period},${BigInt(quote.priceMinor)},${quote.currency},${quote.commissionBps},${method},'INITIALIZING') RETURNING *`;
  return {row:rows[0]!,created:true};
 });
 const row=result.row;
 if(!result.created)return {payment:view(row)};
 try{
  const checkout=await provider.createPayment({paymentIntentId:'drive-subscription-sandbox:'+row.id,idempotencyKey:requestKey,amountMinor:Number(row.amountMinor),currency:row.currency,paymentMethod:method,customerEmail:email.email,callbackUrl:'http://localhost:3057/'});
  if(!checkout.checkoutUrl||!checkout.providerReference)throw Error('No checkout reference');
  const rows=await db.$queryRaw<Intent[]>`UPDATE "DriveSubscriptionSandboxPayment" SET status='PENDING',"providerReference"=${checkout.providerReference},"checkoutUrl"=${checkout.checkoutUrl},"updatedAt"=NOW() WHERE id=${row.id} RETURNING *`;
  return {payment:view(rows[0]!)};
 }catch{
  // An interrupted request may have created a provider transaction. Do not blindly retry.
  await db.$executeRaw`UPDATE "DriveSubscriptionSandboxPayment" SET status='INIT_REVIEW',"updatedAt"=NOW() WHERE id=${row.id} AND status='INITIALIZING'`;
  throw new AppError('PROVIDER_UNAVAILABLE','Checkout initialization is uncertain. Contact support before retrying.',503);
 }
}
export async function reconcileDriverPayment(userId:string,id:string){
 guard();const initial=await byId(db,id);
 if(!initial||initial.userId!==userId)throw new AppError('NOT_FOUND','Subscription payment not found.',404);
 if(initial.status==='ACTIVATED')return {payment:view(initial)};
 if(!initial.providerReference)throw new AppError('CONFLICT','Payment initialization requires review.',409);
 const provider=paymentProvider('MONNIFY');if(!provider?.reconcile)throw new AppError('PROVIDER_UNAVAILABLE','Monnify is unavailable.',503);
 const verified=await provider.reconcile(initial.providerReference);
 if(verified.providerReference!==initial.providerReference)throw new AppError('CONFLICT','Payment reference mismatch.',409);
 return db.$transaction(async tx=>{
  await lock(tx,userId);const row=await byId(tx,id);if(!row||row.userId!==userId)throw new AppError('NOT_FOUND','Subscription payment not found.',404);
  if(row.status==='ACTIVATED')return {payment:view(row)};
  async function status(value:string){const rows=await tx.$queryRaw<Intent[]>`UPDATE "DriveSubscriptionSandboxPayment" SET status=${value},"updatedAt"=NOW() WHERE id=${id} RETURNING *`;return {payment:view(rows[0]!)};}
  if(verified.status==='FAILED')return status(row.status==='REVIEW_REQUIRED'?'REVIEW_REQUIRED':'FAILED');
  if(verified.status!=='CAPTURED')return {payment:view(row)};
  const comparison=compareProviderCapture({expectedAmountMinor:Number(row.amountMinor),expectedCurrency:row.currency,reportedAmountMinor:verified.amountMinor,reportedCurrency:verified.currency});
  if(!comparison.matches)return status('REVIEW_REQUIRED');
  const profile=await tx.driveDriverProfile.findUnique({where:{userId}}),old=await tx.drivePlusSubscription.findUnique({where:{userId}});
  if(profile?.approvalStatus!=='APPROVED'||(old&&old.endsAt>new Date()))return status('REVIEW_REQUIRED');
  const selection=driverPlanSelection.parse({plan:row.plan,period:row.period});
  const now=new Date(),quote=driverPlanQuote(selection,now);
  // Honour the paid price and commission snapshot, not a later catalogue price.
  const clearing=await tx.ledgerAccount.upsert({where:{code:'monnify:drive-subscription-sandbox-clearing:'+row.currency},update:{},create:{code:'monnify:drive-subscription-sandbox-clearing:'+row.currency,currency:row.currency,kind:'PAYMENT_CLEARING_ASSET'}});
  const destination=await walletAccount(tx,'system:drive-subscriptions',row.currency);
  await postJournal(tx,{reference:'drive-subscription-monnify-sandbox:'+id,kind:'DRIVE_PLUS_SUBSCRIPTION',currency:row.currency,description:'Sandbox Monnify driver subscription',lines:[{accountId:clearing.id,direction:'DEBIT',amountMinor:row.amountMinor},{accountId:destination.account.id,direction:'CREDIT',amountMinor:row.amountMinor}]});
  const data={startsAt:now,endsAt:new Date(quote.endsAt),priceMinor:row.amountMinor,currency:row.currency,plan:selection.plan,period:selection.period,commissionBps:row.commissionBps,autoRenew:false};
  await tx.drivePlusSubscription.upsert({where:{userId},create:{userId,...data},update:data});
  return status('ACTIVATED');
 });
}
export async function reconcileDriverPaymentWebhook(reference:string){
 if(!sandboxDriverCheckout())return false;
 const row=(await db.$queryRaw<Intent[]>`SELECT * FROM "DriveSubscriptionSandboxPayment" WHERE "providerReference"=${reference}`)[0];
 if(!row)return false;await reconcileDriverPayment(row.userId,row.id);return true;
}
export async function listDriverSandboxPayments(){guard();const rows=await db.$queryRaw<Intent[]>`SELECT * FROM "DriveSubscriptionSandboxPayment" ORDER BY "updatedAt" DESC LIMIT 60`;return {payments:rows.map(view)};}
export async function adminReconcileDriverPayment(id:string){guard();const row=await byId(db,id);if(!row)throw new AppError('NOT_FOUND','Subscription payment not found.',404);return reconcileDriverPayment(row.userId,id);}
