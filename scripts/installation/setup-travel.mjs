import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../..',import.meta.url));
const files=['services/booking-api/.env','.env'].map(name=>({name,path:path.join(root,name),text:existsSync(path.join(root,name))?readFileSync(path.join(root,name),'utf8'):''}));
const value=(file,key)=>file.text.match(new RegExp('^'+key+'=(.*)$','m'))?.[1].trim().replace(/^['"]|['"]$/g,'')||'';
const keys=files.map(f=>value(f,'BOOKING_BPAY_KEY')).filter(Boolean);
if(keys.some(k=>k.length<32)||keys.length===2&&keys[0]!==keys[1])throw Error('Existing Booking/BPay merchant keys are incomplete or do not match. Restore the matching values; no configuration was changed.');
const encryption=value(files[0],'BOOKING_ENCRYPTION_KEY');
if(encryption&&(!/^[A-Za-z0-9_-]{43}$/.test(encryption)||Buffer.from(encryption,'base64url').length!==32))throw Error('The existing Booking encryption key is invalid. Restore it; encrypted traveler records depend on this key. No configuration was changed.');
const merchantKey=keys[0]||randomBytes(32).toString('base64url');
const defaults=[{BOOKING_BPAY_KEY:merchantKey,BOOKING_ENCRYPTION_KEY:encryption||randomBytes(32).toString('base64url'),BOOKING_BPAY_ORIGIN:'http://127.0.0.1:4000',BOOKING_CHECKOUT_ORIGINS:'https://checkout.paystack.com',BOOKING_LIVE_ENABLED:'false'},{BOOKING_BPAY_KEY:merchantKey,TRAVEL_PAYMENTS_ENABLED:'false',TRAVEL_PAYMENT_RETURN_ORIGINS:'http://localhost:3072',TRAVEL_SETTLEMENT_CURRENCIES:'NGN'}];
for(let i=0;i<files.length;i++){const file=files[i];for(const [key,val]of Object.entries(defaults[i])){if(value(file,key))continue;const pattern=new RegExp('^'+key+'=.*$','m');file.text=pattern.test(file.text)?file.text.replace(pattern,key+'='+val):file.text+'\n'+key+'='+val;}}
for(const file of files)writeFileSync(file.path,file.text.trim()+'\n',{mode:0o600});
console.log('Booking encryption and matching BPay merchant credentials prepared without printing or replacing existing secrets. Live sales remain disabled by default. Configure supplier/processor credentials and apply the additive migration on your server before enabling travel payments.');
