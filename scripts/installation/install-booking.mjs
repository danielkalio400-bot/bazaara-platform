import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||path.join(path.dirname(fileURLToPath(import.meta.url)),'../..'));
const check=process.argv.includes('--check'),paths=process.argv.includes('--paths');
const changed=new Map();
function read(relative){
  const full=path.join(root,relative);
  if(!fs.existsSync(full))throw Error('Missing '+relative+'. Choose the existing Bazaara project.');
  return fs.readFileSync(full,'utf8').replace(/^\uFEFF/,'');
}
function plan(relative,value){if(value!==read(relative))changed.set(relative,value);}
function patch(relative,fn){plan(relative,fn(read(relative)));}
const pkg=JSON.parse(read('package.json'));
if(pkg.name!=='bazaara-platform'||!Array.isArray(pkg.workspaces)||!pkg.workspaces.includes('apps/*'))throw Error('This is not the expected Bazaara npm workspace.');
const bookingPackage=path.join(root,'apps/booking-web/package.json');
if(fs.existsSync(bookingPackage)){
  const existing=JSON.parse(fs.readFileSync(bookingPackage,'utf8').replace(/^\uFEFF/,''));
  if(existing.name!=='@bazaara/booking-web')throw Error('apps/booking-web belongs to another package; it was not changed.');
  if(existing.version){const [major,minor,patch]=existing.version.split('.').map(Number);if(major>0||minor>3||minor===3&&patch>0)throw Error('A newer Booking app is installed. This installer will not replace it.');}
}
const apiPackage=path.join(root,'services/booking-api/package.json');
if(fs.existsSync(apiPackage)){
  const existing=JSON.parse(fs.readFileSync(apiPackage,'utf8').replace(/^\uFEFF/,''));
  if(existing.name!=='@bazaara/booking-api')throw Error('services/booking-api belongs to another package; it was not changed.');
  if(existing.version){const [major,minor,patch]=existing.version.split('.').map(Number);if(major>0||minor>2||minor===2&&patch>0)throw Error('A newer Booking API is installed. This installer will not replace it.');}
}
if(!pkg.workspaces.includes('services/*'))pkg.workspaces.push('services/*');
pkg.scripts={...pkg.scripts,
  'dev:booking':'node scripts/runtime/run-booking.mjs development',
  'build:booking':'npm run build --workspace=@bazaara/booking-web',
  'start:booking':'node scripts/runtime/run-booking.mjs production',
  'typecheck:booking':'npm run typecheck --workspace=@bazaara/booking-web',
  'test:booking':'npm run test --workspace=@bazaara/booking-web && npm run test --workspace=@bazaara/booking-api',
  'dev:booking:api':'npm run dev --workspace=@bazaara/booking-api',
  'start:booking:api':'npm run start --workspace=@bazaara/booking-api',
  'setup:booking:push':'node scripts/installation/setup-booking-push.mjs'
};
plan('package.json',JSON.stringify(pkg,null,2)+'\n');
patch('apps/workspace-web/lib/products.ts',source=>{
  let count=0;
  const next=source.replace(/\{[^{}]*?\bid\s*:\s*['"]booking['"][^{}]*?\}/g,row=>{
    count++;
    return row.replace(/\bdescription\s*:\s*(['"])[^'"]*\1/,"description:'Discover travel ideas and organize your reservations.'")
      .replace(/\bhref\s*:\s*(['"])[^'"]*\1/,"href:'http://localhost:3072/'")
      .replace(/\bstatus\s*:\s*(['"])[^'"]*\1/,"status:'preview'");
  });
  if(count!==1)throw Error('The Workspace Booking product could not be identified uniquely. No files were changed.');
  return next;
});
patch('packages/smart-ui/src/registry.ts',source=>{
  const entry="APPS.push({slug:'booking',name:'Booking',port:3072,group:'Internet',hint:'Discover travel ideas and organize reservations'});";
  let next=source.replace(/\[['"]booking['"],\s*['"]Booking['"]\]\s*,?/g,'');
  if(/APPS\.push\(\{slug:['"]booking['"]/.test(next))next=next.replace(/APPS\.push\(\{slug:['"]booking['"][^\n]*?\}\);/,entry);
  else next+='\n'+entry+'\n';
  if(/\[\s*,/.test(next))throw Error('The app registry has an unsupported Booking entry.');
  return next;
});
patch('packages/internet-ui/src/routes.ts',source=>{
  const next=source.replace(/booking\s*:\s*(['"])[^'"]*\1/,"booking:'http://localhost:3072/'");
  if(!next.includes("booking:'http://localhost:3072/'"))throw Error('The Booking Internet route could not be found.');
  return next;
});
patch('packages/internet-ui/src/expanded/core.mjs',source=>{
  if(/HOME_PORTS\s*=\s*\{[^}]*\bbooking\s*:/.test(source))return source.replace(/(HOME_PORTS\s*=\s*\{[^}]*\bbooking\s*:)\s*\d+/,(_,prefix)=>prefix+'3072');
  const next=source.replace(/(HOME_PORTS\s*=\s*\{)/,'$1booking:3072,');
  if(next===source)throw Error('The Internet app port map could not be found.');
  return next;
});
const portFile='infrastructure/ecosystems/port-map.json';
const ports=JSON.parse(read(portFile));
if(ports['3072']&&ports['3072'].workspace!=='apps/booking-web')throw Error('Port 3072 is assigned to another app in this project. No files were changed.');
if(ports['4072']&&ports['4072'].workspace!=='services/booking-api')throw Error('Port 4072 is assigned to another service in this project. No files were changed.');
ports['3072']={name:'Booking',workspace:'apps/booking-web',ecosystem:3,status:'ACCOUNT_SYNC_AND_SAMPLE_CATALOG'};
ports['4072']={name:'Booking API',workspace:'services/booking-api',ecosystem:3,status:'BAZID_ACCOUNT_STORAGE_AND_REMINDERS'};
plan(portFile,JSON.stringify(ports,null,2)+'\n');
patch('apps/workspace-web/app/internet/[tool]/page.tsx',source=>{
  const pattern=/const tools\s*=\s*(\[[^\]]*\])\s*as const;/;
  if(!pattern.test(source))throw Error('The Workspace Internet route list could not be identified. No files were changed.');
  return source.replace(pattern,(_,array)=>{
    const entries=array.slice(1,-1).split(',').map(value=>value.trim()).filter(Boolean);
    if(entries.some(value=>!/^['"][a-z-]+['"]$/.test(value)))throw Error('The Workspace Internet route list has an unsupported format. No files were changed.');
    return 'const tools = ['+entries.filter(value=>!/^['"]booking['"]$/.test(value)).join(', ')+'] as const;';
  });
});
const validationFile='scripts/validation/validate-internet.mjs';
if(fs.existsSync(path.join(root,validationFile)))patch(validationFile,source=>{
  let next=source.replace("for(const app of ['booking','browser'","for(const app of ['browser'");
  const oldRoutes="const routes=await read('packages/internet-ui/src/routes.ts');assert.ok(!/localhost:(307\\d|3080|4173)/.test(routes));";
  const newRoutes="const routes=await read('packages/internet-ui/src/routes.ts');assert.match(routes,/booking:'http:\\/\\/localhost:3072\\/'/);assert.ok(!/localhost:(307[013-9]|3080|4173)/.test(routes));";
  next=next.replace(oldRoutes,newRoutes);
  if(next!==source&&!next.includes("assert.match(registry,/slug:'booking'"))next+="\nassert.match(registry,/slug:'booking',name:'Booking',port:3072/);\n";
  return next;
});
if(paths){console.log(JSON.stringify([...changed.keys()]));}
else if(check){console.log('Booking integration preflight passed. '+changed.size+' project files will be updated. Workspace stays on 3021; Auto stays on 3056.');}
else{
  for(const [relative,content] of changed)fs.writeFileSync(path.join(root,relative),content);
  console.log('Booking integrated on 3072. '+changed.size+' files updated. Run npm install, then npm run dev:booking.');
}
