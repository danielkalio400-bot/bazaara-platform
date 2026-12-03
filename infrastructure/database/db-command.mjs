import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const commands={validate:['validate'],generate:['generate'],status:['migrate','status'],deploy:['migrate','deploy'],dev:['migrate','dev'],studio:['studio']};
const [command,...extra]=process.argv.slice(2);
if(!commands[command])throw Error('Use validate, generate, status, deploy, dev or studio.');
// Match platform-api/src/config.ts: caller environment takes precedence, then
// the repository .env. Never change database merely because npm changed CWD.
const rootEnvironment=join(root,'.env');
if(existsSync(rootEnvironment))process.loadEnvFile(rootEnvironment);
let target;
try{target=new URL(process.env.DATABASE_URL||'');if(!['postgres:','postgresql:'].includes(target.protocol))throw Error();}catch{throw Error('Configure DATABASE_URL in the repository .env or this terminal. No database command was executed.');}
const hostname=target.hostname,port=target.port||'5432',database=decodeURIComponent(target.pathname.slice(1));
console.log(`BazID database target: ${hostname}:${port}/${database} (same environment precedence as Platform API; credentials omitted).`);
if(extra.includes('--target-only'))process.exit(0);
const cli=join(root,'node_modules/prisma/build/index.js');
if(!existsSync(cli))throw Error('Install repository dependencies before running Prisma.');
const result=spawnSync(process.execPath,[cli,...commands[command],'--config',join(root,'packages/db/prisma.config.ts'),...extra],{cwd:root,env:process.env,stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
