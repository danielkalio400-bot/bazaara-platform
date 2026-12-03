import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(process.argv[2]||'.');
const check=process.argv.includes('--check');
const changes=new Map();
function read(rel,optional=false){const file=path.join(root,rel);if(!fs.existsSync(file)){if(optional)return null;throw Error('Required project file missing: '+rel);}return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');}
function put(rel,text){changes.set(rel,text);}
function json(rel,change,optional=false){const raw=read(rel,optional);if(raw===null)return;const data=JSON.parse(raw);change(data);put(rel,JSON.stringify(data,null,2)+'\n');}
function modify(rel,fn,optional=false){const text=read(rel,optional);if(text!==null)put(rel,fn(text));}
function replace(text,regex,replacement,label){if(!regex.test(text))throw Error('Unrecognized '+label+'. No project file was changed.');return text.replace(regex,replacement);}
const manifest=JSON.parse(read('package.json'));if(manifest.name!=='bazaara-platform'||!Array.isArray(manifest.workspaces))throw Error('Choose the bazaara-platform project root.');
for(const family of ['apps','services'])for(const folder of fs.readdirSync(path.join(root,family),{withFileTypes:true})){if(!folder.isDirectory()||family==='apps'&&folder.name==='auto-web')continue;const rel=family+'/'+folder.name+'/package.json';const raw=read(rel,true);if(raw&&Object.values(JSON.parse(raw).scripts||{}).some(v=>/(?:-p\s+|--port(?:=|\s+)|PORT=)3056\b/.test(String(v))))throw Error('Port 3056 is already assigned to '+rel);}
json('package.json',data=>{data.scripts??={};for(const action of ['dev','build','start','typecheck'])data.scripts[action+':auto']='npm run '+action+' --workspace=@bazaara/auto-web';data.scripts['dev:auto']='node scripts/runtime/run-auto.mjs development';data.scripts['start:auto']='node scripts/runtime/run-auto.mjs production';data.scripts['dev:auto:api']='npm run dev --workspace=@bazaara/auto-api';data.scripts['start:auto:api']='npm run start --workspace=@bazaara/auto-api';data.scripts['test:auto']='npm run test --workspace=@bazaara/auto-web && npm run test --workspace=@bazaara/auto-api';});
// Auto is an authorized local app origin for existing authenticated platform mutations.
modify('services/platform-api/src/config.ts',text=>text.includes('// AUTO_LOCAL_ORIGIN_3056')?text:text+"\n// AUTO_LOCAL_ORIGIN_3056\nif(env.NODE_ENV!=='production')for(const host of ['localhost','127.0.0.1','[::1]'])allowedOrigins.add('http://'+host+':3056');\n",true);
modify('apps/workspace-web/lib/products.ts',text=>replace(text,/\{id:'auto',[^\r\n]*?\},?/,"{id:'auto',name:'Auto',description:'Your vehicles, journeys and saved places.',category:'Internet',icon:'◇',status:'available',href:'http://localhost:3056',color:'aqua'},",'Workspace Auto card'));
modify('packages/smart-ui/src/registry.ts',text=>{
 text=text.replace(/\['auto','Auto'\],?/g,'');
 if(!text.includes("slug:'auto'"))text=replace(text,/APPS\.push\(\{slug:'nova'/,"APPS.push({slug:'auto',name:'Auto',port:3056,group:'Internet',hint:'Your vehicles and journeys'});\nAPPS.push({slug:'nova'",'app launcher');return text;
});
modify('packages/internet-ui/src/routes.ts',text=>text.replace(/auto:'[^']*'/,"auto:'http://localhost:3056/'"),true);
modify('packages/internet-ui/src/expanded/core.mjs',text=>text.includes('auto:3056')?text:replace(text,/HOME_PORTS=\{/,'HOME_PORTS={auto:3056,','shared app links'),true);
// Upgrade the existing vault in place so vehicle renames and bulk deletions are atomic.
modify('packages/internet-ui/src/expanded/state.tsx',text=>{
 if(text.includes('const putMany=')&&text.includes('const removeMany='))return text;
 const old=" return {items,ready,error,put,remove:(id:string)=>mutate(list=>list.filter(x=>x.id!==id)),importItems:(list:RecordItem[])=>mutate(current=>mergeRecords(current,list)),clear:()=>mutate(()=>[])};";
 if(!text.includes(old))throw Error('Unrecognized shared Auto storage. No project file was changed.');
 return text.replace(old," const putMany=(records:RecordItem[])=>mutate(list=>{const next=new Map(records.map(r=>[r.id,r]));return [...next.values(),...list.filter(r=>!next.has(r.id))];});\n const removeMany=(ids:string[])=>mutate(list=>{const selected=new Set(ids);return list.filter(r=>!selected.has(r.id));});\n return {items,ready,error,put,putMany,removeMany,remove:(id:string)=>mutate(list=>list.filter(x=>x.id!==id)),importItems:(list:RecordItem[])=>mutate(current=>mergeRecords(current,list)),clear:()=>mutate(()=>[])};");
},true);
modify('apps/workspace-web/app/internet/[tool]/page.tsx',text=>text.replace(/'auto',\s*/g,''));
// Retire Auto's old planner branches; preserve every other Internet app.
modify('apps/workspace-web/components/InternetTool.tsx',text=>{
 text=text.replace(/\|'auto'/g,'').replace(/auto:'[^']*',/g,'').replace(/"auto":\[.*?\],"booking":/, '"booking":');
 text=text.replace(/'auto',/g,'').replace(/,'auto'/g,'');
 text=text.replace("tool==='auto'||tool==='transit'","tool==='transit'").replace("tool==='auto'?'driving':values.mode","values.mode");
 text=text.replace(/^.*\{tool==='auto'&&.*\n/gm,'');
 text=text.replace(/tool==='auto'\?'Use while parked\.[^']*':/g,'');
 if(text.includes("tool==='auto'"))throw Error('Unrecognized old Auto planner branch. No project file was changed.');
 const marker='<span>INTERNET</span>';if(!text.includes('Auto app ↗'))text=replace(text,/<span>INTERNET<\/span>/,marker+'<a href="/internet/auto">Auto app ↗</a>','Internet navigation');return text;
});
const redirect="import { redirect } from 'next/navigation';\nimport { autoURL } from '../../../lib/auto-url';\nexport default function Page(){redirect(autoURL());}\n";
put('apps/workspace-web/app/internet/auto/page.tsx',redirect);
put('apps/workspace-web/app/internet/autoold/page.tsx',redirect);
put('apps/workspace-web/lib/auto-url.ts',"export function autoURL(){let configured='';try{configured=JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}').auto||'';}catch{}try{const url=new URL(configured||process.env.AUTO_APP_ORIGIN||'http://localhost:3056/');if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;}catch{}return 'http://localhost:3056/';}\n");
json('infrastructure/ecosystems/port-map.json',data=>{if(data['3056']&&data['3056'].workspace!=='apps/auto-web')throw Error('Canonical port 3056 belongs to '+data['3056'].workspace);data['3056']={name:'Auto',workspace:'apps/auto-web',ecosystem:3};if(data['4056']&&data['4056'].workspace!=='services/auto-api')throw Error('Canonical port 4056 is already assigned.');data['4056']={name:'Auto API',workspace:'services/auto-api',ecosystem:3};},true);
json('scripts/configuration/internet-obsolete-files.json',data=>{for(const key of Object.keys(data))if(key.replaceAll('\\','/').startsWith('apps/auto-web/'))delete data[key];},true);
modify('Apply-Internet-Update.ps1',text=>text.replace(/Internet apps now use the existing Workspace on port 3021\./g,'Workspace uses port 3021. Auto runs separately with npm run dev:auto on port 3056.'),true);
modify('scripts/validation/validate-internet.mjs',text=>text.replace("['auto','booking'","['booking'").replace(/existing Workspace routes/g,'Workspace routes and standalone Auto'),true);
// The handoff panel appears only for a journey explicitly sent from Auto.
modify('apps/bmap-web/components/BMapExperience.tsx',text=>{
 if(!text.includes("import AutoHandoff"))text=replace(text,/import BMapDirections/,"import AutoHandoff from './AutoHandoff';\nimport BMapDirections",'BMap imports');
 if(!text.includes('<AutoHandoff '))text=replace(text,/<div className="bzm bzm-standalone bzm-live-v6 bz16-map" data-map-release="bmap-v16">/,'<div className="bzm bzm-standalone bzm-live-v6 bz16-map" data-map-release="bmap-v16">\n      <AutoHandoff onPlan={(origin,destination)=>{setRouteOrigin({id:"auto-origin",name:"Auto starting point",...origin});focusPlace({id:"auto-destination",name:destination.name||"Auto destination",...destination});setRouteOpen(true);}}/>','BMap root');return text;
});
modify('apps/bmap-web/app/bmap-unified-2026.css',text=>text.includes('/* Auto journey handoff */')?text:text+'\n/* Auto journey handoff */\n.bzm-auto-handoff{position:absolute;z-index:16;bottom:105px;left:95px;width:320px;max-width:calc(100% - 125px);max-height:45vh;overflow:auto;background:var(--bf-surface,#171a2c);color:var(--bf-ink,#f4f1ff);border:1px solid #6b8194;border-radius:14px;padding:13px;font:13px/1.7 system-ui;box-shadow:0 5px 20px #0003}.bzm-auto-handoff summary{cursor:pointer;font-weight:700;overflow-wrap:anywhere}.bzm-auto-handoff p{overflow-wrap:anywhere}.bzm-auto-notes{white-space:pre-wrap}.bzm-auto-handoff button{padding:9px 11px;border:1px solid #6b8194;border-radius:8px;background:transparent;color:inherit;cursor:pointer}.bzm-auto-handoff button:disabled{opacity:.5;cursor:default}@media(max-width:700px){.bzm-auto-handoff{bottom:110px;left:14px;max-width:calc(100% - 75px);width:300px}}\n');
for(const [rel,text] of changes){const target=path.join(root,rel);if(fs.existsSync(target)&&fs.lstatSync(target).isSymbolicLink())throw Error('Refusing a symbolic-link destination: '+rel);}
if(check){console.log(process.argv.includes('--paths')?JSON.stringify([...changes.keys()]):'Auto installation preflight passed ('+changes.size+' integration files).');}
else {for(const [rel,text] of changes){const target=path.join(root,rel);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,text);}console.log('Auto integrated on port 3056. Old Auto routes now redirect to the app. No backups were created.');}
