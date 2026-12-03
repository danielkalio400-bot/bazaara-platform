import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
import {spawn} from 'node:child_process';
import {openSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.env.BAZAARA_SOURCE_ROOT;if(!root)throw Error('Set BAZAARA_SOURCE_ROOT.');
const out=root+'/verification/continuation-screenshots';mkdirSync(out,{recursive:true});
const {settingsSchema}=await import(root+'/services/platform-api/src/drive/settings.ts');
const servers=[],checks=[],errors=[];
function start(app,port){const child=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd:root+'/apps/'+app,env:process.env,stdio:['ignore',openSync('/tmp/'+app+'-qa.log','w'),openSync('/tmp/'+app+'-qa-error.log','w')]});servers.push(child);return 'http://127.0.0.1:'+port;}
const riderOrigin=start('drive-web',38160),opsOrigin=start('operations-web',38161);let browser;
try{
 for(const origin of [riderOrigin,opsOrigin]){let ready=false;for(let i=0;i<80;i++){try{if((await fetch(origin)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,150));}assert.ok(ready,origin+' did not start');}
 browser=await chromium.launch({executablePath:await chromiumBinary.executablePath(),headless:true,args:chromiumBinary.args});
 const page=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:2});page.on('pageerror',e=>errors.push(e.message));
 const now=new Date('2026-10-31T12:00:00Z');await page.clock.setFixedTime(now);
 const campaign={id:'fixture-campaign',title:'Reviewed celebration update',body:'An approved greeting for this isolated UI review.',terms:'No booking or payment is made by opening this greeting.',endsAt:'2026-11-01T00:00:00Z',version:2,websitePath:'/riders'};
 let enableCampaign=false,claimed=false,active=true,settings=settingsSchema.parse({promotions:true});const events=[];
 await page.route('**/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;let data={},status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':riderOrigin,'access-control-allow-credentials':'true','access-control-allow-headers':'content-type,idempotency-key','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'}});
  if(p==='/v1/drive/account')data={user:{id:'render-fixture-rider',displayName:'UI Review'}};
  else if(p==='/v1/drive/settings/RIDER')data={settings,version:1};
  else if(p==='/v1/drive/seasonal')data={release:null};
  else if(p==='/v1/drive/campaigns')data={campaigns:enableCampaign&&active&&(!url.searchParams.has('surface')||!claimed)?[campaign]:[]};
  else if(p.endsWith('/interaction')){const body=req.postDataJSON();events.push(body.event);const granted=body.event!=='CLAIMED'||!claimed;if(body.event==='CLAIMED')claimed=true;data={granted,campaign:granted?campaign:null};}
  else if(p==='/v1/drive/wallet')data={wallet:{availableMinor:0,currency:'NGN',status:'ACTIVE'},heldFareMinor:0,recentRides:[]};
  else if(p==='/v1/drive/readiness')data={bookingAvailable:false,rideClasses:[],message:'Live booking disabled for isolated visual review.'};
  else if(p==='/v1/drive/saved-places')data={places:[]};
  else if(p==='/v1/drive/profile/photo')data={photo:{hasApprovedPhoto:false,hasPendingPhoto:false,version:0}};
  else if(p==='/v1/drive/profile/summary')data={user:{displayName:'UI Review',createdAt:'2026-01-01T00:00:00Z',verificationLevel:'IDENTITY_VERIFIED'},completed:0,reliability:{score:null},feedback:{average:null,count:0},ratingBasis:'No test trips'};
  else if(p==='/v1/drive/safety-audio/active')data={ride:null,consented:false};
  else if(p==='/v1/drive/notifications'||p==='/v1/drive/support/notifications')data={notifications:[],unread:0};
  else if(p.includes('/sync/'))data={cursor:'0',topics:[],reset:false};
  else if(p==='/v1/drive/support')data={cases:[]};
  else if(p==='/v1/drive/website-links')data={links:{}};
  else {status=503;data={error:{message:'Not configured in this isolated fixture.'}};}
  await route.fulfill({status,json:data,headers:{'access-control-allow-origin':riderOrigin,'access-control-allow-credentials':'true'}}).catch(()=>{});
 });
 await page.goto(riderOrigin,{waitUntil:'domcontentloaded'});await page.getByRole('navigation',{name:'Rider navigation'}).waitFor();await page.waitForTimeout(1200);
 for(const [name,size] of [['phone',{width:412,height:915}],['iphone',{width:390,height:844}],['tablet',{width:820,height:1180}]]){
  await page.setViewportSize(size);const geometry=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,extraHeader:[...document.querySelectorAll('.d-rider-home .d-home-header')].some(e=>e.getBoundingClientRect().height>0)}));assert.equal(geometry.overflow,false);assert.equal(geometry.extraHeader,false);checks.push({screen:'Rider Home',viewport:name,...geometry});await page.screenshot({path:out+'/rider-home-'+name+'.png',animations:'disabled'});
 }
 await page.setViewportSize({width:412,height:915});enableCampaign=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.getByRole('dialog',{name:campaign.title}).waitFor();await page.getByRole('button',{name:'Read published terms',exact:true}).click();await page.getByText(campaign.terms,{exact:true}).waitFor();await page.screenshot({path:out+'/campaign-popup-phone.png',animations:'disabled'});await page.getByRole('button',{name:'Dismiss',exact:true}).click();await page.getByRole('dialog',{name:campaign.title}).waitFor({state:'detached'});assert.ok(events.includes('VIEWED'));assert.ok(events.includes('CLICKED'));checks.push({flow:'Campaign popup → terms → dismissal',events:[...events]});
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForTimeout(350);assert.equal(await page.getByRole('dialog',{name:campaign.title}).count(),0);
 await page.getByRole('navigation',{name:'Rider navigation'}).getByRole('button',{name:'Account',exact:true}).click();await page.getByRole('button',{name:'Open Settings'}).click();await page.getByRole('button',{name:/^Communication/}).first().click();await page.getByRole('button',{name:/^Lilly voice controls/}).click();
 for(const name of ['Seasonal Lilly greetings','Seasonal sound effects','Halloween scary effects'])assert.equal(await page.getByRole('switch',{name,exact:true}).getAttribute('aria-checked'),'false');
 await page.getByRole('switch',{name:'Seasonal sound effects',exact:true}).click();await page.getByRole('switch',{name:'Halloween scary effects',exact:true}).click();await page.getByRole('switch',{name:'Seasonal sound effects',exact:true}).click();assert.equal(await page.getByRole('switch',{name:'Halloween scary effects',exact:true}).isDisabled(),true);
 await page.emulateMedia({reducedMotion:'reduce'});await page.screenshot({path:out+'/lilly-controls-phone.png',animations:'disabled'});checks.push({flow:'Lilly optional controls and reduced motion',passed:true});
 const ops=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});ops.on('pageerror',e=>errors.push(e.message));
 await ops.route('**/api/operations/**',async route=>{
  const p=new URL(route.request().url()).pathname.replace('/api/operations','');let data={};
  if(p==='/v1/admin/drive/website')data={currentId:null,canPublish:true,revisions:[]};
  else if(p==='/v1/admin/drive/costumes')data={centres:[],packages:[],bookings:[]};
  else if(p==='/v1/admin/drive/campaigns')data={campaigns:[]};
  else if(p==='/v1/admin/drive/seasonal-audio')data={recordings:[]};
  else if(p==='/v1/admin/drive/seasonal/control')data={control:{market:'NG',suspended:true,version:1}};
  else if(p==='/v1/admin/drive/rides')data={rides:[]};
  else if(p==='/v1/drive/readiness')data={bookingAvailable:false,region:'NG',availabilityMode:'CLOSED',blockers:[]};
  await route.fulfill({json:data});
 });
 await ops.goto(opsOrigin+'/drive?section=website',{waitUntil:'domcontentloaded'});const section=ops.locator('section[aria-labelledby="drive-seasonal-audio-heading"]');await section.waitFor();await section.getByRole('button',{name:'Load recordings',exact:true}).click();await section.getByText('Upload a recording for review',{exact:true}).click();await section.screenshot({path:out+'/operations-audio-desktop.png',animations:'disabled'});
 await ops.getByRole('button',{name:'Load regional control',exact:true}).click();await ops.getByText('Seasonal visuals and audio are suspended.',{exact:true}).waitFor();checks.push({screen:'Operations regional rollback and audio upload',passed:true});
 assert.deepEqual(errors,[]);ensureVerificationReports(root+'/verification/reports',{recursive:true});writeFileSync(root+'/verification/reports/continuation-browser-checks.json',JSON.stringify({scope:'Rendered production builds using isolated API fixtures; not physical-device or real audio audibility tests',checks,errors},null,2));console.log('Browser checks PASS',checks.length);
}finally{await browser?.close();for(const s of servers)s.kill();}

import { mkdirSync as ensureVerificationReports } from 'node:fs';
