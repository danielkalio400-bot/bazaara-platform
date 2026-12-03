import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
if(existsSync(root+'.env'))process.loadEnvFile(root+'.env');
const issues=[];
const requireValue=name=>{if(!process.env[name]?.trim())issues.push('Set '+name);};
const https=(name,originOnly=false)=>{requireValue(name);try{const u=new URL(process.env[name]);if(u.protocol!=='https:'||u.username||u.password||/^(localhost|127(?:\.\d+){3}|\[::1\]|0\.0\.0\.0)$/i.test(u.hostname)||(originOnly&&(u.pathname!=='/'||u.search||u.hash)))throw Error();return u.origin;}catch{issues.push(name+' must be a deployed HTTPS '+(originOnly?'origin':'URL'));return null;}};
requireValue('DATABASE_URL');requireValue('DRIVE_PIN_ENCRYPTION_KEY');
if((process.env.DRIVE_PIN_ENCRYPTION_KEY??'').length<32)issues.push('Use a stable, private DRIVE_PIN_ENCRYPTION_KEY of at least 32 characters');
if(!['true','1'].includes(process.env.DRIVE_LIVE_ENABLED))issues.push('Live bookings are disabled; enable only after launch approval');
if(process.env.DRIVE_ROUTER_KIND!=='OSRM')issues.push('Set DRIVE_ROUTER_KIND=OSRM');
https('DRIVE_ROUTER_URL');https('DRIVE_GEOCODER_URL');
if(process.env.DRIVE_VOICE_PROVIDER!=='TWILIO')issues.push('Configure the private calling provider');
for(const name of ['DRIVE_VOICE_ACCOUNT_SID','DRIVE_VOICE_AUTH_TOKEN','DRIVE_VOICE_CALLER_ID'])requireValue(name);
https('DRIVE_VOICE_PUBLIC_BASE_URL',true);
const originNames=['NEXT_PUBLIC_API_BASE_URL','NEXT_PUBLIC_BAZID_BASE_URL','NEXT_PUBLIC_PAY_WEB_BASE_URL','EXPO_PUBLIC_API_BASE_URL','EXPO_PUBLIC_BAZID_BASE_URL','EXPO_PUBLIC_PAY_WEB_BASE_URL','EXPO_PUBLIC_DRIVE_WEB_BASE_URL','EXPO_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL'];
const origins=new Map(originNames.map(n=>[n,https(n,true)]));
const allowed=new Set((process.env.WEB_ORIGINS??'').split(',').map(s=>s.trim().replace(/\/$/,'')));
for(const name of ['EXPO_PUBLIC_DRIVE_WEB_BASE_URL','EXPO_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL'])if(origins.get(name)&&!allowed.has(origins.get(name)))issues.push('Add '+name+' origin to WEB_ORIGINS');
for(const role of ['RIDER','DRIVER'])if(!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(process.env['BAZAARA_DRIVE_'+role+'_EAS_PROJECT_ID']??''))issues.push('Set the actual '+role+' EAS project ID');
for(const name of Object.keys(process.env))if(/^(NEXT_PUBLIC_|EXPO_PUBLIC_).*(SECRET|PRIVATE_KEY|AUTH_TOKEN|ENCRYPTION_KEY)/.test(name)&&process.env[name])issues.push('Remove private credentials from '+name);
if(process.env.PAY_TEST_MODE==='true'||process.env.PAY_TEST_MODE==='1')issues.push('Disable PAY_TEST_MODE');
if(!issues.length){
  let db;
  try{({db}=await import('../../packages/db/src/index.ts'));const {currentPolicy}=await import('../../services/platform-api/src/drive/policy.ts');await currentPolicy();console.log('Approved regional policy and launch configuration verified.');}
  catch{issues.push('Database or approved regional policy verification failed; inspect configuration and Operations approval');}
  finally{await db?.$disconnect();}
}
if(issues.length){for(const issue of [...new Set(issues)])console.error('- '+issue);process.exitCode=1;}
else console.log('Configuration check passed. Complete the documented provider, signed-device, Wallet and production load checks before public launch.');
