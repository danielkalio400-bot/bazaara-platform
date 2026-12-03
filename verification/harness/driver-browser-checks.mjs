import {chromium} from '@playwright/test';
import chromiumBinary from '@sparticuz/chromium';
import {spawn} from 'node:child_process';
import {openSync,mkdirSync,writeFileSync} from 'node:fs';
const root=process.env.BAZAARA_SOURCE_ROOT;if(!root)throw Error('Set BAZAARA_SOURCE_ROOT to your isolated source copy.');
const {settingsSchema}=await import(root+'/services/platform-api/src/drive/settings.ts');
const server=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','38161'],{cwd:root+'/apps/drive-driver-web',stdio:['ignore',openSync('/tmp/bz-driver-runtime.log','w'),openSync('/tmp/bz-driver-runtime-error.log','w')]});
let browser;const checks=[];
try{
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:38161')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE_PATH||await chromiumBinary.executablePath(),headless:true,args:chromiumBinary.args});
 const page=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:2});
 await page.clock.setFixedTime(new Date('2026-10-31T12:00:00Z'));
 await page.addInitScript(()=>{window.__geolocationCalls=0;navigator.geolocation.getCurrentPosition=()=>{window.__geolocationCalls++;throw Error('Unexpected location prompt before eligibility')};});
 let state='MISSING';
 await page.route('**/v1/**',async route=>{
  const p=new URL(route.request().url()).pathname;if(!p.startsWith('/v1/'))return route.continue();let status=200,data={};
  if(p==='/v1/drive/account')data={user:{id:'driver-render-fixture',displayName:'UI Driver Review'}};
  else if(p==='/v1/drive/settings/DRIVER')data={settings:settingsSchema.parse({}),version:1};
  else if(p==='/v1/drive/seasonal')data={release:{id:'render',event:'halloween',market:'NG',localDate:'2026-10-31',version:1,priority:1,state:'APPROVED'}};
  else if(p==='/v1/drive/driver/profile'){
   if(state==='MISSING'){status=404;data={error:{message:'No driver application submitted.'}};}
   else data={profile:{id:'driver-fixture',approvalStatus:state==='PENDING'?'PENDING':'REJECTED',availability:'OFFLINE'},vehicles:[],documents:[],application:{status:state==='PENDING'?'SUBMITTED':'REJECTED'},canGoOnline:false};
  }else if(p==='/v1/drive/driver/dashboard')data={today:{trips:0,earningsMinor:0},rating:null,latest:null,offer:null};
  else if(p==='/v1/drive/driver/earnings')data={currency:'NGN',payoutAvailableMinor:0,pendingFareMinor:0,reconciled:true};
  else if(p==='/v1/drive/driver/rides/current')data={ride:null};
  else if(p==='/v1/drive/readiness')data={availabilityMode:'CLOSED',bookingAvailable:false};
  else if(p==='/v1/drive/driver/verification/vault')data={enrolled:false,configured:true};
  else if(p==='/v1/drive/profile/photo')data={photo:{hasApprovedPhoto:false,hasPendingPhoto:false,version:0}};
  else if(p==='/v1/drive/profile/summary')data={user:{displayName:'UI Driver Review',createdAt:'2026-01-01T00:00:00Z',verificationLevel:'IDENTITY_VERIFIED'},completed:0,reliability:null,feedback:{average:null,count:0},ratingBasis:'No test trips'};
  else if(p.includes('/sync/')){await new Promise(r=>setTimeout(r,1500));data={cursor:'0',topics:[],reset:false};}
  else if(p.includes('notifications'))data={notifications:[],unread:0};
  else if(p==='/v1/drive/safety-audio/active')data={recordings:[],segments:[]};
  else {status=503;data={error:{message:'Unavailable in isolated UI review.'}};console.log('FIXTURE-NOT-SUPPLIED',p);}
  await route.fulfill({status,json:data,headers:{'access-control-allow-origin':'http://127.0.0.1:38161','access-control-allow-credentials':'true'}}).catch(()=>{});
 });
 for(const current of ['MISSING','PENDING','REJECTED'])for(const [name,viewport] of [['phone',{width:412,height:915}],['iphone',{width:390,height:844}],['tablet',{width:820,height:1180}]]){
  state=current;await page.setViewportSize(viewport);await page.goto('http://127.0.0.1:38161',{waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'Ready when you are'}).waitFor();
  await page.screenshot({path:root+'/verification/screenshots/driver-'+state.toLowerCase()+'-'+name+'-home.png',animations:'disabled',timeout:10000});
  await page.getByRole('button',{name:'Go online',exact:true}).click();await page.getByRole('heading',{name:'My Documents',exact:true}).waitFor();
  const calls=await page.evaluate(()=>window.__geolocationCalls);if(calls!==0)throw Error('Location requested before eligibility');
  await page.screenshot({path:root+'/verification/screenshots/driver-'+state.toLowerCase()+'-'+name+'-documents.png',animations:'disabled',timeout:10000});
  await page.getByRole('button',{name:'Go back',exact:true}).click();await page.getByRole('heading',{name:'Ready when you are'}).waitFor();
  checks.push({state,viewport,homeFirst:true,documentsRedirect:true,geolocationCalls:calls,returnedHome:true});console.log(state,name,'passed');
 }
}finally{await browser?.close();server.kill();writeFileSync(root+'/verification/driver-browser-checks.json',JSON.stringify(checks,null,2));}
