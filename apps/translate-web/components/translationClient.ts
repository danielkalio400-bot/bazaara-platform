export type TranslationResult = {translation: string; source: string; target: string; machineTranslated: true; detectedLanguage?: {language: string; confidence?: number}};
export async function requestTranslation(text: string, source: string, target: string, signal: AbortSignal): Promise<TranslationResult> {
  if (!text.trim() || text.length > 5000 || target === 'auto') throw Error('Choose a target language and enter up to 5,000 characters.');
  const response = await fetch('/api/translate', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify({text, source, target}), signal});
  const result = await response.json() as TranslationResult & {message?: string};
  if (!response.ok || typeof result.translation !== 'string' || result.machineTranslated !== true || result.target !== target) throw Error(result.message || 'Translation failed.');
  return result;
}
export async function translationRequest(text: string, source: string, target: string, signal: AbortSignal) {
  return (await requestTranslation(text, source, target, signal)).translation;
}
