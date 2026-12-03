import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPrismaClient} from '../../packages/db/src/client.ts';
const root=fileURLToPath(new URL('../../',import.meta.url));
if(existsSync(root+'.env'))process.loadEnvFile(root+'.env');
if(!process.env.DATABASE_URL)throw Error('Configure DATABASE_URL before migrating Drive.');
const names=['20261025010000_drive_2_master_rules','20261026010000_drive_provider_integration','20261030010000_drive_launch_ui','20261101010000_drive_cancellation'];
const db=createPrismaClient();
try{for(const name of names){
const sql=readFileSync(root+'packages/db/prisma/migrations/'+name+'/migration.sql','utf8');
const checksum=createHash('sha256').update(sql).digest('hex');
 const message=await db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "_prisma_migrations" ("id" VARCHAR(36) PRIMARY KEY NOT NULL,"checksum" VARCHAR(64) NOT NULL,"finished_at" TIMESTAMPTZ,"migration_name" VARCHAR(255) NOT NULL,"logs" TEXT,"rolled_back_at" TIMESTAMPTZ,"started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),"applied_steps_count" INTEGER NOT NULL DEFAULT 0)');
  await tx.$executeRawUnsafe('LOCK TABLE "_prisma_migrations" IN EXCLUSIVE MODE');
  const records=await tx.$queryRaw`SELECT checksum,finished_at,rolled_back_at FROM "_prisma_migrations" WHERE migration_name=${name}`;
  const applied=records.find(row=>row.finished_at&&!row.rolled_back_at);
  if(applied){if(applied.checksum!==checksum)throw Error('Drive migration checksum differs from the applied migration.');return 'Drive migration already applied.'}
  if(records.some(row=>!row.rolled_back_at))throw Error('An unresolved Drive migration exists; review it before retrying.');
  const running=await tx.$queryRawUnsafe('SELECT id FROM "DriveRide" WHERE status IN (\'RIDER_VERIFIED\',\'IN_PROGRESS\') LIMIT 1');
  if(name===names[0]&&running.length)throw Error('Finish active legacy trips using the previous version before migrating. No changes were committed.');
  for(const statement of sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean))await tx.$executeRawUnsafe(statement);
  await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},now(),1)`;
  return 'Drive migration applied and recorded. Other pending app migrations were left unchanged.';
 },{timeout:60000});
 console.log(name+": "+message);
}}finally{await db.$disconnect()}
