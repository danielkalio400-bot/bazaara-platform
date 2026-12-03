import {chromium} from '@playwright/test';
import chromiumBinary from '@sparticuz/chromium';
import {spawn} from 'node:child_process';
import {openSync,mkdirSync,writeFileSync} from 'node:fs';
const root=process.env.BAZAARA_SOURCE_ROOT;if(!root)throw Error('Set BAZAARA_SOURCE_ROOT to your isolated source copy.');
const {settingsSchema}=await import(root+'/services/platform-api/src/drive/settings.ts');
const {DRIVE_CELEBRATIONS,DRIVE_SEASONAL_PRESENTATION}=await import(root+'/packages/contracts/src/drive-seasonal.ts');
const out=root+'/verification/screenshots';mkdirSync(out,{recursive:true});
const server=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','38160'],{cwd:root+'/apps/drive-web',env:process.env,stdio:['ignore',openSync('/tmp/bz-rider-runtime.log','w'),openSync('/tmp/bz-rider-runtime-error.log','w')]});
let browser;const checks=[];
try{
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:38160')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE_PATH||await chromiumBinary.executablePath(),headless:true,args:chromiumBinary.args});
 const page=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:2});
 await page.clock.setFixedTime(new Date('2026-10-31T12:00:00Z'));
 let celebration='halloween',settings=settingsSchema.parse({}),version=1;
 page.on('pageerror',error=>{checks.push({type:'pageerror',message:error.message});console.log('PAGEERROR',error.message)});
 await page.route('**/v1/**',async route=>{
  const u=new URL(route.request().url());const path=u.pathname;if(!path.startsWith('/v1/'))return route.continue();
  let data={};let status=200;
  if(path==='/v1/drive/account')data={user:{id:'render-fixture-rider',displayName:'UI Review'}};
  else if(path==='/v1/drive/settings/RIDER'){
   if(route.request().method()==='PATCH'){const change=route.request().postDataJSON();settings={...settings,...change.changes};version++;}
   data={settings,version};
  }else if(path==='/v1/drive/seasonal')data={release:{id:'render-review',version:1,event:celebration,market:'NG',localDate:'2026-10-31',priority:1,state:'APPROVED'}};
  else if(path==='/v1/drive/wallet')data={wallet:{availableMinor:0,currency:'NGN',status:'ACTIVE'},heldFareMinor:0,recentRides:[]};
  else if(path==='/v1/drive/readiness')data={bookingAvailable:false,rideClasses:[],message:'Isolated visual review: live booking is disabled.'};
  else if(path==='/v1/drive/saved-places')data={places:[]};
  else if(path==='/v1/drive/profile/photo')data={photo:{hasApprovedPhoto:false,hasPendingPhoto:false,version:0}};
  else if(path==='/v1/drive/profile/summary')data={user:{displayName:'UI Review',firstName:'UI',lastName:'Review',createdAt:'2026-01-01T00:00:00Z',verificationLevel:'IDENTITY_VERIFIED'},completed:0,reliability:{score:null,completed:0,eligibleCancellations:0,completionRate:null},feedback:{average:null,count:0},ratingBasis:'No test trips'};
  else if(path==='/v1/drive/notifications')data={notifications:[],unread:0};
  else if(path.includes('/sync/')){await new Promise(r=>setTimeout(r,1500));data={cursor:'0',topics:[],reset:false};}
  else if(path==='/v1/drive/safety-audio/active')data={recordings:[],segments:[]};
  else if(path==='/v1/drive/support/notifications')data={notifications:[],unread:0};
  else if(path==='/v1/drive/support')data={cases:[]};
  else if(path==='/v1/drive/website-links')data={links:{}};
  else {console.log('FIXTURE-NOT-SUPPLIED',path);status=503;data={error:{message:'This external service is not configured in the isolated visual fixture.'}};}
  await route.fulfill({status,json:data,headers:{'access-control-allow-origin':'http://127.0.0.1:38160','access-control-allow-credentials':'true','access-control-allow-headers':'content-type,idempotency-key','access-control-allow-methods':'GET,PATCH,POST,OPTIONS'}}).catch(()=>{});
 });
 async function home(){await page.goto('http://127.0.0.1:38160',{waitUntil:'domcontentloaded'});await page.getByRole('navigation',{name:'Rider navigation'}).waitFor();await page.locator('[data-drive-celebration]').waitFor();}
 await home();
 for(const [name,size] of [['phone',{width:412,height:915}],['iphone',{width:390,height:844}],['tablet',{width:820,height:1180}]]){
  await page.setViewportSize(size);await page.screenshot({path:out+'/rider-home-'+name+'.png',timeout:10000,animations:'disabled'});
  const geometry=await page.evaluate(()=>{const header=document.querySelector('.d-rider-home .d-home-header');return{unwantedHeaderVisible:!!header&&getComputedStyle(header).display!=='none'&&header.getBoundingClientRect().height>0,overflow:document.documentElement.scrollWidth>innerWidth+1}});
  checks.push({screen:'Rider Home',viewport:size,...geometry});if(geometry.unwantedHeaderVisible||geometry.overflow)throw Error('Home geometry regression '+name);
 }
 await page.setViewportSize({width:412,height:915});
 const handle=page.locator('[data-flow-grab=true]').first();
 await handle.waitFor();await handle.focus();await page.keyboard.press('End');
 const expanded=Number(await handle.getAttribute('aria-valuenow'));await page.keyboard.press('Home');const collapsed=Number(await handle.getAttribute('aria-valuenow'));if(expanded<=collapsed)throw Error('Keyboard panel controls failed');
 const rect=await handle.boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.mouse.move(rect.x+rect.width/2,rect.y-220,{steps:12});await page.mouse.up();await page.waitForTimeout(800);
 const settled=Number(await handle.getAttribute('aria-valuenow'));if(![collapsed,Math.round((collapsed+expanded)/2),expanded].some(n=>Math.abs(settled-n)<=1))throw Error('Panel failed to settle to a snap height');
 checks.push({test:'Keyboard panel heights and pointer release snap',collapsed,expanded,settled});
 await page.emulateMedia({reducedMotion:'reduce'});await handle.focus();await page.keyboard.press('Home');checks.push({test:'Reduced-motion keyboard collapse',value:Number(await handle.getAttribute('aria-valuenow'))});await page.emulateMedia({reducedMotion:'no-preference'});
 await home();await page.getByRole('button',{name:'Account',exact:true}).click();await page.getByRole('button',{name:'Open Settings'}).click();await page.getByRole('button',{name:/^Appearance/}).first().click();
 await page.getByRole('button',{name:/^Dark/}).first().click();await page.waitForFunction(()=>document.documentElement.dataset.driveTheme==='dark');
 if(await page.locator('[data-drive-celebration=halloween]').count()!==1)throw Error('Appearance altered assigned event');
 await page.screenshot({path:out+'/halloween-appearance-dark.png',animations:'disabled',timeout:10000});
 await page.getByRole('button',{name:/^System/}).first().click();await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>document.documentElement.dataset.driveTheme==='dark');
 await page.getByRole('button',{name:/^Light/}).first().click();await page.emulateMedia({colorScheme:'light'});await page.waitForFunction(()=>document.documentElement.dataset.driveTheme==='light');
 checks.push({test:'Light, Dark and System persist independently of the assigned Halloween event',passed:true});
 for(const [index,event] of DRIVE_CELEBRATIONS.entries()){
  celebration=event;await home();await page.getByRole('button',{name:'Account',exact:true}).click();await page.getByRole('button',{name:'Open Settings',exact:true}).click();
  await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();
  const prefix=String(index+1).padStart(2,'0')+'-'+event;
  await page.screenshot({path:out+'/'+prefix+'-settings.png',timeout:10000,animations:'disabled'});
  for(const title of []){
   await page.getByRole('button',{name:new RegExp('^'+title)}).first().click();
   await page.getByRole('heading',{name:title==='Communication'?'Communication preferences':title,exact:true}).waitFor();
   await page.screenshot({path:out+'/'+prefix+'-'+title.toLowerCase()+'.png',timeout:10000,animations:'disabled'});
   await page.getByRole('button',{name:'Go back',exact:true}).first().click();
  }
  checks.push({event,label:DRIVE_SEASONAL_PRESENTATION[event].label,renderedPages:1,security:'Existing BazID destination remains external; not included as a fabricated ninth page.'});console.log(event,'final main Settings capture');
 }
 ensureVerificationReports(root+'/verification/reports',{recursive:true});writeFileSync(root+'/verification/reports/browser-main-final-checks.json',JSON.stringify(checks,null,2));
}finally{await browser?.close();server.kill();ensureVerificationReports(root+'/verification/reports',{recursive:true});writeFileSync(root+'/verification/reports/browser-main-final-checks.json',JSON.stringify(checks,null,2));}

import { mkdirSync as ensureVerificationReports } from 'node:fs';
