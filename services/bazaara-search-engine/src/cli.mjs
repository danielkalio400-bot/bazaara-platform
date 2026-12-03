import { config } from './config.mjs';
import { SearchDb } from './db.mjs';
import { Embeddings } from './embeddings.mjs';
import { Indexer } from './indexer.mjs';
import { BazCrawler } from './crawler.mjs';
import { recomputePageRank } from './pagerank.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { SearchEngine } from './search.mjs';
import { evaluateSearch } from './evaluate.mjs';

const db=new SearchDb(config.dbPath), embeddings=new Embeddings(config), indexer=new Indexer(db,embeddings,config), crawler=new BazCrawler(db,indexer,config);
const cmd=process.argv[2];
try {
  if (cmd==='seed') {
    const urls=process.argv.slice(3); if (!urls.length) throw new Error('Usage: npm run seed -- https://example.com [more URLs]');
    console.log(JSON.stringify({accepted:await crawler.seed(urls)},null,2));
  } else if (cmd==='crawl') console.log(JSON.stringify(await crawler.crawlBatch(Number(process.argv[3])||config.batchSize),null,2));
  else if (cmd==='pagerank') console.log(JSON.stringify(recomputePageRank(db,{}),null,2));
  else if (cmd==='status') console.log(JSON.stringify(db.status(),null,2));
  else if (cmd==='rebuild-lexical') console.log(JSON.stringify(db.rebuildLexicalIndex(),null,2));
  else if(cmd==='backup')console.log(JSON.stringify(db.backup(process.argv[3]||path.join(config.dataDir,'backups',`search-${Date.now()}.sqlite`)),null,2));
  else if(cmd==='evaluate'){
    if(!process.argv[3])throw new Error('Usage: node src/cli.mjs evaluate judgments.json');
    const cases=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
    if(!Array.isArray(cases)||cases.length>1000)throw new Error('Supply an array of up to1000 judged queries');
    console.log(JSON.stringify(await evaluateSearch(new SearchEngine(db,embeddings,config),cases,{k:Number(process.argv[4])||10}),null,2));
  }
  else throw new Error('Commands: seed | crawl | pagerank | status | rebuild-lexical | backup | evaluate');
} finally { db.close(); }
