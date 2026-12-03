import {canonicalUrl,deduplicateArticles,diversifyArticles,publicHttps,stableId,type Article} from './news-model';
export type Topic='africa'|'world'|'business'|'technology'|'nigeria'|'sports'|'entertainment'|'science'|'health';
export type Source={id:string;label:string;url:string;category:Topic;articleHosts:string[]};
// Exact server-owned feed URLs; browser input cannot supply a feed or redirect destination.
export const SOURCES:Source[]=[
 {id:'bbc',label:'BBC News · Africa',url:'https://feeds.bbci.co.uk/news/world/africa/rss.xml',category:'africa',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · World',url:'https://feeds.bbci.co.uk/news/world/rss.xml',category:'world',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · Business',url:'https://feeds.bbci.co.uk/news/business/rss.xml',category:'business',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · Technology',url:'https://feeds.bbci.co.uk/news/technology/rss.xml',category:'technology',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · Sports',url:'https://feeds.bbci.co.uk/sport/rss.xml',category:'sports',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · Entertainment',url:'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',category:'entertainment',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · Science',url:'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',category:'science',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'bbc',label:'BBC News · Health',url:'https://feeds.bbci.co.uk/news/health/rss.xml',category:'health',articleHosts:['www.bbc.co.uk','www.bbc.com','bbc.co.uk','bbc.com']},
 {id:'punch',label:'Punch Newspapers',url:'https://punchng.com/feed/',category:'nigeria',articleHosts:['punchng.com','www.punchng.com']},
 {id:'premium-times',label:'Premium Times',url:'https://www.premiumtimesng.com/feed',category:'nigeria',articleHosts:['www.premiumtimesng.com','premiumtimesng.com']},
 {id:'channels',label:'Channels Television',url:'https://www.channelstv.com/feed/',category:'nigeria',articleHosts:['www.channelstv.com','channelstv.com']},
 {id:'daily-post',label:'Daily Post Nigeria',url:'https://dailypost.ng/feed/',category:'nigeria',articleHosts:['dailypost.ng','www.dailypost.ng']},
];
function decode(value:string){return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#(\d+)|#x([0-9a-f]+));/gi,(all,decimal,hex)=>{if(decimal||hex){const n=parseInt(decimal||hex,hex?16:10);return n>0&&n<0x110000?String.fromCodePoint(n):'';}return ({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':' '} as Record<string,string>)[all.toLowerCase()]||all;}).replace(/<[^>]*>/g,'').trim();}
function tag(xml:string,name:string){const match=new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`,'i').exec(xml);return match?decode(match[1]):'';}
function timestamp(value:string){return value&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():'';}
export function parseFeed(xml:string,source:Source):Article[]{
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Unsupported feed declaration');
 return Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)).slice(0,20).flatMap(match=>{
  const body=match[1],title=tag(body,'title'),url=canonicalUrl(tag(body,'link'));if(!title||!url||!source.articleHosts.includes(new URL(url).hostname))return [];
  const image=/<(?:media:thumbnail|media:content|enclosure)\b[^>]*\burl=["']([^"']+)["'][^>]*>/i.exec(body);
  return [{id:stableId(url),title:title.slice(0,240),description:tag(body,'description').slice(0,260),url,source:source.label,sourceId:source.id,publishedAt:timestamp(tag(body,'pubDate')),updatedAt:timestamp(tag(body,'updated')||tag(body,'atom:updated')||tag(body,'dcterms:modified')),category:source.category,image:image?publicHttps(decode(image[1])):undefined,author:tag(body,'dc:creator').slice(0,160)||tag(body,'author').slice(0,160),language:tag(xml,'language').slice(0,40)}];
 });
}
export async function boundedText(response:Response|Request,limit:number,timeoutMs=7000){
 const declared=response.headers.get('content-length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>limit)){await response.body?.cancel();throw Error('Body too large');}
 if(!response.body)return '';const reader=response.body.getReader(),chunks:Uint8Array[]=[];let bytes=0,timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;void reader.cancel();},timeoutMs);
 try{while(true){const {done,value}=await reader.read();if(timedOut)throw Error('Body timed out');if(done)break;bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw Error('Body too large');}chunks.push(value);}return new TextDecoder().decode(Buffer.concat(chunks,bytes));}finally{clearTimeout(timer);reader.releaseLock();}
}
export async function loadHeadlines(category:string,fetcher:typeof fetch=fetch){
 const allowed=['top','local',...new Set(SOURCES.map(source=>source.category))];if(!allowed.includes(category))throw Object.assign(Error('Unknown news category'),{status:400});
 const selected=category==='top'?SOURCES:category==='local'?SOURCES.filter(source=>source.category==='nigeria'):SOURCES.filter(source=>source.category===category);
 const results=await Promise.allSettled(selected.map(async source=>{const response=await fetcher(source.url,{redirect:'error',signal:AbortSignal.timeout(6500),cache:'no-store',headers:{'User-Agent':'BAZAARA-News/3.0 (+https://bazaara.com; publisher-linked RSS reader)','Accept':'application/rss+xml,application/xml,text/xml'}});if(!response.ok){await response.body?.cancel();throw Error('Feed unavailable');}const contentType=response.headers.get('content-type')||'';if(!/(?:xml|rss|atom)/i.test(contentType)){await response.body?.cancel();throw Error('Unexpected feed content type');}return parseFeed(await boundedText(response,1100000),source);}));
 const articles=diversifyArticles(deduplicateArticles(results.flatMap(result=>result.status==='fulfilled'?result.value:[])).sort((a,b)=>Date.parse(b.updatedAt||b.publishedAt||'1970-01-01')-Date.parse(a.updatedAt||a.publishedAt||'1970-01-01'))).slice(0,120);
 return {articles,retrievedAt:new Date().toISOString(),sources:selected.map(source=>source.label),partial:results.some(result=>result.status==='rejected'),availableSources:results.filter(result=>result.status==='fulfilled'&&result.value.length>0).length};
}
