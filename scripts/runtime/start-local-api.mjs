import path from 'node:path';
import {existsSync} from 'node:fs';
import {identityOrigin} from './bazid-local.mjs';
import {fileURLToPath,pathToFileURL} from 'node:url';

const services={
 'booking-api':{port:4072,prefix:'BOOKING',factory:'createBookingServer'},
 'auto-api':{port:4056,prefix:'AUTO',factory:'createAutoServer'},
 'bmap-api':{port:4038,prefix:'BMAP',factory:'createServer',plain:true},
};
export function localAPI(service){
 if(!Object.hasOwn(services,service))throw Error('Choose booking-api, auto-api or bmap-api.');
 return {...services[service],host:'127.0.0.1',service};
}
export async function startLocalAPI(service,root=fileURLToPath(new URL('../..',import.meta.url))){
 const config=localAPI(service),serviceRoot=path.join(root,'services',service),environment=path.join(serviceRoot,'.env');
 // Load the service's own file regardless of the caller's working directory.
 // Fixed local addresses override inherited host/port values in this process only.
 if(existsSync(environment))process.loadEnvFile(environment);
 process.env.PLATFORM_API_ORIGIN=identityOrigin(process.env.PLATFORM_API_ORIGIN||'http://127.0.0.1:4000');
 process.env[config.prefix+'_API_HOST']=config.host;
 process.env[config.prefix+'_API_PORT']=String(config.port);
 process.chdir(serviceRoot);
 const module=await import(pathToFileURL(path.join(serviceRoot,'src/server.mjs')).href);
 const instance=module[config.factory]();
 const server=config.plain?instance:instance.server;
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.port,config.host,()=>{server.removeListener('error',reject);resolve();});});
 }catch(error){try{server.close();}catch{}throw error;}
 let stopping=false;
 const close=()=>{if(stopping)return;stopping=true;server.close(()=>process.exit(0));};
 process.once('SIGINT',close);process.once('SIGTERM',close);
 console.log(service+' ready at http://'+config.host+':'+config.port+(config.plain?'/health/live':'/health'));
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const service=process.argv[2];
 try{await startLocalAPI(service);}catch(error){
  const code=typeof error.code==='string'?error.code:'STARTUP_ERROR';
  console.error((service||'API')+' startup failed ['+code+']: '+error.message);
  process.exitCode=1;
 }
}
