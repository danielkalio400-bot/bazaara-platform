import {existsSync,readFileSync,lstatSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseEnv} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {bchatAPIOrigin} from '../../packages/media-bridge/bchat-origin.mjs';

const defaultRoot=fileURLToPath(new URL('../..',import.meta.url));
function serviceEnvironment(root) {
 const file=path.join(root,'services/bchat-api/.env');
 if(!existsSync(file))return {};
 if(lstatSync(file).isSymbolicLink()||lstatSync(file).size>262144)throw Error('Unsupported BChat service environment file. It was retained.');
 return parseEnv(readFileSync(file,'utf8'));
}
export function bchatPlan(root=defaultRoot) {
 const inherited={...process.env};
 let raw;
 try {
  const require=createRequire(path.join(defaultRoot,'node_modules/next/package.json'));
  const {loadEnvConfig}=require('@next/env');
  const config=loadEnvConfig(path.join(root,'apps/bchat-web'),false,{info(){},error(){throw Error('BChat web environment could not be loaded.');}},true);
  raw=config.combinedEnv.BCHAT_API_ORIGIN;
 } finally {
  // Next's loader is authoritative for expansion/precedence, but its web
  // settings must not leak into the independent native service environment.
  for(const key of Object.keys(process.env))if(!Object.hasOwn(inherited,key))delete process.env[key];
  Object.assign(process.env,inherited);
 }
 const origin=bchatAPIOrigin(raw),url=new URL(origin);
 const local=url.protocol==='http:'&&url.hostname==='127.0.0.1',port=Number(url.port||(url.protocol==='https:'?443:80));
 if(local) {
  const catalog=path.join(root,'infrastructure/ecosystems/port-map.json');
  const entry=existsSync(catalog)?JSON.parse(readFileSync(catalog,'utf8'))[String(port)]:null;
  if([3004,3015,3021,3056,3060,3072,3079,4000,4056,4072].includes(port)||entry&&entry.workspace!=='services/bchat-api')throw Error('Configured BChat API port conflicts with another Bazaara service. Its configuration was retained.');
 }
 return {origin,local,port,webOrigin:'http://localhost:3060'};
}
export async function probeBChat(origin,fetcher=fetch,web=false) {
 const normalized=bchatAPIOrigin(origin);
 // The native API binds IPv4; Next's localhost listener may bind IPv6.
 // Keep the web listener's hostname while validating the same trust rules.
 origin=web?new URL(origin).origin:normalized;
 try {
  const suffix=web?'/api/bchat/v1/capabilities':'/v1/capabilities';
  const options=()=>({redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3000)});
  let response;
  try { response=await fetcher(origin+suffix,options()); }
  catch(error) {
   const target=new URL(origin);
   if(!web||target.protocol!=='http:'||target.hostname!=='localhost')throw error;
   target.hostname='127.0.0.1';
   response=await fetcher(target.origin+suffix,options());
  }
  const chunks=[];let size=0;
  for await(const part of response.body||[]){size+=part.length;if(size>16000)throw Error();chunks.push(part);}
  const data=JSON.parse(Buffer.concat(chunks).toString());
  if(response.status!==200||data.ok!==true||data.service!=='bchat-api'||data.identity!=='verified-phone-and-device'||data.storage!=='sqlite-ciphertext-envelopes')return {ready:false,message:'The address did not return the expected BChat service capabilities.'};
  return {ready:true,phoneVerification:data.phoneVerification===true,message:'BChat API and its existing SQLite store are ready.'};
 } catch { return {ready:false,message:web?'BChat web proxy is unavailable. Check apps/bchat-web environment configuration and its server log.':'Configured BChat API is unreachable. Check its service and configuration.'}; }
}
export async function startLocalBChat(root=defaultRoot) {
 const major=Number(process.versions.node.split('.')[0]),minor=Number(process.versions.node.split('.')[1]);
 if(major<22||major===22&&minor<16)throw Error('BChat requires Node 22.16 or later.');
 const inherited={...process.env},plan=bchatPlan(root);
 if(!plan.local)throw Error('BChat uses a configured HTTPS API. Its address was retained; no local replacement was started.');
 Object.assign(process.env,serviceEnvironment(root),inherited,{PORT:String(plan.port)});
 const directory=path.join(root,'services/bchat-api');
 process.chdir(directory);
 const {createServer}=await import(pathToFileURL(path.join(directory,'src/server.mjs')).href);
 const server=createServer();
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(plan.port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});
 process.once('SIGINT',()=>server.close(()=>process.exit(0)));
 process.once('SIGTERM',()=>server.close(()=>process.exit(0)));
 console.log('BChat API ready at '+plan.origin+'; existing service data and verification settings retained.');
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
 const command=process.argv[2],root=path.resolve(process.argv[3]||defaultRoot);
 try {
  if(command==='plan')console.log(JSON.stringify(bchatPlan(root)));
  else if(command==='probe')console.log(JSON.stringify(await probeBChat(bchatPlan(root).origin)));
  else if(command==='probe-web')console.log(JSON.stringify(await probeBChat('http://localhost:3060',fetch,true)));
  else if(command==='start-api')await startLocalBChat(root);
  else throw Error('Use plan, probe, probe-web or start-api.');
 } catch(error) { console.error(error instanceof Error?error.message:'BChat startup failed. Existing records were retained.');process.exitCode=1; }
}
