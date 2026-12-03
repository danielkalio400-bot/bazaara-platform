// Read-only release gate. An indexed page or successful build is not requirement acceptance.
import {readFile,writeFile,access} from 'node:fs/promises';
import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const read=async file=>JSON.parse(await readFile(path.join(root,file),'utf8'));
const rows=await read('requirements/F01-F22-audit.json'),source=await read('requirements/source-pages.json');
const counts={},open=[];for(const row of rows){counts[row.status]=(counts[row.status]??0)+1;if(row.status!=='VERIFIED_COMPLETE')open.push({id:row.id,page:row.page,status:row.status,remaining:row.assessment});}
const blockers=[];
if(open.length)blockers.push(`${open.length} F01–F22 clauses are not VERIFIED_COMPLETE.`);
// A separately maintained requirement-level map must include every source page,
// including explicit reviewed non-requirement dispositions. Never infer it from an index.
let fullMap=null;try{fullMap=await read('requirements/full-page-acceptance.json');}catch{blockers.push('Full 208-page requirement-level acceptance map is missing.');}
if(fullMap){
 for(let page=1;page<=source.pageCount;page++){
  const record=fullMap.pages?.find(item=>item.page===page);
  if(!record||!['VERIFIED_COMPLETE','REVIEWED_NO_REQUIREMENT'].includes(record.status)||!record.reviewNote||!Array.isArray(record.evidence)||!record.evidence.length){blockers.push(`Source page ${page} lacks reviewed acceptance evidence.`);continue;}
  for(const evidence of record.evidence){if(typeof evidence!=='string'||path.isAbsolute(evidence)||evidence.split(/[\\/]/).includes('..')){blockers.push(`Source page ${page} contains an invalid evidence path.`);continue;}try{await access(path.join(root,evidence));}catch{blockers.push(`Source page ${page} evidence is missing: ${evidence}`);}}
 }
}
const result={releaseReady:blockers.length===0,sourcePageCount:source.pageCount,sourceSha256:source.sourceSha256,clauseCount:rows.length,clauseStatuses:counts,blockers,openClauses:open,scope:'Requirement gate only; never substitutes for production, provider, installer or device verification.'};
await writeFile(path.join(root,'verification/COMPLETION_GATE.json'),JSON.stringify(result,null,2)+'\n');
console.log(result.releaseReady?'Drive completion gate: READY':'Drive completion gate: BLOCKED');console.log(JSON.stringify({clauseStatuses:counts,blockers},null,2));process.exitCode=result.releaseReady?0:1;
