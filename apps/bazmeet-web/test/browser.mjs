import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { MeetingStore } from '../../../services/bazmeet-api/src/store.mjs';
import { createServer } from '../../../services/bazmeet-api/src/server.mjs';

// Uses only disposable local fixtures. No real identity, notification or media provider is contacted.
const { chromium }=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const app=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const directory=mkdtempSync(join(tmpdir(),'bmeet-browser-'));
const screenshots=process.env.BMEET_ARTIFACT_DIR||join(directory,'screenshots');mkdirSync(screenshots,{recursive:true});
const secret='isolated-bmeet-browser-fixture-secret';
const store=new MeetingStore(join(directory,'rooms.sqlite'));
const meeting=store.create('fixture-host',{title:'BMeet browser gate'});
const stateServer=createServer({store,env:{PRODUCT_INTERNAL_SECRET:secret}});
const identity=http.createServer((req,res)=>{
 const signedIn=/(?:^|;\s*)bmeet_fixture_session=host(?:;|$)/.test(req.headers.cookie||'');
 res.writeHead(signedIn?200:401,{'content-type':'application/json'});
 res.end(JSON.stringify(signedIn?{user:{id:'fixture-host'}}:{}));
});
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let browser,web,logs='';
try {
 const statePort=await listen(stateServer),identityPort=await listen(identity),reservation=http.createServer();
 const webPort=await listen(reservation);await new Promise(resolve=>reservation.close(resolve));
 const base='http://127.0.0.1:'+webPort;
 web=spawn(process.execPath,[resolve(app,'../../node_modules/next/dist/bin/next'),process.env.BMEET_BROWSER_MODE||'start','-H','127.0.0.1','-p',String(webPort)],{cwd:app,env:{...process.env,PRODUCT_INTERNAL_SECRET:secret,PRODUCT_API_ORIGIN:'http://127.0.0.1:'+statePort,API_BASE_URL:'http://127.0.0.1:'+identityPort,NEXT_PUBLIC_BMEET_BASE_URL:base},stdio:['ignore','pipe','pipe']});
 for(const output of [web.stdout,web.stderr])output.on('data',chunk=>{logs=(logs+chunk.toString()).slice(-10000);});
 let ready=false;for(let attempt=0;attempt<150;attempt++){
  if(web.exitCode!==null)throw new Error('Next exited before the browser gate:\n'+logs);
  try{ready=(await fetch(base+'/api/capabilities',{signal:AbortSignal.timeout(1000)})).ok;}catch{}
  if(ready)break;await delay(200);
 }
 assert.ok(ready,'Next did not become ready:\n'+logs);
 console.log('BMeet isolated browser services ready.');
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const errors=[];
 const context=await browser.newContext({viewport:{width:1440,height:900},permissions:['camera','microphone']});
 await context.addCookies([{name:'bmeet_fixture_session',value:'host',url:base}]);
 const host=await context.newPage();host.on('pageerror',error=>errors.push(error.message));
 await host.goto(base+'/'+meeting.code,{waitUntil:'domcontentloaded',timeout:60000});await host.getByLabel('Your name',{exact:true}).fill('Fixture host');
 await host.getByRole('button',{name:'Ask to join',exact:true}).click();await host.getByRole('heading',{name:'Host controls',exact:true}).waitFor();
 assert.equal(await host.locator('body').getAttribute('data-product-release'),'bazaara-unified-v17');
 // Joining with devices off must not prevent an explicit device check inside the room.
 await host.getByRole('button',{name:'Check devices',exact:true}).click();await host.getByRole('button',{name:'Mute',exact:true}).waitFor();
 assert.equal(store.snapshot(meeting.code,'fixture-host').self.camera,true);
 await host.getByRole('button',{name:'Mute',exact:true}).click();await host.getByRole('button',{name:'Unmute',exact:true}).waitFor();
 const guestContext=await browser.newContext({viewport:{width:1440,height:900},permissions:['camera','microphone']});
 // A forged account-id cookie must not elevate this browser to host.
 await guestContext.addCookies([{name:'bazid_sub',value:'fixture-host',url:base}]);
 const guest=await guestContext.newPage();guest.on('pageerror',error=>errors.push(error.message));
 await guest.goto(base+'/'+meeting.code);await guest.getByLabel('Your name',{exact:true}).fill('Browser guest');
 await guest.getByRole('button',{name:'Check camera & microphone',exact:true}).click();
 await guest.getByText('Local preview enabled.',{exact:false}).waitFor();
 const tracks=await guest.locator('video').evaluate(video=>{window.bmeetCaptured=video.srcObject;return video.srcObject.getTracks().map(track=>track.kind);});
 assert.deepEqual(tracks.sort(),['audio','video']);
 await guest.getByRole('button',{name:'Ask to join',exact:true}).click();await guest.getByRole('heading',{name:'Your host will welcome you soon.',exact:true}).waitFor();
 assert.equal(await guest.getByRole('heading',{name:'Meeting chat',exact:true}).count(),0);
 const snapshot=()=>guest.evaluate(async code=>(await fetch('/api/meetings/'+code)).json(),meeting.code);
 const waiting=await snapshot();assert.equal(waiting.self.role,'GUEST');assert.equal(waiting.participants.length,1);assert.deepEqual(waiting.messages,[]);assert.deepEqual(waiting.reactions,[]);
 assert.equal((await guest.request.get(base+'/api/meetings')).status(),401);
 assert.equal((await guest.request.get(base+'/api/items')).status(),401);
 await host.getByRole('button',{name:'Admit',exact:true}).click();await guest.getByRole('heading',{name:'Meeting chat',exact:true}).waitFor();
 await host.getByLabel('Role for Browser guest',{exact:true}).selectOption('CO_HOST');await guest.getByRole('heading',{name:'Host controls',exact:true}).waitFor();
 assert.equal(await guest.getByRole('button',{name:'End for everyone',exact:true}).count(),0);
 const forbidden=await guest.evaluate(async code=>(await fetch('/api/meetings/'+code+'/actions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'end'})})).status,meeting.code);assert.equal(forbidden,403);
 const csrf=await guest.request.post(base+'/api/meetings/'+meeting.code+'/actions',{headers:{origin:'https://attacker.example'},data:{action:'hand',raised:true}});assert.equal(csrf.status(),403);
 await host.getByLabel('Role for Browser guest',{exact:true}).selectOption('PARTICIPANT');
 await guest.getByRole('heading',{name:'Host controls',exact:true}).waitFor({state:'hidden'});
 await guest.getByRole('button',{name:'Raise hand',exact:true}).click();await guest.getByRole('button',{name:'Lower hand',exact:true}).waitFor();
 await guest.getByLabel('Send reaction',{exact:true}).selectOption('👏');await host.getByLabel('Meeting reactions',{exact:true}).getByText('👏 Browser guest',{exact:true}).waitFor();
 await guest.getByLabel('Chat message',{exact:true}).fill('Guest chat persists.');await guest.getByRole('button',{name:'Send',exact:true}).click();
 await host.getByText('Guest chat persists.',{exact:true}).waitFor();
 assert.equal((await snapshot()).self.handRaised,true);
 for(const width of [1440,615,390,320]){
  await guest.setViewportSize({width,height:900});assert.ok(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await guest.screenshot({path:join(screenshots,'bmeet-finished-'+width+'.png'),fullPage:true});
 }
 console.log('PASS local media, waiting privacy, verified gateway/guest roles, chat, reactions, co-host/CSRF boundaries and responsive widths.');

 // An old admitted snapshot delivered after leave must not put the UI back in the room.
 let captured,release;
 const held=new Promise(resolve=>{captured=resolve;}),allow=new Promise(resolve=>{release=resolve;});
 await guest.route('**/api/meetings/'+meeting.code,async route=>{const response=await route.fetch();captured();await allow;try{await route.fulfill({response});}catch{}});
 await held;
 await guest.getByRole('button',{name:'Leave',exact:true}).click();await guest.getByRole('heading',{name:'You have left the meeting.',exact:true}).waitFor();release();await delay(300);
 assert.equal(await guest.getByRole('heading',{name:'Meeting chat',exact:true}).count(),0);
 assert.ok(await guest.evaluate(()=>window.bmeetCaptured.getTracks().every(track=>track.readyState==='ended')));
 await guest.unroute('**/api/meetings/'+meeting.code);

 await guest.getByRole('button',{name:'Return home',exact:true}).click();
 await guest.getByLabel('Meeting code or link',{exact:true}).fill(meeting.code);await guest.getByRole('button',{name:'Join a meeting ↗',exact:true}).click();
 await guest.getByRole('button',{name:'Ask to join',exact:true}).click();await guest.getByRole('heading',{name:'Your host will welcome you soon.',exact:true}).waitFor();
 await host.getByRole('button',{name:'Admit',exact:true}).click();await guest.getByRole('heading',{name:'Meeting chat',exact:true}).waitFor();
 await host.getByRole('button',{name:'Remove',exact:true}).click();await guest.getByRole('heading',{name:'You were removed from this meeting.',exact:true}).waitFor();
 const banned=await guest.evaluate(async code=>{
  const result=await fetch('/api/meetings/'+code+'/actions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'leave'})});
  const after=await result.json();const again=await fetch('/api/meetings/'+code+'/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({displayName:'Trying again'})});return {status:after.self.status,rejoin:again.status};
 },meeting.code);assert.deepEqual(banned,{status:'REMOVED',rejoin:403});
 host.once('dialog',dialog=>dialog.accept());await host.getByRole('button',{name:'End for everyone',exact:true}).click();await host.getByText('MEETING ENDED',{exact:true}).waitFor();
 assert.equal(store.snapshot(meeting.code,'fixture-host').self.microphone,false);

 const lateContext=await browser.newContext({permissions:['camera','microphone']}),late=await lateContext.newPage();
 const another=store.create('fixture-host',{title:'Cancellation gate'});
 await late.addInitScript(()=>{const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async constraints=>{const media=await original(constraints);window.bmeetLate=media;await new Promise(resolve=>setTimeout(resolve,1000));return media;};});
 await late.goto(base+'/'+another.code);await late.getByRole('button',{name:'Check camera & microphone',exact:true}).click();await late.waitForFunction(()=>Boolean(window.bmeetLate));
 await late.getByRole('button',{name:'Back',exact:true}).click();await late.waitForFunction(()=>window.bmeetLate.getTracks().every(track=>track.readyState==='ended'));
 assert.equal(await late.locator('video').count(),0);
 const denied=await lateContext.newPage();await denied.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Permission denied','NotAllowedError');};});
 await denied.goto(base+'/'+another.code);await denied.getByRole('button',{name:'Check camera & microphone',exact:true}).click();await denied.getByRole('alert').filter({hasText:'Permission denied'}).waitFor();
 assert.equal(await denied.locator('video').count(),0);assert.equal(await denied.getByRole('button',{name:'Turn camera on',exact:true}).isDisabled(),true);
 assert.deepEqual(errors,[]);
 console.log('PASS stale-poll leave, track teardown, removal-ban persistence, end-all, delayed media cancellation and permission-denial handling.');
} catch(error) {
 console.error(logs);throw error;
} finally {
 if(browser)await browser.close();
 if(web&&web.exitCode===null){web.kill('SIGTERM');await Promise.race([new Promise(resolve=>web.once('exit',resolve)),delay(5000)]);if(web.exitCode===null)web.kill('SIGKILL');}
 await Promise.all([new Promise(resolve=>stateServer.close(resolve)),new Promise(resolve=>identity.close(resolve))]);
 rmSync(directory,{recursive:true,force:true});
}
