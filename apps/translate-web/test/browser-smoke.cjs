/* Run against a built Translate web server. Provider and speech fixtures are test-only. */
const {chromium}=require(process.env.BAZAARA_PLAYWRIGHT_PATH||'/opt/codex/runtimes/cua/lib/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const origin=process.env.TRANSLATE_TEST_ORIGIN||'http://127.0.0.1:3139';
const output=process.env.BAZAARA_SCREENSHOT_DIR||'/workspace/artifacts/unified-2026';
let browser;
(async()=>{
 browser=await chromium.launch({executablePath:process.env.BAZAARA_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 fs.mkdirSync(output,{recursive:true});
 let response=await context.request.get(origin);assert.match(await response.text(),/data-product-release="bazaara-unified-v17"/);
 response=await context.request.get(origin+'/api/translate');const status=await response.json();assert.equal(status.release,'unified-2026');assert.equal(status.configured,false);assert.equal(status.capabilities.offlinePacks,false);
 response=await context.request.post(origin+'/api/translate',{headers:{origin},data:{text:'Hello',source:'auto',target:'es'}});assert.equal(response.status(),503);assert.equal((await response.json()).translation,undefined);
 response=await context.request.post(origin+'/api/translate',{headers:{origin:'https://elsewhere.example'},data:{text:'Hello',source:'auto',target:'es'}});assert.equal(response.status(),403);
 response=await context.request.post(origin+'/api/translate',{headers:{origin},data:{text:'Hello',source:'es',target:'auto'}});assert.equal(response.status(),400);
 for(const width of [1440,768,390,320]){
  await page.setViewportSize({width,height:1000});await page.goto(origin,{waitUntil:'networkidle'});await page.locator('[data-product-release="bazaara-unified-v17"]').waitFor();
  await page.getByRole('button',{name:'Connect translation provider',exact:true}).waitFor();
  const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(size.scroll<=width+1,`Translate overflow at ${width}: ${JSON.stringify(size)}`);
  await page.screenshot({path:path.join(output,`bazaara-unified-translate-${width}.png`),fullPage:true});
  if(width<=760){await page.getByRole('combobox',{name:'Translation mode',exact:true}).selectOption('History');await page.getByRole('heading',{name:'Translation history',exact:true}).waitFor();await page.getByRole('combobox',{name:'Translation mode',exact:true}).selectOption('Text');}
 }
 await page.setViewportSize({width:1440,height:1000});
 let calls=[];let deferred;
 await page.route('**/api/translate',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{configured:true,release:'unified-2026'}});
  const body=route.request().postDataJSON();calls.push(body);
  if(body.text==='STALE'){await new Promise(r=>{deferred=r;});try{await route.fulfill({json:{translation:'OUTDATED RESULT',source:body.source,target:body.target,machineTranslated:true}});}catch{}return;}
  await route.fulfill({json:{translation:'Fixture translation '+body.text,source:body.source,target:body.target,machineTranslated:true,detectedLanguage:{language:body.source==='auto'?'en':body.source,confidence:99}}});
 });
 await page.addInitScript(()=>{
  window.__speech=[];class Recognition{start(){this.started=true;}stop(){this.stopped=true;}abort(){this.aborted=true;}}
  window.SpeechRecognition=class extends Recognition{constructor(){super();window.__speech.push(this);}};
 });
 await page.goto(origin+'/?q=Selected%20text&from=en&to=es',{waitUntil:'networkidle'});
 assert.equal(await page.getByRole('textbox',{name:'Text to translate'}).inputValue(),'Selected text');assert.equal(new URL(page.url()).searchParams.has('q'),false);assert.equal(calls.length,0);
 assert.equal(await page.evaluate(()=>window.__speech.length),0);
 const editor=page.getByRole('textbox',{name:'Text to translate'});
 await page.getByRole('button',{name:'Translate',exact:true}).click();await page.getByText('Fixture translation Selected text',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('bazaara-translate-recent-v8')),null);
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'History',exact:true}).click();
 const preference=page.getByRole('checkbox',{name:'Save translation history on this device'});assert.equal(await preference.isChecked(),false);await preference.check();
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Text',exact:true}).click();await editor.fill('Remember this');await page.getByRole('button',{name:'Translate',exact:true}).click();await page.getByText('Fixture translation Remember this',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bazaara-translate-recent-v8')).length),1);
 const other=await context.newPage();await other.goto(origin,{waitUntil:'networkidle'});await other.locator('.bz8-mode-tabs').getByRole('button',{name:'History',exact:true}).click();await other.getByRole('checkbox',{name:'Save translation history on this device'}).uncheck();await page.getByText('History is off.',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem('bazaara-translate-recent-v8')),null);await other.close();await page.locator('.bz8-mode-tabs').getByRole('button',{name:'History',exact:true}).click();await preference.check();await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Text',exact:true}).click();await editor.fill('Remember this');await page.getByRole('button',{name:'Translate',exact:true}).click();await page.getByText('Fixture translation Remember this',{exact:true}).waitFor();
 await page.getByRole('button',{name:'☆ Phrasebook',exact:true}).click();await page.getByRole('button',{name:'Save phrase',exact:true}).click();
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Phrasebook',exact:true}).click();await page.locator('.bs-phrase-list').getByText('Remember this',{exact:true}).waitFor();await page.getByRole('button',{name:'Clear phrasebook',exact:true}).click();assert.equal(await page.locator('.bs-phrase-list article').count(),0);
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'History',exact:true}).click();await preference.uncheck();assert.equal(await page.evaluate(()=>localStorage.getItem('bazaara-translate-recent-v8')),null);
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Text',exact:true}).click();await editor.fill('STALE');await page.getByRole('button',{name:'Translate',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.bz83-translate-go').textContent==='Translating…');
 await editor.fill('New input');deferred();await page.waitForTimeout(100);assert.equal(await page.getByText('OUTDATED RESULT',{exact:true}).count(),0);
 await page.getByRole('button',{name:'Voice',exact:true}).click();assert.equal(await page.evaluate(()=>window.__speech.at(-1).lang),'en');
 await page.evaluate(()=>window.__speech.at(-1).onerror({error:'not-allowed'}));await page.getByRole('alert').filter({hasText:'Microphone permission was denied'}).waitFor();
 await page.getByRole('button',{name:'Voice',exact:true}).click();await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Documents',exact:true}).click();assert.equal(await page.evaluate(()=>window.__speech.at(-1).aborted),true);assert.equal(await page.evaluate(()=>window.__speech.at(-1).onresult),null);
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Live',exact:true}).click();await page.getByRole('button',{name:'Conversation',exact:true}).click();
 await page.getByRole('button',{name:'🎙 Start',exact:true}).click();await page.evaluate(()=>window.__speech.at(-1).onresult({results:[Object.assign([{transcript:'Speaker A'}],{isFinal:true})],resultIndex:0}));await page.getByText('Fixture translation Speaker A',{exact:true}).waitFor();assert.deepEqual(calls.at(-1),{text:'Speaker A',source:'en',target:'es'});
 await page.evaluate(()=>window.__speech.at(-1).onend());await page.getByRole('button',{name:'Speak Spanish',exact:true}).click();await page.evaluate(()=>window.__speech.at(-1).onresult({results:[Object.assign([{transcript:'Speaker B'}],{isFinal:true})],resultIndex:0}));await page.getByText('Fixture translation Speaker B',{exact:true}).waitFor();assert.deepEqual(calls.at(-1),{text:'Speaker B',source:'es',target:'en'});await page.getByText('English · Machine translation',{exact:true}).waitFor();
 await page.locator('.bz83-live-language button').first().click();await page.locator('.gt5-lang-select').filter({hasText:/^Detect language$/}).click();assert.equal(await page.getByRole('button',{name:'Speak Spanish',exact:true}).isDisabled(),true);
 await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Offline',exact:true}).click();await page.getByText('No on-device language models are connected.',{exact:false}).waitFor();
 await page.route('**/api/items',route=>route.fulfill({json:{items:[{id:'saved-1',title:'Saved original',createdAt:new Date().toISOString(),body:'BZ_INTERNET_1|'+JSON.stringify({v:2,original:'Original kept exactly',translated:'Saved machine result',source:'en',target:'es',machineTranslated:true})}]}}));await page.locator('.bz8-mode-tabs').getByRole('button',{name:'Saved',exact:true}).click();await page.locator('.iw-item').getByText('Original kept exactly',{exact:true}).waitFor();await page.locator('.iw-item').getByText('Saved machine result',{exact:true}).waitFor();await page.locator('.iw-item').getByRole('button',{name:'Copy original',exact:true}).waitFor();
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,widths:[1440,768,390,320],checks:['SSR release','default no provider','origin/target guards','selected-text handoff','opt-in history/delete/cross-tab preference','phrasebook/delete','stale request cancellation','speech permission','speech cleanup','two-speaker concrete directions','offline unavailable','version 2 saved originals'],screenshots:output}));
 await browser.close();
})().catch(async e=>{console.error(e);if(browser)await browser.close();process.exitCode=1;});
