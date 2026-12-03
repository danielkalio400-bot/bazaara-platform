import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createECDH} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const subject=process.argv[2];
let valid=false;try{const url=new URL(subject);valid=['mailto:','https:'].includes(url.protocol)&&!/[\r\n]/.test(subject)&&!url.username&&!url.password&&(url.protocol==='mailto:'?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.pathname):!!url.hostname);}catch{}
if(!valid)throw Error('Pass your operator contact URL, for example: npm run setup:booking:push -- mailto:you@example.com');
const target=path.join(root,'services/booking-api/.env');
let source=fs.existsSync(target)?fs.readFileSync(target,'utf8'):'';
if(/^\s*(?:export\s+)?BOOKING_VAPID_(?:PUBLIC_KEY|PRIVATE_KEY)\s*=/m.test(source))throw Error('VAPID keys already exist. They were kept. Update them manually if you intend to rotate browser subscriptions.');
const key=createECDH('prime256v1');key.generateKeys();
const subjectExists=/^\s*(?:export\s+)?BOOKING_VAPID_SUBJECT\s*=/m.test(source);
const secret=Buffer.alloc(32),raw=key.getPrivateKey();raw.copy(secret,32-raw.length);
source+=(source&&!source.endsWith('\n')?'\n':'')+'\n# Booking browser push\n'+(subjectExists?'':'BOOKING_VAPID_SUBJECT='+JSON.stringify(subject)+'\n')+'BOOKING_VAPID_PUBLIC_KEY='+key.getPublicKey().toString('base64url')+'\nBOOKING_VAPID_PRIVATE_KEY='+secret.toString('base64url')+'\n';
fs.writeFileSync(target,source,{mode:0o600});
console.log('Booking VAPID keys saved on the server. Restart Booking, then enable browser push in your profile. Existing settings were retained.');
