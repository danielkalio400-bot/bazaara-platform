import test from 'node:test';
import assert from 'node:assert/strict';
import {loadModules} from './runtime.mjs';
const runtime=await loadModules(['news-model','feed-provider']);
const [model,provider]=runtime.modules;
test.after(runtime.dispose);
const story=(url,title,sourceId='bbc',publishedAt='2026-10-08T10:00:00Z')=>({id:url,url,title,source:sourceId,sourceId,publishedAt,description:'Publisher description.',category:'world'});
test('canonical duplicates merge; independent sources and publication metadata remain attached',()=>{
 const original=story('https://www.bbc.com/news/story?utm_source=rss#headline','Lagos council approves coastal transport plan');
 const copy={...original,url:'https://www.bbc.com/news/story?utm_source=mail',updatedAt:'2026-10-08T11:00:00Z'};
 const other=story('https://punchng.com/coastal-plan/','Lagos council approves new coastal transport plan','punch','2026-10-08T10:30:00Z');
 const groups=model.clusterArticles([original,copy,other]);assert.equal(groups.length,1);assert.equal(groups[0].articles.length,2);assert.equal(groups[0].sourceCount,2);assert.equal(groups[0].articles[0].url,'https://www.bbc.com/news/story');assert.equal(groups[0].articles[0].updatedAt,copy.updatedAt);
});
test('shared topics, conflicting dates/numbers and missing timestamps do not imply the same event',()=>{
 const a=story('https://www.bbc.com/news/a','Lagos council approves coastal transport plan');
 const shared=story('https://punchng.com/b','Lagos council debates education budget plan','punch');
 assert.equal(model.sameEvent(a,shared),false);
 assert.equal(model.sameEvent(a,{...a,url:'https://www.bbc.com/news/c',publishedAt:'2026-10-01T10:00:00Z'}),false);
 assert.equal(model.sameEvent(a,{...a,url:'https://www.bbc.com/news/d',publishedAt:''}),false);
 assert.equal(model.sameEvent(story('https://punchng.com/a','Lagos approves 2025 coastal transport budget plan'),story('https://punchng.com/b','Lagos approves 2026 coastal transport budget plan')),false);
});
test('complete-link matching avoids a transitive bridge and ranking interleaves available publishers',()=>{
 const a=story('https://www.bbc.com/news/a','alpha beta gamma delta epsilon eta theta');
 const bridge=story('https://punchng.com/b','gamma delta epsilon eta theta iota kappa','punch');
 const c=story('https://punchng.com/c','epsilon eta theta iota kappa lambda sigma','punch');
 assert.equal(model.sameEvent(a,bridge),true);assert.equal(model.sameEvent(bridge,c),true);assert.equal(model.sameEvent(a,c),false);assert.equal(model.clusterArticles([a,bridge,c]).length,2);
 const rows=[...Array.from({length:4},(_,i)=>story('https://www.bbc.com/news/x'+i,'BBC distinct report '+i)),story('https://punchng.com/news/y','Punch independent event','punch'),story('https://www.premiumtimesng.com/z','Premium independent event','premium')];
 const ranked=model.diversifyClusters(model.clusterArticles(rows));assert.deepEqual(ranked.slice(0,3).map(group=>group.representative.sourceId),['bbc','punch','premium']);assert.equal(ranked.length,6);
});
test('RSS extracts source author publication/update times; rejects foreign links and entity declarations',()=>{
 const xml='<rss><channel><language>en-GB</language><item><title><![CDATA[Lagos transport &amp; coastal plan]]></title><link>https://www.bbc.com/news/valid?utm_source=rss</link><description>&lt;b&gt;Publisher text&lt;/b&gt;</description><pubDate>Thu, 08 Oct 2026 10:00:00 GMT</pubDate><atom:updated>2026-10-08T11:00:00Z</atom:updated><dc:creator>Reporter</dc:creator><media:thumbnail url="https://127.0.0.1/pixel"/></item><item><title>Invalid foreign source</title><link>https://attacker.example/story</link></item></channel></rss>';
 const articles=provider.parseFeed(xml,provider.SOURCES[0]);assert.equal(articles.length,1);assert.equal(articles[0].sourceId,'bbc');assert.equal(articles[0].author,'Reporter');assert.equal(articles[0].publishedAt,'2026-10-08T10:00:00.000Z');assert.equal(articles[0].updatedAt,'2026-10-08T11:00:00.000Z');assert.equal(articles[0].description,'Publisher text');assert.equal(articles[0].image,'');assert.throws(()=>provider.parseFeed('<!DOCTYPE rss>'+xml,provider.SOURCES[0]));
});
test('feeds use fixed URLs with redirects forbidden and never fabricate unavailable articles',async()=>{
 let calls=0;const result=await provider.loadHeadlines('world',async(url,options)=>{calls++;assert.equal(url,'https://feeds.bbci.co.uk/news/world/rss.xml');assert.equal(options.redirect,'error');return new Response('Unavailable',{status:503});});assert.equal(calls,1);assert.deepEqual(result.articles,[]);assert.equal(result.partial,true);await assert.rejects(provider.loadHeadlines('https://attacker.example',()=>{throw Error('must not fetch');}),/Unknown news category/);
});
test('streamed byte cap works without content-length and stalled bodies time out',async()=>{
 await assert.rejects(provider.boundedText(new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(9));controller.enqueue(new Uint8Array(9));}})),16),/too large/);
 await assert.rejects(provider.boundedText(new Response(new ReadableStream({start(){}})),16,20),/timed out/);
 const result=await provider.loadHeadlines('world',async()=>new Response('x'.repeat(1100001),{headers:{'content-type':'application/rss+xml'}}));assert.deepEqual(result.articles,[]);assert.equal(result.partial,true);
});

test('the feed result cap retains available publishers even when one publisher supplies most newest reports',async()=>{
 const result=await provider.loadHeadlines('top',async url=>{const source=provider.SOURCES.find(row=>row.url===url);const timestamp=source.id==='bbc'?'Thu, 08 Oct 2026 12:00:00 GMT':'Wed, 07 Oct 2026 12:00:00 GMT';const items=Array.from({length:20},(_,i)=>`<item><title>Fixture report ${source.category} ${i}</title><link>https://${source.articleHosts[0]}/fixture/${source.category}/${i}</link><pubDate>${timestamp}</pubDate></item>`).join('');return new Response('<rss><channel>'+items+'</channel></rss>',{headers:{'content-type':'application/rss+xml'}});});
 assert.equal(result.articles.length,120);assert.equal(new Set(result.articles.map(article=>article.sourceId)).size,5);assert.deepEqual(result.articles.slice(0,5).map(article=>article.sourceId),['bbc','punch','premium-times','channels','daily-post']);
});
