export type Article = {
 id:string; title:string; description:string; url:string; source:string; sourceId?:string;
 publishedAt:string; updatedAt?:string; category:string; image?:string; author?:string; language?:string;
};
export type StoryCluster = {id:string; representative:Article; articles:Article[]; sourceCount:number};
const STOP=new Set(['the','and','for','from','with','that','this','into','after','before','over','under','news','latest','says','said','about','amid','will','have','has','are','was','were','new']);
export function headlineTokens(value:string){return [...new Set(value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(word=>word.length>2&&!STOP.has(word)))];}
export function publicHttps(value:string){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.hostname.includes('.')&&!/^(?:localhost|.*\.localhost|.*\.local|.*\.internal|\d[\d.]*|\[.*\])$/i.test(url.hostname)?url.href:'';}catch{return '';}}
export function canonicalUrl(value:string){const safe=publicHttps(value);if(!safe)return '';const url=new URL(safe);url.hash='';for(const key of [...url.searchParams.keys()])if(/^(?:utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key))url.searchParams.delete(key);url.searchParams.sort();return url.href;}
export function stableId(value:string){let hash=2166136261;for(const c of value){hash^=c.charCodeAt(0);hash=Math.imul(hash,16777619);}return 'story-'+(hash>>>0).toString(16);}
export function sourceKey(article:Article){return article.sourceId||article.source.replace(/\s*·.*$/,'').toLowerCase();}
export function safeArticle(value:unknown):value is Article{
 const a=value as Article;if(!a||typeof a!=='object')return false;
 return ['id','title','description','url','source','publishedAt','category'].every(k=>typeof (a as unknown as Record<string,unknown>)[k]==='string')&&!!a.title&&a.title.length<=240&&a.description.length<=1000&&!!canonicalUrl(a.url)&&(!a.publishedAt||Number.isFinite(Date.parse(a.publishedAt)))&&['sourceId','updatedAt','author','language'].every(k=>(a as unknown as Record<string,unknown>)[k]===undefined||typeof (a as unknown as Record<string,unknown>)[k]==='string')&&(!a.updatedAt||Number.isFinite(Date.parse(a.updatedAt)))&&(!a.image||!!publicHttps(a.image));
}
export function deduplicateArticles(articles:Article[]){
 const records=new Map<string,Article>();for(const article of articles){const url=canonicalUrl(article.url);if(!url)continue;const next={...article,id:stableId(url),url},previous=records.get(url);if(!previous||Date.parse(next.updatedAt||next.publishedAt||'1970-01-01')>Date.parse(previous.updatedAt||previous.publishedAt||'1970-01-01'))records.set(url,next);}
 return [...records.values()];
}
// Conservative headline/time matching, not semantic inference or a verification of the reporting.
export function sameEvent(a:Article,b:Article){
 const firstUrl=canonicalUrl(a.url),secondUrl=canonicalUrl(b.url);if(!firstUrl||!secondUrl)return false;
 if(firstUrl===secondUrl)return true;
 const first=Date.parse(a.publishedAt),second=Date.parse(b.publishedAt);
 if(!Number.isFinite(first)||!Number.isFinite(second)||Math.abs(first-second)>36*60*60*1000)return false;
 const left=headlineTokens(a.title),right=headlineTokens(b.title),common=left.filter(word=>right.includes(word));
 if(common.length<4)return false;
 const leftNumbers=left.filter(word=>/^\d+$/.test(word)),rightNumbers=right.filter(word=>/^\d+$/.test(word));
 if(leftNumbers.length&&rightNumbers.length&&!leftNumbers.some(word=>rightNumbers.includes(word)))return false;
 return common.length/(left.length+right.length-common.length)>=.55&&common.length/Math.min(left.length,right.length)>=.7;
}
export function clusterArticles(input:Article[]):StoryCluster[]{
 const clusters:StoryCluster[]=[];
 for(const article of deduplicateArticles(input)){
  // Every report must match every existing report, preventing chains that merge unrelated events.
  const cluster=clusters.find(group=>group.articles.every(other=>sameEvent(article,other)));
  if(cluster){cluster.articles.push(article);cluster.sourceCount=new Set(cluster.articles.map(sourceKey)).size;}
  else clusters.push({id:stableId(article.url),representative:article,articles:[article],sourceCount:1});
 }
 return clusters;
}
export function diversifyClusters(clusters:StoryCluster[]){
 const pending=[...clusters],ordered:StoryCluster[]=[],counts=new Map<string,number>();
 while(pending.length){const minimum=Math.min(...pending.map(group=>counts.get(sourceKey(group.representative))||0));const index=pending.findIndex(group=>(counts.get(sourceKey(group.representative))||0)===minimum);const [next]=pending.splice(index,1);ordered.push(next);const source=sourceKey(next.representative);counts.set(source,(counts.get(source)||0)+1);}
 return ordered;
}
export function diversifyArticles(articles:Article[]){return diversifyClusters(articles.map(article=>({id:article.id,representative:article,articles:[article],sourceCount:1}))).map(group=>group.representative);}
