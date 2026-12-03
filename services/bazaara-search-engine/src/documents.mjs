import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { promisify } from 'node:util';
import { parseHtml } from './parser.mjs';
import { freshnessScore, normalizeUrl, sha256, tokenize } from './util.mjs';

const execute=promisify(execFile);
export const DOCUMENT_FORMATS=['html','text','markdown','pdf'];

export function structuredText(data) {
  const fields=new Set(['name','headline','description','text','articleBody','keywords','sku','model','isbn','brand','author','publisher','address','streetAddress','addressLocality','addressRegion','addressCountry','postalCode','category','price','priceCurrency','availability','jobTitle','recipeIngredient','openingHours']);
  const text=[];let nodes=0,chars=0;
  const visit=(value,key='')=>{
    if(++nodes>1000||chars>30000)return;
    if(typeof value==='string'||typeof value==='number'){
      if(fields.has(key)){const part=String(value).slice(0,2000);text.push(part);chars+=part.length;}return;
    }
    if(Array.isArray(value)){for(const item of value.slice(0,100))visit(item,key);}
    else if(value&&typeof value==='object'){for(const [field,item] of Object.entries(value))if(field!=='@context')visit(item,field);}
  };
  visit(data);return [...new Set(text)].join(' ').slice(0,30000);
}

export function schemaTypes(data) {
  const found=new Set();let visited=0;
  const visit=value=>{
    if(++visited>1000||!value||typeof value!=='object')return;
    for(const type of [].concat(value['@type']||[]))if(typeof type==='string')found.add(type.toLowerCase());
    for(const item of Array.isArray(value)?value:Object.values(value))if(item&&typeof item==='object')visit(item);
  };
  visit(data);return found;
}

export function extractPlace(data) {
  const stack=[].concat(data||[]);let visited=0;
  while(stack.length&&visited++<1000){
    const value=stack.shift();if(!value||typeof value!=='object')continue;
    const types=[].concat(value['@type']||[]).map(type=>String(type).toLowerCase());
    if(types.some(type=>['place','localbusiness','restaurant','store','hotel','hospital','pharmacy','touristattraction','organization'].includes(type))&&(value.geo||value.address)){
      const address=typeof value.address==='string'?value.address:['streetAddress','addressLocality','addressRegion','postalCode','addressCountry'].map(key=>value.address?.[key]).filter(item=>typeof item==='string').join(', ');
      const latitude=Number(value.geo?.latitude),longitude=Number(value.geo?.longitude);
      const hasCoords=value.geo?.latitude!==undefined&&value.geo?.longitude!==undefined&&Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180;
      return {name:typeof value.name==='string'?value.name.slice(0,500):null,address:address?.slice(0,2000)||null,latitude:hasCoords?latitude:null,longitude:hasCoords?longitude:null,categories:types.filter(type=>type!=='organization').slice(0,10),telephone:typeof value.telephone==='string'?value.telephone.slice(0,100):null,openingHours:typeof value.openingHours==='string'?value.openingHours.slice(0,1000):Array.isArray(value.openingHours)?value.openingHours.filter(x=>typeof x==='string').slice(0,20):null};
    }
    for(const item of Array.isArray(value)?value:Object.values(value))if(item&&typeof item==='object')stack.push(item);
  }
  return null;
}

export function parseText(text,url,{title='',description='',language='',publishedAt=null,format='text'}={}) {
  const normalized=normalizeUrl(url);if(!normalized)throw new Error('Document requires an HTTP(S) source URL without credentials');
  const body=String(text).normalize('NFKC').replace(/\u0000/g,'').replace(/\r\n/g,'\n').trim();
  if(!body)throw new Error('Document contains no extractable text');
  if(body.length>500000)throw new Error('Extracted text exceeds 500000 characters');
  const heading=String(title||body.split(/\n/).find(line=>line.trim())||new URL(normalized).pathname).replace(/^#{1,6}\s*/,'').slice(0,500);
  return {url:normalized,canonical_url:normalized,domain:new URL(normalized).hostname,title:heading,description:String(description).slice(0,2000),body,language:String(language).slice(0,50),content_type:format==='pdf'?'application/pdf':format==='markdown'?'text/markdown':'text/plain',status_code:200,content_hash:sha256(`${heading}\n${body}`),published_at:publishedAt,fetched_at:new Date().toISOString(),word_count:tokenize(body).length,indexable:true,follow_links:false,is_news:false,is_video:false,is_product:false,is_book:false,quality_score:.5,freshness_score:freshnessScore(publishedAt),links:[],images:[]};
}

export async function extractDocument(bytes,url,{format='text',pdfExtractor=process.env.BAZAARA_PDFTOTEXT_PATH||'pdftotext',...metadata}={}) {
  if(!DOCUMENT_FORMATS.includes(format))throw new Error('Supported document formats: html, text, markdown, pdf');
  if(bytes.length>8000000)throw new Error('Document exceeds the 8 MB input limit');
  if(format==='pdf'){
    if(!Buffer.from(bytes).subarray(0,5).equals(Buffer.from('%PDF-')))throw new Error('PDF signature is missing');
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bazaara-pdf-'));
    try {
      await fs.chmod(dir,0o700);const input=path.join(dir,'input.pdf');await fs.writeFile(input,bytes,{mode:0o600});
      let output;
      try{output=await execute(pdfExtractor,['-enc','UTF-8','-nopgbrk',input,'-'],{timeout:15000,maxBuffer:1500000,windowsHide:true,encoding:'utf8'});}
      catch(error){throw new Error(error.code==='ENOENT'?'PDF extraction requires the trusted Poppler pdftotext executable; set BAZAARA_PDFTOTEXT_PATH to its installed path':'PDF text extraction failed or exceeded its 15-second/1.5 MB output budget');}
      return parseText(output.stdout,url,{...metadata,format});
    }finally{await fs.rm(dir,{recursive:true,force:true});}
  }
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new Error('Text/HTML/Markdown documents must be valid UTF-8');}
  if(format==='html')return parseHtml(text,url,200,'text/html');
  return parseText(text,url,{...metadata,format});
}
