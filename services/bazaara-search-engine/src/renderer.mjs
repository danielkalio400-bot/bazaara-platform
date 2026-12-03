import { fetchLimited, assertPublicHttpUrl } from './util.mjs';

export async function fetchPage(url, config, {headers={},validateUrl}={}) {
  const {response,bytes,finalUrl,durationMs}=await fetchLimited(url,{
    userAgent:config.userAgent,
    timeoutMs:config.requestTimeoutMs,
    maxBytes:config.maxHtmlBytes,
    allowPrivate:config.allowPrivateNetwork,
    headers,validateUrl,
  });
  const contentType=(response.headers.get('content-type')||'').toLowerCase();
  let html=bytes.toString('utf8');
  let rendered=false;

  const looksLikeJsShell = contentType.includes('text/html') &&
    html.length < 250_000 &&
    ((html.match(/<script\b/gi)||[]).length >= 5) &&
    html.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().length < 800;

  if (config.renderJs && looksLikeJsShell) {
    let browser;
    try {
      const { chromium } = await import('playwright');
      browser=await chromium.launch({headless:true});
      const context=await browser.newContext({userAgent:config.userAgent,serviceWorkers:'block',acceptDownloads:false});
      await context.route('**/*',async route=>{
        const request=route.request();
        if(request.method()!=='GET'||['image','media','font'].includes(request.resourceType()))return route.abort();
        try{
          await assertPublicHttpUrl(request.url(),config.allowPrivateNetwork);
          if(request.isNavigationRequest()&&validateUrl)await validateUrl(request.url());
          const fetched=await fetchLimited(request.url(),{userAgent:config.userAgent,timeoutMs:config.requestTimeoutMs,maxBytes:config.maxHtmlBytes,allowPrivate:config.allowPrivateNetwork,validateUrl:request.isNavigationRequest()?validateUrl:undefined});
          const contentType=fetched.response.headers.get('content-type')||'application/octet-stream';
          return route.fulfill({status:fetched.response.status,contentType,body:fetched.bytes});
        }catch{return route.abort();}
      });
      if(context.routeWebSocket)await context.routeWebSocket('**/*',socket=>socket.close());
      const page=await context.newPage();
      await page.goto(finalUrl,{waitUntil:'domcontentloaded',timeout:config.requestTimeoutMs});
      await page.waitForTimeout(Math.min(1500,config.requestTimeoutMs/4));
      html=await page.content();
      if(Buffer.byteLength(html)>config.maxHtmlBytes)throw new Error('Rendered document exceeds byte budget');
      if(validateUrl)await validateUrl(page.url());
      rendered=true;
    } catch (error) {
      // Fetch result remains usable. Playwright is deliberately optional.
      console.warn('[BazRender] JS rendering unavailable:', error.message);
    } finally {await browser?.close().catch(()=>{});}
  }

  return {response,html,rawBytes:bytes,finalUrl,durationMs,rendered,bytes:rendered?Buffer.byteLength(html):bytes.length};
}
