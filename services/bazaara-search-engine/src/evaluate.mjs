// Offline judgments are supplied by evaluators, never inferred from clicks.
export async function evaluateSearch(engine,cases,{k=10}={}){
  k=Math.max(1,Math.min(50,Number(k)||10));
  const evaluations=[];
  for(const item of cases){
    if(typeof item.query!=='string'||!Array.isArray(item.relevantUrls)||!item.relevantUrls.length)throw new Error('Each evaluation requires query and nonempty relevantUrls');
    const relevant=new Set(item.relevantUrls),start=performance.now();
    const response=await engine.search(item.query,{count:k,incognito:true,logQuery:false,...item.options});
    const results=response.results.slice(0,k),hits=results.filter(row=>relevant.has(row.url)).length;
    const first=results.findIndex(row=>relevant.has(row.url));
    const dcg=results.reduce((value,row,index)=>value+(relevant.has(row.url)?1/Math.log2(index+2):0),0);
    const ideal=Array.from({length:Math.min(relevant.size,k)},(_,index)=>1/Math.log2(index+2)).reduce((a,b)=>a+b,0);
    evaluations.push({precisionAtK:hits/k,recallAtK:hits/relevant.size,mrr:first<0?0:1/(first+1),ndcgAtK:ideal?dcg/ideal:0,latencyMs:performance.now()-start,resultCount:results.length});
  }
  const mean=key=>evaluations.length?evaluations.reduce((sum,item)=>sum+item[key],0)/evaluations.length:0;
  return {method:'offline-human-supplied-binary-relevance',cases:evaluations.length,k,precisionAtK:mean('precisionAtK'),recallAtK:mean('recallAtK'),mrr:mean('mrr'),ndcgAtK:mean('ndcgAtK'),averageLatencyMs:mean('latencyMs'),zeroResultRate:mean('resultCount')===0&&evaluations.length?1:evaluations.length?evaluations.filter(x=>!x.resultCount).length/evaluations.length:0};
}
