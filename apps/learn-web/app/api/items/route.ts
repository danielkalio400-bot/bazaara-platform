/* BAZAARA_VERIFIED_PROXY_V1 */
import {verifiedUser} from '../../../../../packages/platform-sync/src/next-gateway';
import {NextRequest,NextResponse} from 'next/server';
const origin=process.env.PRODUCT_API_ORIGIN||'http://127.0.0.1:4048';
const secret=process.env.PRODUCT_INTERNAL_SECRET||'';
async function headers(req:NextRequest){return {'content-type':'application/json','x-bazaara-internal':secret,'x-bazaara-user':await verifiedUser(req)}}
export async function GET(req:NextRequest){const r=await fetch(origin+'/api/v1/items',{headers:await headers(req),cache:'no-store'});return new NextResponse(await r.text(),{status:r.status,headers:{'content-type':'application/json'}})}
export async function POST(req:NextRequest){const body=await req.text();const r=await fetch(origin+'/api/v1/items',{method:'POST',headers:await headers(req),body});return new NextResponse(await r.text(),{status:r.status,headers:{'content-type':'application/json'}})}
