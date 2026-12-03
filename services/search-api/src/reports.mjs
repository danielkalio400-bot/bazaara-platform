import { SearchError, cleanText, safeExternalUrl } from './search.mjs';
import { ownedRequest } from './owned.mjs';
export const REPORT_REASONS=Object.freeze(['inaccurate','unsafe','spam','broken','outdated','copyright','privacy']);
export function parseReport(raw) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new SearchError('INVALID_REPORT','Enter a result URL and report reason.');
  const url=safeExternalUrl(raw.url);
  if(!url)throw new SearchError('INVALID_REPORT_URL','Report a public HTTP or HTTPS result URL.');
  if(!REPORT_REASONS.includes(raw.reason))throw new SearchError('INVALID_REPORT_REASON','Choose a supported report reason.');
  const detail=raw.detail??raw.notes??'';
  if(typeof detail!=='string'||detail.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(detail))throw new SearchError('INVALID_REPORT_DETAIL','Report details must be at most 2000 characters of plain text.');
  return {url,reason:raw.reason,notes:detail.trim()};
}
/** Only explicitly submitted source URL/reason/notes leave this service; no query, IP or cookies. */
export async function submitReport(raw,options={}) {
  const body=parseReport(raw);
  const result=await ownedRequest('/v1/reports',{...options,body});
  if(typeof result.reportId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(result.reportId)||result.status!=='received'||typeof result.createdAt!=='string'||!Number.isFinite(Date.parse(result.createdAt)))throw new SearchError('REPORT_INVALID_RESPONSE','The report service did not confirm durable receipt. Please retry.',502);
  return {reportId:result.reportId,status:'received',createdAt:new Date(result.createdAt).toISOString(),message:cleanText(result.message,400)};
}
