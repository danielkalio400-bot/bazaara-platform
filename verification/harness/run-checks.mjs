import EmbeddedPostgres from 'embedded-postgres';
import {spawn} from 'node:child_process';
import {createWriteStream} from 'node:fs';
const root=process.env.BAZAARA_SOURCE_ROOT;if(!root)throw Error('Set BAZAARA_SOURCE_ROOT to your isolated source copy.');
const pg=new EmbeddedPostgres({databaseDir:'/tmp/bazaara-drive-test-'+Date.now(),port:55434,user:'postgres',password:'test-local',persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-c','unix_socket_directories='],onLog:()=>{},onError:console.error});
async function run(args,name,env){
 const log=createWriteStream('/tmp/bz-'+name+'.log');
 const status=await new Promise(resolve=>{const child=spawn(args[0],args.slice(1),{cwd:root,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});child.stdout.pipe(log);child.stderr.pipe(log);child.on('error',()=>resolve(127));child.on('exit',resolve)});
 log.end();console.log(name,status);return status;
}
await pg.initialise();await pg.start();
try {
 const client=pg.getPgClient('postgres','127.0.0.1');await client.connect();
 for(const [name,file] of [['launch','scripts/tests/drive-launch.integration.test.mjs'],['finance','scripts/tests/drive-2.0.integration.test.mjs'],['cancellation','scripts/tests/drive-cancellation.integration.test.mjs'],['onboarding','scripts/tests/drive-onboarding-vault.integration.test.mjs'],['providers','scripts/tests/drive-providers.integration.test.mjs'],['campaigns','scripts/tests/drive-campaigns.integration.test.mjs'],['costumes','scripts/tests/drive-costumes.integration.test.mjs'],['seasonal','scripts/tests/drive-seasonal.integration.test.mjs'],['website','scripts/tests/drive-website.integration.test.mjs']]){
  const db='drive_test_'+({launch:'ab00',finance:'ab11',cancellation:'ab22',onboarding:'ab33',providers:'ab44',campaigns:'aaee',costumes:'aabb',seasonal:'aacc',website:'aadd'}[name]);
  await client.query('CREATE DATABASE '+db);
  const url='postgresql://postgres:test-local@127.0.0.1:55434/'+db+'?sslmode=disable';
  const env={DATABASE_URL:url,DRIVE_TEST_DATABASE_URL:url,REGION:'NG',NODE_ENV:'test'};
  if(await run(['node_modules/.bin/prisma','db','push','--schema','packages/db/prisma/schema.prisma','--skip-generate'],name+'-schema',env)===0) {
   const fixture=pg.getPgClient(db,'127.0.0.1');await fixture.connect();
   if(name==='campaigns'){await fixture.query('DROP TABLE "DriveCampaignDelivery", "DriveCampaign"');const {readFile}=await import('node:fs/promises');await fixture.query(await readFile(root+'/packages/db/prisma/migrations/20261114183000_drive_campaigns/migration.sql','utf8'));}
   if(name==='website')await fixture.query('DROP TABLE "DriveWebsiteRevision"');
   if(name==='costumes'){
    await fixture.query('DROP TABLE "DriveCostumeBooking", "DriveCostumeStock", "DriveCostumeSlot", "DriveCostumePackage", "DriveCostumeCentre"');
    const {readFile}=await import('node:fs/promises');
    await fixture.query(await readFile(root+'/packages/db/prisma/migrations/20261114180000_drive_costume_centres/migration.sql','utf8'));
    await fixture.query(await readFile(root+'/packages/db/prisma/migrations/20261114184500_drive_costume_terms/migration.sql','utf8')); 
   }
   await fixture.end();
   await run(['node','--import','tsx','--test',file],name+'-integration',env);
  }
 }
 await client.end();
}finally{await pg.stop()}
