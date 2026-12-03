import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import webpush from 'web-push';
const app=fileURLToPath(new URL('..',import.meta.url)),file=path.join(app,'.env.local');
let text=existsSync(file)?readFileSync(file,'utf8'):'';
function value(key){return text.match(new RegExp('^'+key+'=(.*)$','m'))?.[1].trim().replace(/^['"]|['"]$/g,'')||'';}
const pub=value('WEATHER_VAPID_PUBLIC_KEY'),priv=value('WEATHER_VAPID_PRIVATE_KEY');
if(Boolean(pub)!==Boolean(priv))throw Error('Both existing VAPID keys must be present. No settings were changed. Restore the matching key before setup; existing subscriptions depend on this pair.');
const generated=pub?{}:webpush.generateVAPIDKeys();
const defaults={...(!pub?{WEATHER_VAPID_PUBLIC_KEY:generated.publicKey,WEATHER_VAPID_PRIVATE_KEY:generated.privateKey}:{}),WEATHER_WORKER_TOKEN:randomBytes(32).toString('base64url')};
let count=0;for(const [key,newValue] of Object.entries(defaults)){if(value(key))continue;const pattern=new RegExp('^'+key+'=.*$','m');if(pattern.test(text))text=text.replace(pattern,key+'='+newValue);else text+='\n'+key+'='+newValue;count++;}
if(!/^WEATHER_VAPID_SUBJECT=/m.test(text))text+='\n# Set a real mailto: contact or public HTTPS operator page before enabling push.\nWEATHER_VAPID_SUBJECT=\n';
writeFileSync(file,text.trim()+'\n',{mode:0o600});
console.log('Weather notification keys prepared ('+count+' new values). Existing values were preserved; keys were not printed. Set WEATHER_VAPID_SUBJECT to your real contact, restart Weather, sign in, synchronize rules, enable browser push, then start the worker.');
