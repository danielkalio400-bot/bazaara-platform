import '../config.js';
import { db } from '@bazaara/db';
async function main(){
 const url=new URL(process.env.DATABASE_URL??'');
 if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!['postgres:','postgresql:'].includes(url.protocol)||process.env.NODE_ENV==='production'||process.env.MONNIFY_ENVIRONMENT!=='sandbox'||process.env.DRIVE_MONNIFY_SANDBOX_ENABLED!=='true')throw Error('Setup requires explicit sandbox mode and a loopback PostgreSQL database.');
 await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "DriveSubscriptionSandboxPayment" (id TEXT PRIMARY KEY,"userId" TEXT NOT NULL,"requestKey" TEXT NOT NULL,plan TEXT NOT NULL,period TEXT NOT NULL,"amountMinor" BIGINT NOT NULL CHECK ("amountMinor">0),currency TEXT NOT NULL,"commissionBps" INTEGER NOT NULL,method TEXT NOT NULL,status TEXT NOT NULL,"providerReference" TEXT UNIQUE,"checkoutUrl" TEXT,"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE ("userId","requestKey"))`);
 console.log('Sandbox subscription payment table ready. No existing table was reset.');
}
main().catch(e=>{console.error('Setup failed:',e instanceof Error?e.message:'Unknown error');process.exitCode=1;}).finally(()=>db.$disconnect());
