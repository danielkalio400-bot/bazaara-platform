export const release = 'unified-2026';
const failure = (message, status = 400) => Object.assign(new Error(message), {status});
export function providerEndpoint(env = process.env) {
  try {
    const url = new URL(env.BAZAARA_TRANSLATE_ENDPOINT || '');
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.hash || url.search || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) return null;
    return url;
  } catch { return null; }
}
export function validateTranslation(input) {
  const text = typeof input?.text === 'string' ? input.text : '';
  const source = typeof input?.source === 'string' ? input.source : 'auto';
  const target = typeof input?.target === 'string' ? input.target : '';
  if (!text.trim() || text.length > 5000 || !/^(auto|[a-z]{2,3}(?:-[a-z]{2})?)$/i.test(source) || !/^[a-z]{2,3}(?:-[a-z]{2})?$/i.test(target)) throw failure('Provide text (up to 5,000 characters) and a concrete target language.');
  return {text, source, target};
}
export async function boundedText(source, limit = 32768, timeoutMs = 15000) {
  const declared = source.headers.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > limit)) throw failure('Body is too large.', 413);
  if (!source.body) return '';
  const reader = source.body.getReader(), chunks = [];
  let bytes = 0, timedOut = false;
  const timer = setTimeout(() => { timedOut = true; void reader.cancel(); }, timeoutMs);
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (timedOut) throw failure('Body read timed out.', 408);
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw failure('Body is too large.', 413); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, bytes).toString('utf8');
  } finally { clearTimeout(timer); reader.releaseLock(); }
}
export async function translate(input, env = process.env, signal) {
  const {text, source, target} = validateTranslation(input);
  const endpoint = providerEndpoint(env);
  if (!endpoint) throw failure('Translation provider is not connected.', 503);
  const payload = {q: text, source, target, format: 'text'};
  if (env.BAZAARA_TRANSLATE_API_KEY) payload.api_key = env.BAZAARA_TRANSLATE_API_KEY;
  try {
    const response = await fetch(endpoint, {method: 'POST', headers: {'content-type': 'application/json', accept: 'application/json'}, body: JSON.stringify(payload), redirect: 'error', cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(13000)]) : AbortSignal.timeout(13000)});
    if (!response.ok) { await response.body?.cancel(); throw new Error('Provider rejected request'); }
    const result = JSON.parse(await boundedText(response));
    if (typeof result.translatedText !== 'string' || !result.translatedText.trim() || result.translatedText.length > 12000) throw new Error('Invalid provider result');
    const detected = result.detectedLanguage;
    const detectedLanguage = detected && typeof detected.language === 'string' && /^[a-z]{2,3}(?:-[a-z]{2})?$/i.test(detected.language) ? {language: detected.language, ...(typeof detected.confidence === 'number' && Number.isFinite(detected.confidence) && detected.confidence >= 0 && detected.confidence <= 100 ? {confidence: detected.confidence} : {})} : undefined;
    return {translation: result.translatedText, source, target, machineTranslated: true, ...(detectedLanguage ? {detectedLanguage} : {}), release};
  } catch { throw failure('The translation provider is unavailable or returned an invalid response.', 502); }
}
