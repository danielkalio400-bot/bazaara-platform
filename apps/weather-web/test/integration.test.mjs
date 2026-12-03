import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,unlinkSync,rmSync,mkdirSync,readFileSync,writeFileSync,existsSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {weatherURL} from '../../workspace-web/lib/weather-url.mjs';
import {appURL} from '../../../packages/internet-ui/src/expanded/core.mjs';
const script=fileURLToPath(new URL('../../../scripts/installation/install-weather.mjs',import.meta.url));
const seed={
 'package.json':JSON.stringify({name:'bazaara-platform',workspaces:['apps/*'],scripts:{'dev:auto':'keep-auto','dev:booking':'keep-booking','start:btune':'keep-btune'}}),
 'apps/weather-web/package.json':JSON.stringify({name:'@bazaara/weather-web',version:'0.1.0'}),
 'packages/smart-ui/src/registry.ts':"export const APPS=[];for(const [slug,name] of [['weather','Weather'],['travel','Travel']]){APPS.push({slug,name,port:3021,path:'/internet/'+slug});}\n",
 'apps/workspace-web/lib/products.ts':"export const products=[{id:'weather',name:'Weather',description:'Old weather',href:'/internet/weather',status:'preview'},{id:'booking',name:'Booking',href:'http://localhost:3072/'}];\n",
 'packages/internet-ui/src/routes.ts':"export const routes={weather:'http://localhost:3021/internet/weather',booking:'http://localhost:3072/'};\n",
 'packages/internet-ui/src/expanded/core.mjs':"export const HOME_PORTS={booking:3072,auto:3056};\n",
 'infrastructure/ecosystems/port-map.json':JSON.stringify({'3056':{workspace:'apps/auto-web'}}),
 'apps/workspace-web/app/internet/[tool]/page.tsx':"const tools = ['weather', 'keyboard', 'flights', 'hotels', 'travel', 'voice'] as const;\n"
};
function fixture(fn){const root=mkdtempSync(join(tmpdir(),'bazaara-weather-'));try{for(const [name,value] of Object.entries(seed)){mkdirSync(dirname(join(root,name)),{recursive:true});writeFileSync(join(root,name),value);}fn(root);}finally{rmSync(root,{recursive:true,force:true});}}
const run=(root,...args)=>spawnSync(process.execPath,[script,root,...args],{encoding:'utf8'});
test('Weather preflight is read-only and integration preserves other app commands',()=>fixture(root=>{assert.equal(run(root,'--check').status,0);for(const [name,value] of Object.entries(seed))assert.equal(readFileSync(join(root,name),'utf8'),value);const changed=run(root);assert.equal(changed.status,0,changed.stderr);const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));assert.match(pkg.scripts['dev:weather'],/weather-web/);assert.equal(pkg.scripts['dev:auto'],'keep-auto');assert.equal(pkg.scripts['dev:booking'],'keep-booking');assert.equal(pkg.scripts['start:btune'],'keep-btune');}));
test('reapplying Weather integration produces one launcher entry and stable files',()=>fixture(root=>{assert.equal(run(root).status,0);const first=readFileSync(join(root,'packages/smart-ui/src/registry.ts'),'utf8');assert.equal(run(root).status,0);assert.equal(readFileSync(join(root,'packages/smart-ui/src/registry.ts'),'utf8'),first);assert.equal((first.match(/slug:'weather'/g)||[]).length,1);assert.equal(readFileSync(join(root,'apps/workspace-web/app/internet/[tool]/page.tsx'),'utf8'),"const tools = ['voice'] as const;\n");}));
test('a port collision fails before mutating source files',()=>fixture(root=>{writeFileSync(join(root,'infrastructure/ecosystems/port-map.json'),JSON.stringify({'3079':{workspace:'apps/other'}}));assert.notEqual(run(root).status,0);assert.equal(readFileSync(join(root,'package.json'),'utf8'),seed['package.json']);assert.equal(readFileSync(join(root,'packages/smart-ui/src/registry.ts'),'utf8'),seed['packages/smart-ui/src/registry.ts']);}));
test('unsupported route structure and a newer installed release fail before mutation',()=>fixture(root=>{writeFileSync(join(root,'apps/workspace-web/app/internet/[tool]/page.tsx'),'custom route');assert.notEqual(run(root).status,0);assert.equal(readFileSync(join(root,'package.json'),'utf8'),seed['package.json']);writeFileSync(join(root,'apps/weather-web/package.json'),JSON.stringify({name:'@bazaara/weather-web',version:'0.3.0'}));assert.notEqual(run(root).status,0);}));
test('Weather redirects support explicit deployed origins and reject old-route loops',()=>{assert.equal(weatherURL({}),'http://localhost:3079/');assert.equal(weatherURL({WEATHER_APP_ORIGIN:'https://weather.example/'}),'https://weather.example/');assert.equal(weatherURL({NEXT_PUBLIC_BAZAARA_APP_URLS:'{"weather":"https://weather.example/"}'}),'https://weather.example/');for(const value of ['javascript:alert(1)','https://user:pass@example.com','http://localhost:3021/internet/weather'])assert.equal(weatherURL({WEATHER_APP_ORIGIN:value}),'http://localhost:3079/');});

