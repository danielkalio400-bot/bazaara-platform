export const release: 'unified-2026';
export type ProviderEnvironment = Record<string, string | undefined>;
export type TranslationInput = {text: string; source: string; target: string};
export type TranslationResult = {
  source: string;
  target: string;
  translation: string;
  machineTranslated: true;
  detectedLanguage?: {language: string; confidence?: number};
  release: string;
};
export function providerEndpoint(env?: ProviderEnvironment): URL | null;
export function validateTranslation(input: unknown): TranslationInput;
export function boundedText(source: Pick<Request | Response, 'headers' | 'body'>, limit?: number, timeoutMs?: number): Promise<string>;
export function translate(input: unknown, env?: ProviderEnvironment, signal?: AbortSignal): Promise<TranslationResult>;
