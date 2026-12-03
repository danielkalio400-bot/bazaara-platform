import {chromium} from '@playwright/test';
import chromiumBinary from '@sparticuz/chromium';
import {spawn} from 'node:child_process';
import {mkdir,createWriteStream,openSync} from 'node:fs';
const root=process.env.BAZAARA_SOURCE_ROOT;if(!root)throw Error('Set BAZAARA_SOURCE_ROOT to your isolated source copy.');
const server=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','38159'],{cwd:root+'/apps/drive-site-web',env:process.env,stdio:['ignore',openSync('/tmp/bz-site-runtime.log','w'),openSync('/tmp/bz-site-runtime-error.log','w')]});
for(let i=0;i<50;i++){try{const r=await fetch('http://127.0.0.1:38159');if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE_PATH||await chromiumBinary.executablePath(),headless:true,args:chromiumBinary.args});
 let releaseState='approved';
 const page=await browser.newPage();page.on('console',msg=>console.log('browser',msg.type(),msg.text().slice(0,150)));page.on('pageerror',err=>console.log('pageerror',err.message));
 await page.clock.setFixedTime(new Date('2026-10-31T12:00:00Z'));
 await page.route('**/api/seasonal',route=>releaseState==='unavailable'?route.abort('internetdisconnected'):route.fulfill({json:{release:releaseState==='withdrawn'?null:{id:'fixture',version:1,event:'halloween',market:'NG',localDate:'2026-10-31',priority:0,state:'APPROVED'}}}));
 for(const [name,viewport] of [['desktop',{width:1440,height:1000}],['phone',{width:412,height:915}],['tablet',{width:820,height:1180}]]){
  await page.setViewportSize(viewport);await page.goto('http://127.0.0.1:38159',{waitUntil:'domcontentloaded'});
  await page.locator('[data-celebration=halloween]').waitFor();
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error(name+' overflows');
  await page.screenshot({path:root+'/WEBSITE-'+name+'.png',fullPage:false,animations:'disabled'});
  console.log(name,'rendered; seasonal root and viewport overflow checked');
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.reload({waitUntil:'domcontentloaded'});
 releaseState='unavailable';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForTimeout(300);if(await page.locator('[data-celebration=halloween]').count()!==1)throw Error('Valid offline release disappeared');console.log('Valid release retained on network failure');
 releaseState='withdrawn';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>!document.querySelector('[data-celebration]'));console.log('Open-page withdrawal restored default styling');
 console.log('Reduced-motion artwork animation:',await page.locator('.bw-hero-picture').evaluate(el=>getComputedStyle(el).animationName));
}finally{await browser?.close();server.kill()}
