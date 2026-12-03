/* Run against real 3005/3021 servers. BAZAARA_PLAYWRIGHT_PATH may point to an installed browser harness. */
const { chromium } = require(process.env.BAZAARA_PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let browser;
(async () => {
  browser = await chromium.launch({ executablePath: process.env.BAZAARA_CHROMIUM || undefined, headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const platform = process.env.BAZAARA_PLATFORM_TEST_ORIGIN || 'http://localhost:3005';
  const workspace = process.env.BAZAARA_WORKSPACE_TEST_ORIGIN || 'http://localhost:3021';
  const output = process.env.BAZAARA_SCREENSHOT_DIR;
  if(output) fs.mkdirSync(output, {recursive:true});
  const checks = [];
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, origin, marker] of [['platform', platform, '[data-platform-release="bazaara-unified-2026"]'], ['workspace', workspace, '[data-workspace-release="bazaara-unified-2026"]']]) {
      await page.goto(origin, { waitUntil: 'networkidle' });
      await page.locator(marker).waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const dimensions=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));
      assert.ok(dimensions.scroll <= dimensions.width + 1, `${name} overflow at ${width}: ${JSON.stringify(dimensions)}`);
      if(output) await page.screenshot({path:path.join(output,`bazaara-unified-${name}-${width}.png`),fullPage:true});
      checks.push(`${name}:${width}`);
    }
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(platform,{waitUntil:'networkidle'});
  await page.keyboard.press('Control+k');
  assert.equal(await page.getByRole('searchbox',{name:'Find a Bazaara app'}).evaluate(node=>node===document.activeElement),true);
  await page.getByRole('searchbox',{name:'Find a Bazaara app'}).fill('Chat');
  assert.equal(await page.locator('.directory-grid a').count(),1);
  assert.match(await page.locator('.directory-grid a').getAttribute('href'),/:3060/);
  await page.getByRole('searchbox',{name:'Find a Bazaara app'}).fill('not-a-real-product');
  await page.getByRole('heading',{name:'No matching apps.'}).waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('keydown')));
  await page.goto(workspace,{waitUntil:'networkidle'});
  await page.evaluate(()=>window.dispatchEvent(new Event('keydown')));
  await page.keyboard.press('Control+k');
  const appSearch=page.getByRole('searchbox',{name:'Find an app',exact:true});
  assert.equal(await appSearch.evaluate(node=>node===document.activeElement),true);
  await appSearch.fill('Chat');
  assert.equal(await page.locator('.product-card').count(),1);
  await page.getByRole('button',{name:'Pin Chat',exact:true}).click();
  await page.reload({waitUntil:'networkidle'});
  await page.getByRole('button',{name:/^Favorites/}).click();
  await page.getByRole('heading',{name:'Chat',exact:true}).waitFor();
  const launch=page.getByRole('link',{name:'Open Chat',exact:true});
  await launch.evaluate(node=>node.addEventListener('click',event=>event.preventDefault()));
  await launch.click();
  await page.getByRole('button',{name:'Recent',exact:true}).click();
  await page.getByRole('heading',{name:'Chat',exact:true}).waitFor();
  await page.getByRole('button',{name:'Switch to dark appearance'}).click();
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await page.locator('.workspace-shell').getAttribute('data-theme'),'dark');
  await page.getByRole('searchbox',{name:'Find an app',exact:true}).fill('no-such-application');
  await page.getByRole('heading',{name:'No apps found.'}).waitFor();
  await page.setViewportSize({width:390,height:900});
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await page.getByRole('dialog',{name:'Workspace navigation'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button',{name:'Open navigation',exact:true}).getAttribute('aria-expanded'),'false');
  await context.setOffline(true);
  await page.locator('.notice').filter({hasText:'You’re offline'}).waitFor();
  await context.setOffline(false);
  await page.getByRole('link',{name:/Sign in/}).evaluate(node=>{if(!node.href.includes('/bazid/sign-in'))throw Error('Sign-in must hand off to BazID');});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({responsive:checks,keyboard:'passed',favorites:'persisted',recent:'actual opened shortcut',appearance:'persisted',mobileDrawer:'passed',offline:'passed',runtimeErrors:errors}));
  await browser.close();
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>browser?.close());
