import EmbeddedPostgres from 'embedded-postgres';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const root=process.env.BAZAARA_SOURCE_ROOT;if(!root)throw Error('Set BAZAARA_SOURCE_ROOT.');
const logs=path.join(root,'verification/logs');
await mkdir(logs,{recursive:true});
const pg=new EmbeddedPostgres({databaseDir:'/tmp/bazaara-pg-extension-'+Date.now(),port:55434,user:'postgres',password:'test-local',persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-c','unix_socket_directories='],onLog:()=>{},onError:()=>{}});
async function run(args,name,env){let output='';const status=await new Promise(resolve=>{const c=spawn(args[0],args.slice(1),{cwd:root,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});c.stdout.on('data',b=>output+=b);c.stderr.on('data',b=>output+=b);c.on('error',()=>resolve(127));c.on('exit',resolve);});await writeFile(path.join(logs,name+'.log'),output);console.log(name,status);return status;}
await pg.initialise();await pg.start();
try{
 const admin=pg.getPgClient('postgres','127.0.0.1');await admin.connect();await admin.query('CREATE DATABASE drive_test_eebb');
 const url='postgresql://postgres:test-local@127.0.0.1:55434/drive_test_eebb?sslmode=disable',env={DATABASE_URL:url,DRIVE_TEST_DATABASE_URL:url,NODE_ENV:'test',REGION:'NG'};
 if(await run(['node_modules/.bin/prisma','db','push','--schema','packages/db/prisma/schema.prisma','--skip-generate'],'extension-schema',env))throw Error('Schema failed');
 const client=pg.getPgClient('drive_test_eebb','127.0.0.1');await client.connect();
 await client.query('DROP TABLE "DriveSeasonalAudio", "DriveCampaignInteraction", "DriveSeasonalControl"');
 for(const file of ['20261114210000_drive_seasonal_audio','20261114211500_drive_campaign_interactions','20261115001000_drive_seasonal_control'])await client.query(await readFile(root+'/packages/db/prisma/migrations/'+file+'/migration.sql','utf8'));
 await client.end();await admin.end();
 if(await run(['node','--import','tsx','--test','scripts/tests/drive-seasonal-extensions.integration.test.mjs'],'extensions-integration',env))throw Error('Extensions failed');
}finally{await pg.stop();}
