import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const app=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const screenshots=process.env.BMAP_ARTIFACT_DIR||join(tmpdir(),'bazaara-bmap-v17-browser');mkdirSync(screenshots,{recursive:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Protocol and renderer fixtures exercise races and UI behavior without claiming
// to validate live geography, tiles, traffic, routing or an external provider.
const place={id:'plc_browser_fixture',name:'Isolated fixture place',lat:4.8,lon:7.0,offlineAllowed:true,provenance:{attribution:'Controlled browser fixture'}};
const layers=[{id:'fixture-style',name:'Fixture style failure',kind:'style',available:true,url:'https://fixture.invalid/fail.style',attribution:'Browser fixture',license:'Test only'}, {id:'fixture-raster',name:'Fixture raster',kind:'satellite',available:true,url:'https://fixture.invalid/{z}/{x}/{y}.png',attribution:'Browser fixture',license:'Test only'}, {id:'traffic',name:'Traffic',kind:'traffic',available:false,reason:'Connect a licensed traffic data source to enable this layer.'}];
const renderer=`window.bmapFixture={styles:[],locations:0};
class FixtureMap {
 constructor(){this.events={};this.sources={};this.layers={};this.style={version:8,sources:{},layers:[]};this.styleLoaded=true;this.terrain=null;window.bmapFixture.map=this;setTimeout(()=>this.emit('load'),20);}
 on(type,fn){(this.events[type]??=new Set()).add(fn);}off(type,fn){this.events[type]?.delete(fn);}once(type,fn){const once=event=>{this.off(type,once);fn(event);};this.on(type,once);}emit(type,event){for(const fn of [...this.events[type]||[]])fn(event);}remove(){this.events={};}
 getStyle(){return this.style;}isStyleLoaded(){return this.styleLoaded;}setStyle(value){this.style=value;this.styleLoaded=false;window.bmapFixture.styles.push(value);setTimeout(()=>{if(typeof value==='string'&&value.includes('fail.style')){this.emit('error',{error:Error('Fixture fetch failed')});return;}this.styleLoaded=true;this.emit('style.load');this.emit('idle');},30);}setPaintProperty(){}
 getBounds(){return {getWest:()=>170,getSouth:()=>-10,getEast:()=>190,getNorth:()=>10};}getZoom(){return 5;}flyTo(){}fitBounds(){}zoomIn(){}zoomOut(){}
 getSource(id){return this.sources[id];}addSource(id,value){this.sources[id]={...value,loaded:value.type==='geojson',setData(data){this.data=data;}};if(value.type!=='geojson')setTimeout(()=>{if(!this.sources[id])return;this.sources[id].loaded=true;this.emit('sourcedata',{sourceId:id});this.emit('idle');},50);}isSourceLoaded(id){return this.sources[id]?.loaded===true;}areTilesLoaded(){return Object.values(this.sources).every(source=>source.loaded);}
 addLayer(value){this.layers[value.id]=value;}getLayer(id){return this.layers[id];}removeLayer(id){delete this.layers[id];}removeSource(id){delete this.sources[id];}setTerrain(value){this.terrain=value;}getTerrain(){return this.terrain;}
}
class FixtureMarker{constructor(options){this.element=options?.element;}setLngLat(){return this;}addTo(){if(this.element)document.querySelector('.bzm-live-map')?.append(this.element);return this;}remove(){this.element?.remove();}}
window.maplibregl={Map:FixtureMap,Marker:FixtureMarker};`;
let web,browser,logs='';
try {
 const reservation=http.createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const base='http://127.0.0.1:'+port;
 web=spawn(process.execPath,[resolve(app,'../../node_modules/next/dist/bin/next'),process.env.BMAP_BROWSER_MODE||'start','-H','127.0.0.1','-p',String(port)],{cwd:app,env:{...process.env,BAZAARA_NEXT_DIST_DIR:process.env.BAZAARA_NEXT_DIST_DIR||'.next-v17-verified'},stdio:['ignore','pipe','pipe']});
 for(const output of [web.stdout,web.stderr])output.on('data',chunk=>{logs=(logs+chunk.toString()).slice(-10000);});
 let ready=false;for(let attempt=0;attempt<150;attempt++){if(web.exitCode!==null)throw Error('Next exited before browser tests:\n'+logs);try{ready=(await fetch(base,{signal:AbortSignal.timeout(1000)})).ok;}catch{}if(ready)break;await delay(200);}assert.ok(ready,'Next did not become ready:\n'+logs);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],keys=[],downloads=[];page.on('pageerror',error=>errors.push(error.message));page.on('download',download=>downloads.push(download));
 await page.addInitScript(()=>{
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:()=>window.bmapFixture.locations++}});
   const original=window.fetch.bind(window);window.mapDeferred={enabled:false,resolve:null,signal:null};
   window.fetch=(input,options={})=>{
     if(window.mapDeferred.enabled && String(input)==='/api/map/developer-keys' && options.method==='POST'){
       window.mapDeferred.signal=options.signal;return new Promise(resolve=>window.mapDeferred.resolve=()=>resolve(Response.json({key:{token:'bmap_stale_fixture_token'}})));
     }
     return original(input,options);
   };
 });
 await page.route('https://unpkg.com/**',route=>route.fulfill({contentType:route.request().url().endsWith('.css')?'text/css':'application/javascript',body:route.request().url().endsWith('.css')?'':renderer}));
 await page.route('**/api/**',async route=>{
   const request=route.request(),url=new URL(request.url());let data;
   if(url.pathname==='/api/map/layers')data={layers};
   else if(url.pathname==='/api/map/developer-keys'){
     if(request.method()==='POST'){const key={id:'key_fixture',name:request.postDataJSON().name,scopes:['places:read'],dailyQuota:1000,usage:[]};keys.push(key);data={key:{...key,token:'bmap_once_fixture_token'}};}else data={keys};
   }else if(url.pathname==='/api/map/collections')data={collections:[]};
   else if(url.pathname==='/api/map/offline/places'){
     assert.equal(url.searchParams.get('bbox'),'170,-10,-170,10');const payload=JSON.stringify({schema:'bmap-offline-places/1',expiresAt:new Date(Date.now()+86400000).toISOString(),places:[place]});
     data={id:'pack_browser_fixture',payload,sha256:createHash('sha256').update(payload).digest('hex'),records:1,excludedRecords:1,basemapTiles:false,routingGraph:false};
   }else if(url.pathname==='/api/map/autocomplete'||url.pathname==='/api/geocode'||url.pathname==='/api/map/search')data={places:[place]};
   else if(url.pathname==='/api/map/pins')data={pin:'Fixture location code'};
   else return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Unconfigured isolated fixture endpoint.'})});
   await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>Boolean(window.bmapFixture?.map));
 assert.equal(await page.locator('body').getAttribute('data-product-release'),'bazaara-unified-v17');assert.equal(await page.evaluate(()=>window.bmapFixture.locations),0);
 const trigger=page.getByRole('button',{name:'Map tools',exact:true});await trigger.click();const dialog=page.getByRole('dialog',{name:'BMap tools',exact:true});await dialog.waitFor();
 assert.ok(await page.locator('body').evaluate(body=>Array.from(body.children).filter(node=>!node.classList.contains('bm17-backdrop')).every(node=>node.inert)));
 assert.equal(await page.getByRole('button',{name:'Traffic · unavailable',exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'Fixture style failure',exact:true}).click();await dialog.getByRole('status').filter({hasText:'could not load'}).waitFor();assert.equal(await dialog.getByText('Fixture style failure loaded for this view.',{exact:true}).count(),0);
 await page.getByRole('button',{name:'Fixture raster',exact:true}).click();await dialog.getByText('Fixture raster loaded for this view.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Developer',exact:true}).click();await page.getByLabel('Developer key name',{exact:true}).fill('Browser fixture app');await page.getByRole('button',{name:'Create read-only key',exact:true}).click();await page.getByText('bmap_once_fixture_token',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Revoke',exact:true}).waitFor();
 // Trap both ends, then clear the one-time credential through Escape.
 await page.getByRole('button',{name:'Close map tools',exact:true}).focus();await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Revoke');await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Close map tools');
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await trigger.evaluate(button=>button===document.activeElement),true);assert.equal(await page.locator('[inert]').count(),0);
 await trigger.click();await dialog.waitFor();assert.equal(await page.getByText('bmap_once_fixture_token',{exact:true}).count(),0);
 await page.evaluate(()=>window.mapDeferred.enabled=true);await page.getByLabel('Developer key name',{exact:true}).fill('Delayed fixture app');await page.getByRole('button',{name:'Create read-only key',exact:true}).click();await page.waitForFunction(()=>Boolean(window.mapDeferred.resolve));await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>window.mapDeferred.signal.aborted),true);
 await trigger.click();await dialog.waitFor();await page.evaluate(()=>window.mapDeferred.resolve());await delay(100);assert.equal(await page.getByText('bmap_stale_fixture_token',{exact:true}).count(),0);assert.equal(await dialog.getByText('Loading…',{exact:true}).count(),0);
 await dialog.getByRole('button',{name:'Offline',exact:true}).click();await page.getByRole('button',{name:'Download places in this view',exact:true}).click();await dialog.getByText('Downloaded 1 licensed places; 1 restricted records excluded.',{exact:true}).waitFor();assert.equal(downloads.length,1);
 const payload=JSON.stringify({schema:'bmap-offline-places/1',expiresAt:new Date(Date.now()+86400000).toISOString(),places:[place]}),pack={payload,sha256:createHash('sha256').update(payload).digest('hex')};
 await dialog.locator('input[type=file]').setInputFiles({name:'fixture-snapshot.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))});await dialog.getByText('Checksum verified. Offline places are loaded for this session.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:place.name,exact:true}).click();await page.keyboard.press('Escape');await page.getByRole('heading',{name:place.name,exact:true}).waitFor();
 await trigger.click();await dialog.locator('input[type=file]').setInputFiles({name:'corrupt.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...pack,sha256:'0'.repeat(64)}))});await dialog.getByText('Snapshot checksum mismatch.',{exact:true}).waitFor();
 for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.ok(await dialog.evaluate(element=>{const box=element.getBoundingClientRect();return box.left>=0 && box.right<=innerWidth+1;}));
   await page.screenshot({path:join(screenshots,'bmap-tools-'+width+'.png'),fullPage:true});
 }
 await page.keyboard.press('Escape');assert.deepEqual(errors,[]);
 console.log('PASS BMap fixture browser: SSR release, layer failures/readiness, disabled feeds, inert/focus/Escape, one-time-token/stale-response boundaries, normalized date-line download, verified/corrupt imports and 1440/390/320px. Artifacts: '+screenshots);
}catch(error){console.error(logs);throw error;}finally{
 if(browser)await browser.close();if(web&&web.exitCode===null){web.kill('SIGTERM');await Promise.race([new Promise(resolve=>web.once('exit',resolve)),delay(5000)]);if(web.exitCode===null)web.kill('SIGKILL');}
}