test('first-install preflight can inspect the project before Weather source is copied',()=>fixture(root=>{unlinkSync(join(root,'apps/weather-web/package.json'));assert.equal(run(root,'--check').status,0);assert.notEqual(run(root).status,0);assert.equal(readFileSync(join(root,'package.json'),'utf8'),seed['package.json']);}));

test('cleanup removes obsolete Weather code and caches while retaining settings, documents and other apps',()=>fixture(root=>{
 const remove=['apps/weather-web/src/obsolete.tsx','apps/weather-web/app/old/page.tsx','apps/weather-web/pages/index.tsx','apps/weather-web/middleware.ts','apps/weather-web/public/old-bundle.js','apps/weather-web/.next/server/old.js','apps/weather-web/dist/assets/old.js','apps/workspace-web/.next/server/old.js','apps/workspace-web/app/internet/weather/obsolete/page.tsx'];
 const keep=['apps/weather-web/.env.local','apps/weather-web/src/preferences.db','apps/weather-web/public/uploads/photo.jpg','apps/weather-web/public/uploads/notes.ts','apps/weather-web/lib/data/records.json','apps/weather-web/public/travel-photo.jpg','apps/weather-web/node_modules/dependency/index.js','apps/baztune-web/app/page.tsx','apps/workspace-web/app/internet/booking/page.tsx'];
 for(const name of [...remove,...keep]){mkdirSync(dirname(join(root,name)),{recursive:true});writeFileSync(join(root,name),'keep exact bytes');}
 const planned=run(root,'--cleanup-paths');assert.equal(planned.status,0,planned.stderr);const plan=JSON.parse(planned.stdout);
 for(const name of remove)assert.ok(plan.files.includes(name),name);for(const name of keep)assert.ok(!plan.files.includes(name),name);
 for(const name of [...remove,...keep])assert.equal(readFileSync(join(root,name),'utf8'),'keep exact bytes','planning must be read-only');
 for(const name of plan.files)unlinkSync(join(root,name));for(const name of remove)assert.equal(existsSync(join(root,name)),false);for(const name of keep)assert.equal(readFileSync(join(root,name),'utf8'),'keep exact bytes');
}));

test('cleanup rejects linked code directories and broken links before changing any project source',t=>fixture(root=>{
 mkdirSync(join(root,'outside'),{recursive:true});writeFileSync(join(root,'outside/keep.ts'),'untouched');
 try{symlinkSync(join(root,'outside'),join(root,'apps/weather-web/src'),'junction');}catch(e){if(e.code==='EPERM'||e.code==='EACCES'){t.skip('This Windows account cannot create test links');return;}throw e;}
 assert.notEqual(run(root,'--check').status,0);assert.equal(readFileSync(join(root,'outside/keep.ts'),'utf8'),'untouched');assert.equal(readFileSync(join(root,'package.json'),'utf8'),seed['package.json']);
 unlinkSync(join(root,'apps/weather-web/src'));mkdirSync(join(root,'apps/weather-web/src'));try{symlinkSync(join(root,'missing.ts'),join(root,'apps/weather-web/src/broken.ts'));}catch(e){if(e.code==='EPERM'||e.code==='EACCES'){t.diagnostic('Broken-file-link case requires the Windows symlink privilege');return;}throw e;}
 assert.notEqual(run(root,'--cleanup-paths').status,0);assert.equal(readFileSync(join(root,'package.json'),'utf8'),seed['package.json']);
}));

test('Weather moves old port registrations to 3079 and supports the uploaded Vite source preflight',()=>fixture(root=>{
 writeFileSync(join(root,'infrastructure/ecosystems/port-map.json'),JSON.stringify({'4173':{workspace:'apps/weather-web'},'3056':{workspace:'apps/auto-web'}}));
 writeFileSync(join(root,'apps/weather-web/package.json'),JSON.stringify({name:'vite-react-app',version:'0.0.1'}));
 assert.equal(run(root,'--check').status,0);assert.notEqual(run(root).status,0);writeFileSync(join(root,'apps/weather-web/package.json'),seed['apps/weather-web/package.json']);assert.equal(run(root).status,0);
 const ports=JSON.parse(readFileSync(join(root,'infrastructure/ecosystems/port-map.json'),'utf8'));assert.equal(ports['4173'],undefined);assert.equal(ports['3079'].workspace,'apps/weather-web');assert.equal(ports['3056'].workspace,'apps/auto-web');
 const released=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));for(const name of ['dev','start'])assert.match(released.scripts[name],/-p 3079 -H localhost/);
}));

test('stale localhost Weather origins resolve to the fixed native port while hosted URLs stay configured',()=>{
 for(const value of ['http://localhost:4173/','http://127.0.0.1:3070/weather','http://[::1]:5173/']){const url=new URL(weatherURL({WEATHER_APP_ORIGIN:value}));assert.equal(url.port,'3079');assert.equal(url.pathname,'/');}
 const location={hostname:'localhost',protocol:'http:'};assert.equal(appURL('weather',location,{weather:'http://localhost:4173/'}),'http://localhost:3079/');assert.equal(appURL('auto',location,{auto:'http://localhost:3056/'}),'http://localhost:3056/');
 assert.equal(weatherURL({WEATHER_APP_ORIGIN:'https://weather.example/app/'}),'https://weather.example/app/');
});
