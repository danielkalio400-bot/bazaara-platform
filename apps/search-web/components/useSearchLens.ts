'use client';

import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

export type LensMode = 'similar' | 'text' | 'objects';
export type LensResult = { labels: string[]; text: string; matches: { title: string; url: string }[] };
type LensOptions = { onNotice?: (message: string) => void };
type LensTask = { controller: AbortController; kind: 'import' | 'analysis'; timeout: ReturnType<typeof setTimeout> };

export const LENS_IMAGE_LIMIT = 8 * 1024 * 1024;
const RESPONSE_LIMIT = 160_000;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function cleanText(value: string, limit: number) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, limit);
}

function imageType(raw: string) { return (raw.split(';')[0] || '').trim().toLowerCase(); }

function checkedImage(file: File) {
  if (!IMAGE_TYPES.has(imageType(file.type))) throw new Error('Choose a PNG, JPEG, WebP or GIF image.');
  if (!file.size) throw new Error('That image is empty. Choose another image.');
  if (file.size > LENS_IMAGE_LIMIT) throw new Error('Choose an image no larger than 8 MB.');
  return file;
}

/** Imported images are fetched directly by the browser; links never become server fetch targets. */
export function lensImageUrl(value: string) {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('Enter a valid HTTPS image link.'); }
  if (url.protocol !== 'https:') throw new Error('Use an HTTPS image link.');
  if (url.username || url.password) throw new Error('Use an image link without a username or password.');
  url.hash = '';
  return url.href;
}

function resultUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export function sanitizeLensResult(value: unknown): LensResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('BazLens returned an invalid response.');
  const body = value as Record<string, unknown>;
  const labels = Array.isArray(body.labels) ? Array.from(new Set(body.labels
    .filter((item): item is string => typeof item === 'string')
    .map(item => cleanText(item, 160)).filter(Boolean))).slice(0, 20) : [];
  const text = typeof body.text === 'string' ? cleanText(body.text, 10_000) : '';
  const seen = new Set<string>();
  const matches: LensResult['matches'] = [];
  if (Array.isArray(body.matches)) {
    for (const item of body.matches) {
      if (!item || typeof item !== 'object' || typeof item.title !== 'string') continue;
      const url = resultUrl(item.url), title = cleanText(item.title, 300);
      if (!url || !title || seen.has(url)) continue;
      seen.add(url);
      matches.push({ title, url });
      if (matches.length === 8) break;
    }
  }
  if (!labels.length && !text && !matches.length) {
    throw new Error('BazLens did not return recognized text, objects or visual matches. Try another image or analysis mode.');
  }
  return { labels, text, matches };
}

/** Enforce the byte limit while reading, even when Content-Length is absent or false. */
export async function readLensResponse(response: Response, limit: number, signal: AbortSignal): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel().catch(() => {});
    throw new Error(limit === LENS_IMAGE_LIMIT ? 'The linked image is larger than 8 MB.' : 'BazLens returned too much data.');
  }
  if (!response.body) throw new Error('The response was empty.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const abort = () => { void reader.cancel(signal.reason).catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    while (true) {
      if (signal.aborted) throw signal.reason || new DOMException('Request cancelled.', 'AbortError');
      const part = await reader.read();
      if (signal.aborted) throw signal.reason || new DOMException('Request cancelled.', 'AbortError');
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        throw new Error(limit === LENS_IMAGE_LIMIT ? 'The linked image is larger than 8 MB.' : 'BazLens returned too much data.');
      }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } finally {
    signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}

