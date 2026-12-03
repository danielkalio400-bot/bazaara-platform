import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'/opt/codex/runtimes/cua/lib/node_modules/playwright');
const base=process.env.NEWS_BROWSER_ORIGIN||'http://127.0.0.1:3140';
const artifacts=process.env.NEWS_ARTIFACT_DIR||'/workspace/artifacts/unified-2026';
await mkdir(artifacts,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const errors=[];
try{
 for(const [name,viewport] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
  const page=await browser.newPage({viewport});page.on('pageerror',error=>errors.push(error.message));
  const feed=page.waitForResponse(response=>response.url().includes('/api/headlines'));
  await page.goto(base,{waitUntil:'domcontentloaded'});const response=await feed;assert.ok([200,503].includes(response.status()));
  assert.equal(await page.locator('body').getAttribute('data-product-release'),'bazaara-unified-v17');
  if(response.status()===503){await page.getByText('No stories here yet',{exact:true}).waitFor();assert.equal(await page.locator('.bz83-news-lead').count(),0);}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'News page must fit '+name+' viewport');
  await page.screenshot({path:artifacts+'/news-'+name+'.png',fullPage:true});await page.close();
 }
 // Disposable intercepted publisher records establish UI behavior only, not a working live feed/provider.
 const context=await browser.newContext({viewport:{width:390,height:844}});const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 const article=(id,title,source,sourceId,url,publishedAt='2026-10-08T10:00:00Z')=>({id,title,source,sourceId,url,publishedAt,updatedAt:'2026-10-08T11:00:00Z',description:'Disposable browser fixture publisher description.',category:'nigeria'});
 const articles=[article('fixture-a','Fixture Lagos council approves coastal transport plan','BBC News · Africa','bbc','https://www.bbc.com/news/fixture-a'),article('fixture-b','Fixture Lagos council approves new coastal transport plan','Punch Newspapers','punch','https://punchng.com/fixture-b/'),article('fixture-c','Fixture Abuja opens public library campus project','Punch Newspapers','punch','https://punchng.com/fixture-c/'),article('fixture-d','Fixture Enugu clinics extend weekend care service','Channels Television','channels','https://www.channelstv.com/fixture-d/')];
 await page.route('**/api/headlines?**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({articles,partial:true,retrievedAt:'2026-10-08T12:00:00Z'})}));
 await page.goto(base);await page.getByText('3 stories',{exact:true}).waitFor();assert.equal(await page.locator('.bz83-news-lead h2').textContent(),articles[0].title);
 await page.getByRole('button',{name:'Save story',exact:true}).first().click();
 await page.getByRole('button',{name:'Full coverage · 2 sources',exact:true}).click();
 const coverage=page.getByRole('dialog',{name:'Full coverage',exact:true});await coverage.waitFor();await coverage.getByRole('heading',{name:'Latest reports',exact:true}).waitFor();assert.equal(await coverage.locator('.bz83-coverage-list a').count(),1);assert.ok((await coverage.innerText()).includes('Published'));assert.ok((await coverage.innerText()).includes('Updated'));assert.ok((await coverage.innerText()).includes('Nova summaries'));
 await coverage.getByRole('button',{name:'Mark read',exact:true}).click();await coverage.getByRole('button',{name:'Reading notes',exact:true}).click();
 const notes=page.getByRole('dialog',{name:'Reading notes',exact:true});await notes.getByLabel('Collection',{exact:true}).fill('Fixture collection');await notes.getByLabel('Your notes',{exact:true}).fill('Keep this fixture note through a reset.');await notes.getByRole('button',{name:'Save reading notes',exact:true}).click();await coverage.getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.locator('.bz83-personalize').click();const prefs=page.locator('.bz83-interests');await prefs.getByRole('button',{name:'Technology',exact:true}).click();await prefs.getByRole('button',{name:'BBC News',exact:true}).click();await prefs.getByRole('checkbox',{name:'Use reading history for recommendations on this device',exact:true}).check();
 await prefs.getByRole('button',{name:'Clear reading history',exact:true}).click();let reading=await page.evaluate(()=>JSON.parse(localStorage.getItem('bazaara.flagship.v1.news-reading-v2')));assert.ok(reading.items.every(item=>item.readAt===''));assert.equal(reading.items[0].note,'Keep this fixture note through a reset.');
 await prefs.getByRole('button',{name:'Reset personalization',exact:true}).click();await page.waitForFunction(()=>{const value=JSON.parse(localStorage.getItem('bazaara-news-personal-v8'));return !value.historyEnabled&&value.topics.length===0&&value.publishers.length===0;});const personalized=await page.evaluate(()=>JSON.parse(localStorage.getItem('bazaara-news-personal-v8')));assert.equal(personalized.saved.length,1);assert.equal(personalized.hiddenSources.length,0);assert.equal(personalized.downrankTerms.length,0);assert.equal(personalized.region,'Nigeria');await prefs.getByRole('button',{name:'Close',exact:true}).click();
 await page.reload();await page.getByText('3 stories',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Unsave story',exact:true}).count(),1);reading=await page.evaluate(()=>JSON.parse(localStorage.getItem('bazaara.flagship.v1.news-reading-v2')));assert.equal(reading.items[0].collection,'Fixture collection');assert.equal(reading.items[0].note,'Keep this fixture note through a reset.');
 await page.getByLabel('News section',{exact:true}).selectOption('Sports');await page.getByRole('heading',{name:'Sports',exact:true}).waitFor();await page.getByLabel('News section',{exact:true}).selectOption('Saved');await page.getByRole('heading',{name:'Saved stories',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Unsave story',exact:true}).count(),1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,defaultScreenshots:['news-desktop.png','news-mobile.png'],fixtureChecks:['clustered cards','source perspectives','publication/update times','reading notes','history clear','reset preserves saved/notes','reload persistence','mobile section access','mobile fits','no browser errors']}));await context.close();
}finally{await browser.close();}
