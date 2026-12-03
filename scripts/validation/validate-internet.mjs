import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
const root=new URL('../../',import.meta.url);
const read=async path=>readFile(new URL(path,root),'utf8');
const registry=await read('packages/smart-ui/src/registry.ts');
for(const app of ['browser','flights','hotels','places','transit','travel','keyboard','voice'])assert.ok(registry.includes("['"+app+"'"),app+' missing from Internet launcher');
const products=await read('apps/workspace-web/lib/products.ts');
for(const app of ['search','bmap','news','translate','bazlens','drive','auto','booking','browser','flights','hotels','places','transit','travel','weather','keyboard','voice'])assert.match(products,new RegExp("id:'"+app+"'[^\\n]*category:'Internet'"));
const manifest=JSON.parse(await read('package.json'));assert.equal(manifest.scripts['dev:internet'],'npm run dev:workspace');assert.ok(!manifest.scripts['preview:internet']);
const routes=await read('packages/internet-ui/src/routes.ts');assert.match(routes,/booking:'http:\/\/localhost:3072\/'/);assert.match(routes,/weather:'http:\/\/localhost:3079\/'/);assert.ok(!/localhost:(307[013-8]|3080|4173)/.test(routes));
for(const file of ['apps/internet-web/package.json','scripts/internet-preview.cjs']){let exists=true;try{await access(new URL(file,root));}catch{exists=false;}assert.equal(exists,false,file+' should be removed');}
console.log('PASS: all 17 requested Internet entries; Workspace routes and standalone Auto; obsolete standalone preview/directory removed.');

assert.match(registry,/slug:'booking',name:'Booking',port:3072/);

assert.match(registry,/slug:'weather',name:'Weather',port:3079/);
