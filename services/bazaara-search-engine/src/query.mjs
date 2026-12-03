import { normalizeQuery, searchTerms, tokenize } from './util.mjs';

// Query expansions are transparent dictionary rules, not a trained NLU model.
export const CONCEPTS = [
  ['phone','phones','smartphone','smartphones','mobile','mobiles'],
  ['cheap','affordable','budget','inexpensive'],
  ['camera','cameras','photography','photographic'],
  ['battery','batteries','endurance'],
  ['car','cars','automobile','automobiles','vehicle','vehicles'],
  ['job','jobs','employment','vacancy','vacancies'],
  ['buy','purchase','shop','shopping'],
  ['learn','learning','education','educational'],
];
const conceptMap=new Map(CONCEPTS.flatMap((group,i)=>group.map(word=>[word,`concept${i}`])));
export const semanticToken = token => conceptMap.get(token)||token;
export function expandTerms(terms) { return [...new Set(terms.flatMap(t=>CONCEPTS.find(x=>x.includes(t))||[t]))].slice(0,64); }

function dateValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time=Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===value?value:null;
}
function hostValue(value) {
  try {
    const host=new URL(`https://${value.replace(/^https?:\/\//,'')}`).hostname.replace(/^www\./,'').toLowerCase();
    return /^[a-z0-9.-]+$/.test(host)?host:null;
  } catch { return null; }
}

export function parseQuery(raw) {
  const normalized=normalizeQuery(raw).slice(0,2000);
  const operators={sites:[],excludedSites:[],phrases:[],excludedTerms:[],filetype:null,after:null,before:null,intitle:[],inurl:[],hasOr:false};
  const groups=[[]];
  const tokens=normalized.match(/-?(?:[a-z]+:)?"[^"]+"|[^\s]+/g)||[];
  for (const token of tokens) {
    if (token==='or') { operators.hasOr=true; if (groups.at(-1).length) groups.push([]); continue; }
    const neg=token.startsWith('-'); const value=neg?token.slice(1):token;
    const match=value.match(/^(site|filetype|after|before|intitle|inurl):(.*)$/);
    if (match) {
      const [,,operand]=match;
      const clean=operand.replace(/^"|"$/g,'');
      if (match[1]==='site') { const host=hostValue(clean); if(host) operators[neg?'excludedSites':'sites'].push(host); }
      if (match[1]==='filetype' && /^[a-z0-9]{1,12}$/.test(clean)) operators.filetype=clean;
      if (['after','before'].includes(match[1])) operators[match[1]]=dateValue(clean);
      if (['intitle','inurl'].includes(match[1]) && clean) operators[match[1]].push({value:clean,exclude:neg});
      continue;
    }
    const quoted=value.startsWith('"') && value.endsWith('"');
    const clean=quoted?value.slice(1,-1):value;
    if (neg) operators.excludedTerms.push(clean);
    else {
      groups.at(-1).push(clean);
      if (quoted) operators.phrases.push(clean);
    }
  }
  const text=groups.flat().join(' ');
  const terms=searchTerms(text);
  return {normalized,text,terms,expandedTerms:expandTerms(terms),groups:groups.filter(g=>g.length).map(g=>searchTerms(g.join(' '))),operators};
}

export function matchesOperators(row,parsed,{site,filetype,after,before,language}={}) {
  const o=parsed.operators;
  const domain=String(row.domain||'').toLowerCase().replace(/^www\./,'');
  const hostMatches=host=>domain===host || domain.endsWith(`.${host}`);
  if (o.sites.length && !o.sites.some(hostMatches)) return false;
  const explicitSite=site?hostValue(String(site)):null;
  if (explicitSite && !hostMatches(explicitSite)) return false;
  if (o.excludedSites.some(hostMatches)) return false;
  const text=normalizeQuery(`${row.title||''} ${row.description||''} ${row.body||''}`);
  if (!o.hasOr && o.phrases.some(phrase=>!text.includes(phrase))) return false;
  const tokens=new Set(tokenize(text));
  if (o.excludedTerms.some(term=>term.includes(' ')?text.includes(term):tokens.has(term))) return false;
  if (o.intitle.some(x=>normalizeQuery(row.title||'').includes(x.value)===x.exclude)) return false;
  if (o.inurl.some(x=>String(row.url||'').toLowerCase().includes(x.value)===x.exclude)) return false;
  const extension=(filetype&&filetype!=='any'?filetype:null)||o.filetype;
  if (extension) {
    const pathname=new URL(row.url).pathname.toLowerCase();
    if (!pathname.endsWith(`.${String(extension).toLowerCase()}`) && !String(row.content_type||'').toLowerCase().includes(String(extension).toLowerCase())) return false;
  }
  const a=dateValue(after||'')||o.after,b=dateValue(before||'')||o.before;
  const date=row.published_at ? Date.parse(row.published_at):NaN;
  if (a && (!Number.isFinite(date) || date<Date.parse(`${a}T00:00:00Z`))) return false;
  if (b && (!Number.isFinite(date) || date>=Date.parse(`${b}T00:00:00Z`))) return false;
  if (language && language!=='auto' && language!=='any' && String(row.language||'').split('-')[0]!==String(language).split('-')[0]) return false;
  // An explicit OR is a union of its alternatives; other ranker coverage rules
  // must not accidentally turn it into AND.
  if (o.hasOr && parsed.groups.length && !parsed.groups.some(group=>group.every(term=>tokens.has(term)) && o.phrases.filter(phrase=>searchTerms(phrase).every(term=>group.includes(term))).every(phrase=>text.includes(phrase)))) return false;
  return true;
}

