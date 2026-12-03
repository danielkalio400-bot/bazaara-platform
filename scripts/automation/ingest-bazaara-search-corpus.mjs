import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCorpusManifest, importPreparedCorpus } from '../../services/bazaara-search-engine/src/corpus.mjs';

export async function main(args=process.argv.slice(2)) {
  const allowed=new Set(['--manifest','--files-root','--data-dir','--dry-run','--help']);const options={};
  for(let index=0;index<args.length;index++){
    const arg=args[index];if(!allowed.has(arg))throw new Error(`Unknown argument: ${arg}`);
    if(arg==='--dry-run'||arg==='--help')options[arg]=true;
    else {if(!args[index+1]||args[index+1].startsWith('--'))throw new Error(`Missing value for ${arg}`);options[arg]=args[++index];}
  }
  if(options['--help']){console.log('node scripts/automation/ingest-bazaara-search-corpus.mjs --manifest corpus.json [--files-root permitted-files] [--data-dir index-directory] [--dry-run]\nEach record requires indexPermission:true, visibility, URL and file/body. Public/ecosystem records require license and attribution. Private records require ownerId and tenantId. Publisher content is not fetched; explicitly configured model embeddings may receive public/ecosystem text. Private content always uses local feature hashing.');return;}
  if(!options['--manifest'])throw new Error('--manifest is required');
  const prepared=await readCorpusManifest(path.resolve(options['--manifest']),{filesRoot:options['--files-root']});
  if(options['--dry-run']){console.log(JSON.stringify({...prepared.summary,validated:true,applied:false},null,2));return;}
  if(options['--data-dir'])process.env.BAZAARA_SEARCH_DATA=path.resolve(options['--data-dir']);
  else if(!process.env.BAZAARA_SEARCH_DATA)throw new Error('Set --data-dir or BAZAARA_SEARCH_DATA explicitly to select the intended owned index');
  const [{config},{SearchDb},{Embeddings},{Indexer}]=await Promise.all([import('../../services/bazaara-search-engine/src/config.mjs'),import('../../services/bazaara-search-engine/src/db.mjs'),import('../../services/bazaara-search-engine/src/embeddings.mjs'),import('../../services/bazaara-search-engine/src/indexer.mjs')]);
  const db=new SearchDb(config.dbPath);
  try{console.log(JSON.stringify(await importPreparedCorpus(prepared,new Indexer(db,new Embeddings(config),config)),null,2));}finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