export default function useSearchLens(options: LensOptions = {}) {
  const [lensOpen, updateLensOpen] = useState(false);
  const [lensMode, updateLensMode] = useState<LensMode>('similar');
  const [lensFile, updateLensFile] = useState<File | null>(null);
  const [lensPreview, updateLensPreview] = useState('');
  const [lensUrl, updateLensUrl] = useState('');
  const [lensLoading, setLensLoading] = useState(false);
  const [lensImporting, setLensImporting] = useState(false);
  const [lensError, setLensError] = useState('');
  const [lensResult, setLensResult] = useState<LensResult | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const mounted = useRef(false);
  const task = useRef<LensTask | null>(null);
  const selectedFile = useRef<File | null>(null);
  const selectedMode = useRef<LensMode>('similar');
  const currentUrl = useRef('');
  const open = useRef(false);
  const preview = useRef('');

  const revokePreview = useCallback(() => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = '';
  }, []);

  const cancelTask = useCallback(() => {
    const current = task.current;
    task.current = null;
    if (current) {
      clearTimeout(current.timeout);
      current.controller.abort();
    }
    if (mounted.current) { setLensLoading(false); setLensImporting(false); }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelTask(); revokePreview(); selectedFile.current = null; };
  }, [cancelTask, revokePreview]);

  const chooseLensFile = useCallback((candidate: File | undefined) => {
    if (!candidate) return;
    cancelTask();
    setLensError('');
    setLensResult(null);
    try {
      checkedImage(candidate);
      const nextPreview = URL.createObjectURL(candidate);
      revokePreview();
      preview.current = nextPreview;
      selectedFile.current = candidate;
      updateLensFile(candidate);
      updateLensPreview(nextPreview);
    } catch (error) {
      setLensError(error instanceof Error ? error.message : 'Could not open that image.');
    }
  }, [cancelTask, revokePreview]);

  const clearLens = useCallback(() => {
    cancelTask();
    revokePreview();
    selectedFile.current = null;
    currentUrl.current = '';
    updateLensFile(null);
    updateLensPreview('');
    updateLensUrl('');
    setLensResult(null);
    setLensError('');
  }, [cancelTask, revokePreview]);

  const closeLens = useCallback(() => {
    clearLens();
    open.current = false;
    updateLensOpen(false);
  }, [clearLens]);

  const setLensOpen = useCallback((next: SetStateAction<boolean>) => {
    const value = typeof next === 'function' ? next(open.current) : next;
    if (!value) { closeLens(); return; }
    open.current = true;
    updateLensOpen(true);
  }, [closeLens]);

  const setLensMode = useCallback((next: SetStateAction<LensMode>) => {
    const value = typeof next === 'function' ? next(selectedMode.current) : next;
    if (!['similar', 'text', 'objects'].includes(value) || value === selectedMode.current) return;
    cancelTask();
    selectedMode.current = value;
    updateLensMode(value);
    setLensResult(null);
    setLensError('');
  }, [cancelTask]);

  const setLensUrl = useCallback((next: SetStateAction<string>) => {
    const value = (typeof next === 'function' ? next(currentUrl.current) : next).slice(0, 4096);
    if (value === currentUrl.current) return;
    cancelTask();
    currentUrl.current = value;
    updateLensUrl(value);
    setLensResult(null);
    setLensError('');
  }, [cancelTask]);

  const startTask = useCallback((kind: LensTask['kind']) => {
    cancelTask();
    const controller = new AbortController();
    const current: LensTask = { controller, kind, timeout: setTimeout(() => controller.abort(new DOMException('Request timed out.', 'TimeoutError')), kind === 'import' ? 15_000 : 25_000) };
    task.current = current;
    setLensLoading(kind === 'analysis');
    setLensImporting(kind === 'import');
    setLensError('');
    setLensResult(null);
    return current;
  }, [cancelTask]);

  const finishTask = useCallback((current: LensTask) => {
    clearTimeout(current.timeout);
    if (!mounted.current || task.current !== current) return false;
    task.current = null;
    setLensLoading(false);
    setLensImporting(false);
    return true;
  }, []);

  const taskError = useCallback((current: LensTask, error: unknown) => {
    if (!mounted.current || task.current !== current) return;
    const timedOut = current.controller.signal.reason instanceof DOMException && current.controller.signal.reason.name === 'TimeoutError';
    const message = timedOut ? (current.kind === 'import' ? 'The image host took too long to respond. Try another link or upload the image.' : 'BazLens took too long to respond. Try again.')
      : error instanceof TypeError ? (current.kind === 'import' ? 'The image host did not allow direct loading. Upload the image instead.' : 'Could not reach BazLens. Try again when the service is available.')
        : error instanceof Error ? error.message : 'The image request failed. Try again.';
    setLensError(message);
  }, []);

  const importLensUrl = useCallback(async () => {
    if (task.current?.kind === 'import') return;
    let url: string;
    try { url = lensImageUrl(currentUrl.current); }
    catch (error) { cancelTask(); setLensError(error instanceof Error ? error.message : 'Enter a valid HTTPS image link.'); return; }
    const current = startTask('import');
    try {
      const response = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: current.controller.signal });
      if (!response.ok) { await response.body?.cancel(); throw new Error('The image host could not load that image. Upload it instead.'); }
      const type = imageType(response.headers.get('content-type') || '');
      if (!IMAGE_TYPES.has(type)) { await response.body?.cancel(); throw new Error('That link did not return a PNG, JPEG, WebP or GIF image.'); }
      const bytes = await readLensResponse(response, LENS_IMAGE_LIMIT, current.controller.signal);
      if (!mounted.current || task.current !== current) return;
      const file = new File([bytes as BlobPart], `linked-image.${type === 'image/jpeg' ? 'jpg' : type.slice(6)}`, { type });
      if (!finishTask(current)) return;
      chooseLensFile(file);
      latest.current.onNotice?.('Image imported. Choose Search image when you are ready to send it to BazLens.');
    } catch (error) { taskError(current, error); }
    finally { finishTask(current); }
  }, [cancelTask, chooseLensFile, finishTask, startTask, taskError]);

  const analyzeLens = useCallback(async () => {
    if (task.current?.kind === 'analysis') return;
    const file = selectedFile.current;
    if (!file) { setLensError('Choose an image first.'); return; }
    const current = startTask('analysis');
    try {
      const form = new FormData();
      form.append('image', file, file.name.slice(0, 90));
      form.append('mode', selectedMode.current);
      const response = await fetch('/api/lens/analyze', { method: 'POST', body: form, credentials: 'same-origin', cache: 'no-store', signal: current.controller.signal });
      const bytes = await readLensResponse(response, RESPONSE_LIMIT, current.controller.signal);
      let payload: unknown;
      try { payload = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('BazLens returned an invalid response.'); }
      if (!response.ok) {
        const message = payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string' ? cleanText(payload.message, 500) : '';
        throw new Error(message || 'BazLens analysis is unavailable.');
      }
      const result = sanitizeLensResult(payload);
      if (mounted.current && task.current === current) setLensResult(result);
    } catch (error) { taskError(current, error); }
    finally { finishTask(current); }
  }, [finishTask, startTask, taskError]);

  return {
    lensOpen, setLensOpen, lensMode, setLensMode, lensFile, lensPreview, lensUrl, setLensUrl,
    lensLoading, lensImporting, lensError, lensResult, chooseLensFile, importLensUrl,
    analyzeLens, clearLens, closeLens,
  };
}