export function understandQuery(query,{country=null,language=null}={}) {
  if(language==='auto'||language==='any')language=null;
  const parsed=parseQuery(query),q=parsed.text;
  let intent='web';
  if (/^[\d\s.+\-*/()%×÷^]+$/.test(q) && /[+*/×÷^()-]/.test(q)) intent='calculator';
  else if (/\b\d+(?:\.\d+)?\s*(?:km|kilometers?|meters?|miles?|cm|feet|kg|lb|celsius|fahrenheit)\s+(?:in|to)\b/.test(q)) intent='unit';
  else if (/^(?:time|current time)\s+(?:in|at)\b/.test(q)) intent='time';
  else if (/\b(?:usd|ngn|eur|gbp|jpy)\b.*\b(?:to|in)\b.*\b(?:usd|ngn|eur|gbp|jpy)\b/.test(q)) intent='currency';
  else if (/\b(?:weather|forecast|temperature)\b/.test(q)) intent='weather';
  else if (/\b(?:my|our)\s+(?:booking|invoice|file|document|email|message|payment|itinerary)\b/.test(q)) intent='private';
  else if (/\b(?:near me|nearest|directions|restaurants|pharmacy nearby|places in)\b/.test(q)) intent='places';
  else if (/\b(?:buy|price|shop|shopping|compare|sale|cost)\b/.test(q)) intent='shopping';
  else if (/\b(?:news|latest|breaking|today|update)\b/.test(q)) intent='news';
  else if (/\b(?:how to|how do|guide|tutorial)\b/.test(q)) intent='instructional';
  else if (/^(?:define|what is|what are|why|who is)\b/.test(q)) intent='knowledge';
  else if (/^(?:https?:\/\/|www\.)/.test(q) || /^[\w-]+\.(?:com|org|net|ng)(?:\/|$)/.test(q)) intent='navigation';
  const entities=[];
  for (const name of ['Samsung','Apple','Microsoft','Bazaara','Google','Nike']) if(new RegExp(`\\b${name}\\b`,'i').test(q)) entities.push({type:'brand',value:name,canonical:name});
  for (const name of ['Nigeria','United States','United Kingdom','Lagos','Abuja','Port Harcourt','Tokyo','London','New York']) if(new RegExp(`\\b${name}\\b`,'i').test(q)) entities.push({type:['Lagos','Abuja','Port Harcourt','Tokyo','London','New York'].includes(name)?'place':'country',value:name,canonical:name});
  const product=q.match(/\b(?:iphone|galaxy)\s+[a-z]?\d+(?:\s+(?:pro|ultra|max|plus)){0,2}/i); if(product) entities.push({type:'product',value:product[0]});
  const currency=q.match(/[$€£₦¥]\s?\d+(?:[.,]\d+)*/g); for(const value of currency||[]) entities.push({type:'amount',value});
  const detected=language||(/[\u0400-\u04ff]/.test(q)?'ru':/[\u0600-\u06ff]/.test(q)?'ar':/[\u4e00-\u9fff]/.test(q)?'zh':/[\u3040-\u30ff]/.test(q)?'ja':'und');
  return {normalizedQuery:parsed.normalized,searchText:parsed.text,language:detected,languageConfidence:language?'requested':detected==='und'?'unknown':'script',intent,entities,freshness:intent==='news'||intent==='weather',requiresAuthentication:intent==='private',requiresProvider:['currency','weather'].includes(intent),country:country||null,operators:parsed.operators,expansion:parsed.expandedTerms.filter(x=>!parsed.terms.includes(x))};
}
