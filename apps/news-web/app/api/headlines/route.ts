import {NextRequest,NextResponse} from 'next/server';
import {loadHeadlines} from '../../../lib/feed-provider';
import {clusterArticles,diversifyClusters} from '../../../lib/news-model';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 try{
  const result=await loadHeadlines(req.nextUrl.searchParams.get('category')||'top');
  if(!result.articles.length)return NextResponse.json({...result,message:'Publisher feeds are unavailable. No headlines can be shown until a publisher feed responds.',release:'unified-2026'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  return NextResponse.json({...result,clusters:diversifyClusters(clusterArticles(result.articles)),clustering:'conservative-headline-time',release:'unified-2026'},{headers:{'Cache-Control':'public, s-maxage=180, stale-while-revalidate=180','X-Content-Type-Options':'nosniff'}});
 }catch(error){const status=(error as {status?:number}).status===400?400:503;return NextResponse.json({articles:[],message:status===400?'Unknown news category':'Publisher feeds are temporarily unavailable.',release:'unified-2026'},{status,headers:{'Cache-Control':'no-store'}});}
}
