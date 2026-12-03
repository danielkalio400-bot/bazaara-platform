// A conservative local policy layer. It does not claim to replace a malware
// reputation feed or trained image/content moderation model.
const UNSAFE_SUGGESTION = /\b(?:porn(?:ography)?|xxx|rape|kill yourself|suicide method|how to make a bomb|credit card dump|buy stolen|racial slur)\b/i;
const PRIVATE_QUERY = /\b(?:my|our)\s+(?:invoice|booking|email|message|document|file|password|payment|account)|\b(?:password|otp|access token|secret key)\s*[:=]/i;
const EMAIL = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/;

export function safeSuggestion(value) {
  const text=String(value ?? '').trim();
  return text.length>=2 && text.length<=180 && !UNSAFE_SUGGESTION.test(text) && !PRIVATE_QUERY.test(text) && !EMAIL.test(text) && !/[\u0000-\u001f]/.test(text);
}

export function classifyDocument(doc, supplied={}) {
  const text=`${doc.title||''} ${doc.description||''} ${doc.body||''}`;
  const explicit=/\b(?:pornographic|pornography|adult explicit|xxx videos)\b/i.test(text);
  const known=['safe','unknown','explicit','suspicious','phishing','malware','deceptive'];
  const safety=known.includes(supplied.safety)?supplied.safety:(explicit?'explicit':'unknown');
  const words=text.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
  const frequencies=new Map(); for (const w of words) frequencies.set(w,(frequencies.get(w)||0)+1);
  const common=Math.max(0,...frequencies.values());
  const stuffing=words.length>100 && common/words.length>.2;
  const spam=Math.max(Number(supplied.spamScore)||0,stuffing?.65:0);
  if(supplied.visibility!==undefined&&!['public','ecosystem','private'].includes(supplied.visibility))throw new Error('Unsupported document visibility; refusing to publish an unrecognized scope');
  const visibility=supplied.visibility||'public';
  if (visibility==='private' && (!supplied.ownerId || !supplied.tenantId)) throw new Error('Private documents require ownerId and tenantId');
  return {visibility,ownerId:visibility==='private'?String(supplied.ownerId):null,tenantId:visibility==='private'?String(supplied.tenantId):null,safety,spamScore:Math.min(1,Math.max(0,spam)),author:String(supplied.author||doc.author||'').slice(0,300),structuredData:supplied.structuredData||doc.structured_data||[]};
}

export function eligibleDocument(row,{safe='moderate',privateScope=null}={}) {
  const visibility=row.visibility||'public';
  if (privateScope) {
    if (visibility!=='private' || row.owner_id!==privateScope.ownerId || row.tenant_id!==privateScope.tenantId) return false;
  } else if (visibility==='private') return false;
  if (['malware','phishing','deceptive'].includes(row.safety)) return false;
  if (safe!=='off' && row.safety==='explicit') return false;
  if (safe==='strict' && row.safety!=='safe') return false;
  if (Number(row.spam_score)>=.8) return false;
  return true;
}
