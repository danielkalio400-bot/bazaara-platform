import fs from 'node:fs/promises';
import path from 'node:path';
import { DOCUMENT_FORMATS, extractDocument, parseText, schemaTypes } from './documents.mjs';
import { normalizeUrl, sha256 } from './util.mjs';

const LIMITS={manifestBytes:8000000,records:1000,totalTextBytes:32000000,documentBytes:8000000};
const safetyLabels=['safe','unknown','explicit','suspicious','phishing','malware','deceptive'];
function string(value,name,max,required=false){
  if(value===undefined||value===null){if(required)throw new Error(`${name} is required`);return '';}
  if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw new Error(`${name} must be a bounded text value`);
  if(required&&!value.trim())throw new Error(`${name} is required`);return value.trim();
}
function date(value,name){if(!value)return null;if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))throw new Error(`${name} must be an ISO date`);return new Date(value).toISOString();}
function safeUrl(value,name,base){const normalized=normalizeUrl(value,base);if(!normalized||normalized.length>4000)throw new Error(`${name} must be a bounded credential-free HTTP(S) URL`);return normalized;}

export async function readCorpusManifest(file,{filesRoot}={}) {
  const manifest=await fs.realpath(file),stat=await fs.stat(manifest);
  if(!stat.isFile()||stat.size>LIMITS.manifestBytes)throw new Error('Corpus manifest must be a file no larger than 8 MB');
  const text=(await fs.readFile(manifest,'utf8')).replace(/^\uFEFF/,'');let records;
  try{records=/\.jsonl$/i.test(manifest)?text.split(/\r?\n/).filter(line=>line.trim()).map(line=>JSON.parse(line)):JSON.parse(text);}catch{throw new Error('Corpus manifest must contain valid JSON or JSONL');}
  if(records&&typeof records==='object'&&!Array.isArray(records))records=records.records;
  if(!Array.isArray(records)||!records.length||records.length>LIMITS.records)throw new Error('Corpus manifest must contain 1–1000 records');
  const root=await fs.realpath(filesRoot||path.dirname(manifest));
  const documents=[];const urls=new Set();let textBytes=0;
  for(let index=0;index<records.length;index++){
    try {
      const record=records[index];if(!record||typeof record!=='object'||Array.isArray(record))throw new Error('Record must be an object');
      if(record.indexPermission!==true)throw new Error('indexPermission:true is required to attest operator permission to index this source');
      if(!['public','ecosystem','private'].includes(record.visibility))throw new Error('Explicit visibility public, ecosystem or private is required');
      const url=safeUrl(record.url,'url');if(urls.has(url))throw new Error('Duplicate URL in this corpus manifest');urls.add(url);
      const ownerId=string(record.ownerId,'ownerId',200,record.visibility==='private'),tenantId=string(record.tenantId,'tenantId',200,record.visibility==='private');
      if(record.visibility!=='private'&&(ownerId||tenantId))throw new Error('Owner/tenant fields require private visibility');
      const license=string(record.license,'license',2000,record.visibility!=='private'),attribution=string(record.attribution,'attribution',2000,record.visibility!=='private');
      if(record.safety!==undefined&&!safetyLabels.includes(record.safety))throw new Error('Unknown safety label; omit it for unclassified content');
      const format=record.format||(record.file?({'.html':'html','.htm':'html','.txt':'text','.md':'markdown','.pdf':'pdf'}[path.extname(record.file).toLowerCase()]):'text');
      if(!DOCUMENT_FORMATS.includes(format))throw new Error('format must be html, text, markdown or pdf');
      const title=string(record.title,'title',500),description=string(record.description,'description',2000),language=string(record.language,'language',50),publishedAt=date(record.publishedAt,'publishedAt');
      let doc;
      if(record.file!==undefined){
        if(record.body!==undefined)throw new Error('Use either file or body, not both');
        const filename=string(record.file,'file',2000,true);if(path.isAbsolute(filename))throw new Error('file must be relative to the allowed corpus root');
        const local=await fs.realpath(path.resolve(root,filename));const relative=path.relative(root,local);
        if(relative.startsWith(`..${path.sep}`)||relative==='..'||path.isAbsolute(relative))throw new Error('Corpus file escapes the allowed root, including through a symbolic link');
        const fileStat=await fs.stat(local);if(!fileStat.isFile()||fileStat.size>LIMITS.documentBytes)throw new Error('Corpus document must be a file no larger than 8 MB');
        doc=await extractDocument(await fs.readFile(local),url,{format,title,description,language,publishedAt});
      }else{
        if(format==='pdf')throw new Error('PDF records require a file');
        const body=string(record.body,'body',500000,true);
        doc=format==='html'?await extractDocument(Buffer.from(body),url,{format}):parseText(body,url,{title,description,language,publishedAt,format});
      }
      if(title)doc.title=title;if(description)doc.description=description;if(language)doc.language=language;if(publishedAt)doc.published_at=publishedAt;
      if(record.structuredData!==undefined&&!Array.isArray(record.structuredData))throw new Error('structuredData must be an array');
      const structuredData=record.structuredData||doc.structured_data||[];
      if(JSON.stringify(structuredData).length>100000)throw new Error('structuredData exceeds 100000 characters');
      const types=schemaTypes(structuredData);
      const images=record.images||doc.images||[];if(!Array.isArray(images)||images.length>100)throw new Error('images must be an array of up to 100 image records');
      doc.images=images.map(image=>{
        if(!image||typeof image!=='object')throw new Error('Image must be an object');
        const visualSafety=image.visualSafety||image.safety||'unknown';if(!safetyLabels.includes(visualSafety))throw new Error('Unknown image safety label');
        const dimension=value=>{if(value===undefined||value===null)return null;if(!Number.isInteger(value)||value<1||value>100000)throw new Error('Image dimensions must be positive integers');return value;};
        return {url:safeUrl(image.url,'image URL',url),alt:string(image.alt,'image alt',500),title:string(image.title,'image title',500),width:dimension(image.width),height:dimension(image.height),visualSafety,license:string(image.license,'image license',2000)||null};
      });
      doc.is_news=record.isNews===true||types.has('newsarticle')||doc.is_news;doc.is_video=record.isVideo===true||types.has('videoobject')||doc.is_video;doc.is_product=record.isProduct===true||types.has('product')||doc.is_product;doc.is_book=record.isBook===true||types.has('book')||doc.is_book;
      doc.content_hash=sha256(`${doc.title}\n${doc.body}\n${JSON.stringify(structuredData)}`);
      doc.policy={visibility:record.visibility,ownerId:ownerId||null,tenantId:tenantId||null,safety:record.safety||'unknown',author:string(record.author,'author',300)||doc.author,structuredData};
      doc.provenance={method:'operator-import',sourceUrl:record.sourceUrl?safeUrl(record.sourceUrl,'sourceUrl'):url,license:license||null,attribution:attribution||null,importedAt:new Date().toISOString(),contentHash:doc.content_hash,format};
      // An explicit permission attestation never overrides a document noindex.
      doc.indexable=doc.indexable&&record.indexable!==false;
      textBytes+=Buffer.byteLength(doc.body)+Buffer.byteLength(JSON.stringify(structuredData));if(textBytes>LIMITS.totalTextBytes)throw new Error('Extracted corpus exceeds the 32 MB batch limit; split the manifest');
      documents.push(doc);
    }catch(error){throw new Error(`Corpus record ${index+1}: ${error.message}`);}
  }
  return {documents,summary:{records:documents.length,textBytes,public:documents.filter(doc=>doc.policy.visibility==='public').length,ecosystem:documents.filter(doc=>doc.policy.visibility==='ecosystem').length,private:documents.filter(doc=>doc.policy.visibility==='private').length,indexable:documents.filter(doc=>doc.indexable).length,formats:[...new Set(documents.map(doc=>doc.provenance.format))]}};
}

export async function importPreparedCorpus(prepared,indexer) {
  const db=indexer.db.db;let imported=0,indexable=0;
  db.exec('BEGIN IMMEDIATE');
  try {
    for(const doc of prepared.documents){const stored=await indexer.indexDocument(doc);imported++;if(stored.indexable)indexable++;}
    db.exec('COMMIT');return {...prepared.summary,imported,indexable,atomic:true};
  }catch(error){db.exec('ROLLBACK');throw new Error(`Corpus transaction rolled back; no records applied: ${error.message}`);}
}
