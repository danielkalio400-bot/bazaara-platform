import { NextRequest } from 'next/server';
import { searchJson } from '../search/_gateway';
const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const reasons = new Set(['inaccurate','unsafe','spam','broken','outdated','copyright','privacy']);
export async function POST(req: NextRequest) {
  try {
    const originHeader = req.headers.get('origin');
    if (originHeader && new URL(originHeader).origin !== new URL(req.url).origin) return searchJson({ code:'INVALID_ORIGIN',message:'Submit a report from Bazaara Search.' },{status:403,headers});
    if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return searchJson({code:'INVALID_REPORT',message:'Submit the report as JSON.'},{status:415,headers});
    if (Number(req.headers.get('content-length') || 0) > 20_000) return searchJson({code:'REPORT_TOO_LARGE',message:'The report is too large.'},{status:413,headers});
    const text = await req.text();
    if (Buffer.byteLength(text,'utf8') > 20_000) return searchJson({code:'REPORT_TOO_LARGE',message:'The report is too large.'},{status:413,headers});
    let raw: Record<string,unknown>;
    try { raw=JSON.parse(text); } catch { return searchJson({code:'INVALID_REPORT',message:'The report JSON is invalid.'},{status:400,headers}); }
    if (!raw || typeof raw!=='object' || Array.isArray(raw) || typeof raw.url!=='string' || typeof raw.reason!=='string' || !reasons.has(raw.reason) || raw.detail!=null && (typeof raw.detail!=='string' || raw.detail.length>2000)) return searchJson({code:'INVALID_REPORT',message:'Enter a public result URL, supported reason and up to 2000 characters of details.'},{status:400,headers});
    let resultUrl: URL;
    try { resultUrl=new URL(raw.url); } catch { return searchJson({code:'INVALID_REPORT_URL',message:'Report a public HTTP or HTTPS result URL.'},{status:400,headers}); }
    if(!['http:','https:'].includes(resultUrl.protocol)||resultUrl.username||resultUrl.password) return searchJson({code:'INVALID_REPORT_URL',message:'Report a public HTTP or HTTPS result URL.'},{status:400,headers});
    const origin=new URL(process.env.BAZAARA_SEARCH_API || process.env.SEARCH_API_ORIGIN || 'http://127.0.0.1:4020');
    if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.search||origin.hash) return searchJson({code:'SEARCH_CONFIGURATION',message:'The report service is not configured.'},{status:503,headers});
    const response=await fetch(new URL('/v1/reports',origin.origin),{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10_000),headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({url:resultUrl.href,reason:raw.reason,detail:raw.detail??''})});
    if(!response.headers.get('content-type')?.includes('application/json')) return searchJson({code:'REPORT_INVALID_RESPONSE',message:'The report service returned an invalid response.'},{status:502,headers});
    const responseText=await response.text();
    if(responseText.length>20_000) return searchJson({code:'REPORT_INVALID_RESPONSE',message:'The report service returned an oversized response.'},{status:502,headers});
    let body: unknown;
    try { body=JSON.parse(responseText); } catch { return searchJson({code:'REPORT_INVALID_RESPONSE',message:'The report service returned invalid JSON.'},{status:502,headers}); }
    if(!body||typeof body!=='object'||Array.isArray(body))return searchJson({code:'REPORT_INVALID_RESPONSE',message:'The report service returned an invalid response.'},{status:502,headers});
    return searchJson(body,{status:response.status,headers});
  } catch (error) {
    return searchJson({code:'REPORT_UNAVAILABLE',message:error instanceof Error && ['TimeoutError','AbortError'].includes(error.name)?'The report service took too long. Please retry.':'The report could not be submitted. Please retry.'},{status:503,headers});
  }
}
