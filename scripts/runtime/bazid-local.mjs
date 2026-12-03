/** Local BazID launch/readiness. Never creates accounts, rewrites .env or migrates a database. */
import {existsSync,readFileSync,lstatSync} from 'node:fs';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
const defaultRoot=fileURLToPath(new URL('../..',import.meta.url));
function environment(root,relative){
 const file=path.join(root,relative);if(!existsSync(file))return {};
 if(lstatSync(file).isSymbolicLink()||lstatSync(file).size>262144)throw Error('Unsupported environment file at '+relative+'. It was not changed.');
 try{return parseEnv(readFileSync(file,'utf8'));}catch{throw Error('Could not read '+relative+'. Existing configuration was kept.');}
}
export function identityOrigin(raw='http://127.0.0.1:4000'){
 let url;try{url=new URL(raw);}catch{throw Error('Invalid configured BazID API origin. Existing configuration was kept.');}
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.protocol!=='https:'&&!(url.protocol==='http:'&&local))throw Error('BazID API must be a bare HTTPS origin or local HTTP origin. Existing configuration was kept.');
 // HTTP loopback aliases refer to this machine; HTTPS hostnames remain intact for certificate checks.
 if(url.protocol==='http:'&&local)url.hostname='127.0.0.1';
 return url.origin;
}
export function bazIdPlan(root=defaultRoot,inherited=process.env){
 const rootEnv={...environment(root,'.env'),...inherited},autoEnv={...environment(root,'services/auto-api/.env'),...inherited};
 const origin=identityOrigin(autoEnv.PLATFORM_API_ORIGIN||'http://127.0.0.1:4000'),url=new URL(origin),local=url.protocol==='http:'&&url.hostname==='127.0.0.1';
 let database=null;
 if(rootEnv.DATABASE_URL){
  let target;try{target=new URL(rootEnv.DATABASE_URL);if(!['postgres:','postgresql:'].includes(target.protocol))throw Error();}catch{throw Error('Configure a PostgreSQL DATABASE_URL in the project .env or terminal. No database was changed.');}
  const localDB=['localhost','127.0.0.1','[::1]'].includes(target.hostname),port=Number(target.port||5432);
  database={host:localDB?'127.0.0.1':target.hostname,port,compose:localDB&&port===15433&&existsSync(path.join(root,'infrastructure/docker/docker-compose.yml'))};
 }
 return {origin,local,port:Number(url.port||(url.protocol==='https:'?443:80)),database,webOrigin:'http://localhost:3004',autoOrigin:'http://localhost:3056'};
}
export function platformEnvironment(root=defaultRoot,inherited=process.env){
 const env={...environment(root,'.env'),...inherited},plan=bazIdPlan(root,inherited);
 if(!plan.local)throw Error('The configured BazID API is remote. Repair its service without replacing it with a local account service.');
 if(!plan.database)throw Error('DATABASE_URL is missing. Restore the existing database setting in the project .env; this repair will not select a new database.');
 if(env.NODE_ENV==='production')throw Error('Local HTTP BazID startup requires the existing development configuration. Production must use its configured HTTPS deployment.');
 return {...env,NODE_ENV:env.NODE_ENV||'development',PORT:String(plan.port)};
}
async function publicJSON(fetcher,url){
 const response=await fetcher(url,{headers:{accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500)});
 let size=0;const chunks=[];for await(const chunk of response.body||[]){size+=chunk.length;if(size>16000)throw Error('Unexpected service response');chunks.push(chunk);}
 return {status:response.status,data:JSON.parse(Buffer.concat(chunks).toString())};
}
export async function probeBazId(origin,fetcher=fetch){
 origin=identityOrigin(origin);
 try{
  const live=await publicJSON(fetcher,origin+'/');
  if(live.status!==200||live.data.service!=='bazaara-platform-api')return {ready:false,reason:'wrong-service',message:'The configured address is not the Bazaara Platform API. No other service was stopped.'};
  const database=await publicJSON(fetcher,origin+'/health/ready');
  if(database.status!==200||database.data.status!=='ready')return {ready:false,reason:'database',message:'BazID is running but its existing PostgreSQL database is not ready.'};
  const auth=await publicJSON(fetcher,origin+'/v1/bazid/me');
  // Registered Fastify routes can return the standard flat error envelope;
  // the shared AppError handler returns the nested envelope. Both require sign-in.
  const authCode=auth.data?.error?.code??auth.data?.code;
  if(auth.status!==401||authCode!=='UNAUTHENTICATED')return {ready:false,reason:'authentication-route',message:'BazID did not return the expected sign-in-required response. Check the Platform API logs.'};
  return {ready:true,reason:'ready',message:'BazID API and database are ready. A 401 without a browser session is expected; sign in normally.'};
 }catch{return {ready:false,reason:'unreachable',message:'The configured BazID API did not respond. Start its local service or check the configured HTTPS deployment.'};}
}
export const identitySchemaQueries=[
 'SELECT "id", "status", "displayName", "verificationLevel", "firstName", "lastName", "birthDate" FROM "User" LIMIT 0',
 'SELECT "id", "userId", "tokenHash", "status", "expiresAt", "authenticatedAt" FROM "Session" LIMIT 0',
 'SELECT "userId", "passwordHash", "failedAttempts", "lockedUntil" FROM "PasswordCredential" LIMIT 0',
 'SELECT "userId", "email", "normalized", "isPrimary" FROM "UserEmail" LIMIT 0',
 'SELECT "userId", "e164", "verifiedAt" FROM "UserPhone" LIMIT 0',
];
export async function checkIdentitySchema(client){
 try{for(const sql of identitySchemaQueries)await client.$queryRawUnsafe(sql);}catch(error){
  const code=typeof error.code==='string'?error.code:'DATABASE_CHECK_FAILED';
  throw Error('BazID database/schema check failed ['+code+']. Existing records were not changed. Check DATABASE_URL and review npm run db:status; this repair does not reset, seed or migrate databases.');
 }
}
async function platformModules(root){
 const {register}=await import('tsx/esm/api');register();
 return import(pathToFileURL(path.join(root,'packages/db/src/index.ts')).href);
}
export async function checkLocalDatabase(root=defaultRoot){
 Object.assign(process.env,platformEnvironment(root));const {db}=await platformModules(root);
 try{await checkIdentitySchema(db);}finally{await db.$disconnect();}
}
export async function startBazId(root=defaultRoot){
 const plan=bazIdPlan(root);Object.assign(process.env,platformEnvironment(root));const {db}=await platformModules(root);
 try{await checkIdentitySchema(db);}catch(error){await db.$disconnect();throw error;}
 const {buildApp}=await import(pathToFileURL(path.join(root,'services/platform-api/src/app.ts')).href),app=await buildApp();
 await app.listen({host:'127.0.0.1',port:plan.port});
 let closing=false;const close=async()=>{if(closing)return;closing=true;await app.close();await db.$disconnect();};
 process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
 console.log('BazID Platform API ready at '+plan.origin);return app;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const command=process.argv[2],root=path.resolve(process.argv[3]||defaultRoot);
 try{
  if(command==='plan')console.log(JSON.stringify(bazIdPlan(root)));
  else if(command==='probe')console.log(JSON.stringify(await probeBazId(bazIdPlan(root).origin)));
  else if(command==='check-schema'){await checkLocalDatabase(root);console.log('Existing BazID database schema is ready. No records were modified.');}
  else if(command==='start-api')await startBazId(root);
  else throw Error('Use plan, probe, check-schema or start-api.');
 }catch(error){console.error(error instanceof Error?error.message:'BazID startup failed. Existing records were kept.');process.exitCode=1;}
}
