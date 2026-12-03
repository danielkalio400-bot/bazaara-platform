import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { sameOrigin } from '../_security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const operations = ['remove-object', 'remove-person', 'remove-background', 'replace-background', 'remove-reflection', 'remove-shadow', 'generative-fill'];
const MAX_PIXELS = 24_000_000;
const MAX_UPLOAD = 17_000_000;
const MAX_SOURCE = 8_000_000;
const MAX_RESULT = 16_000_000;
const formats: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' };

function endpoint() {
  try {
    const value = process.env.BAZAARA_IMAGE_EDIT_ENDPOINT?.trim();
    if (!value) return null;
    const url = new URL(value);
    if (url.username || url.password || url.hash || !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return null;
    return url;
  } catch { return null; }
}
function reply(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
class InvalidImage extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
async function decode(bytes: Buffer, mime: string, maxBytes: number) {
  const image = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
  let metadata;
  try { metadata = await image.metadata(); } catch (error) {
    if (error instanceof Error && /pixel limit/i.test(error.message)) throw new InvalidImage('Choose an image with at most 24 million pixels.', 413);
    throw new InvalidImage('The supplied image could not be decoded.');
  }
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_PIXELS) throw new InvalidImage('Choose an image with at most 24 million pixels.', 413);
  if (metadata.format !== formats[mime] || (metadata.pages ?? 1) !== 1) throw new InvalidImage('Use a still PNG, JPEG or WebP image with its correct media type.');
  try {
    // Full decoding and re-encoding reject truncated files and remove metadata.
    // Normalize losslessly so JPEG/WebP re-encoding cannot change untouched pixels.
    const normalized = await image.rotate().toColourspace('srgb').png().toBuffer({ resolveWithObject: true });
    if (normalized.data.length > maxBytes) throw new InvalidImage('The decoded image exceeds the upload limit.', 413);
    return normalized;
  } catch (error) {
    if (error instanceof InvalidImage) throw error;
    throw new InvalidImage('The supplied image could not be decoded.');
  }
}
async function selectedMask(bytes: Buffer, width: number, height: number) {
  const mask = await decode(bytes, 'image/png', MAX_SOURCE);
  if (mask.info.width !== width || mask.info.height !== height) throw new InvalidImage('The selection mask must match the image dimensions.');
  const { data, info } = await sharp(mask.data, { limitInputPixels: MAX_PIXELS, failOn: 'warning' }).toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  let selected = false;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i] !== data[i + 1] || data[i] !== data[i + 2] || data[i + 3] !== 255) throw new InvalidImage('Use an opaque grayscale selection mask.');
    if (data[i]! > 0) selected = true;
  }
  if (!selected) throw new InvalidImage('Select an area of the image before applying an edit.');
  return { image: mask.data, pixels: data };
}
async function compositeSelection(source: Buffer, edited: Buffer, mask: Buffer, width: number, height: number) {
  const [original, result] = await Promise.all([
    sharp(source, { limitInputPixels: MAX_PIXELS, failOn: 'warning' }).toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer(),
    sharp(edited, { limitInputPixels: MAX_PIXELS, failOn: 'warning' }).toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer(),
  ]);
  for (let i = 0; i < original.length; i += 4) {
    const weight = mask[i]!;
    if (weight === 0) continue;
    if (weight === 255) {
      result.copy(original, i, i, i + 4);
      continue;
    }
    // Blend feathered edges with premultiplied alpha, including background removal.
    const sourceAlpha = original[i + 3]! * (255 - weight);
    const resultAlpha = result[i + 3]! * weight;
    const alpha = sourceAlpha + resultAlpha;
    for (let channel = 0; channel < 3; channel++) original[i + channel] = alpha === 0 ? 0 : Math.round((original[i + channel]! * sourceAlpha + result[i + channel]! * resultAlpha) / alpha);
    original[i + 3] = Math.round(alpha / 255);
  }
  const output = await sharp(original, { raw: { width, height, channels: 4 }, limitInputPixels: MAX_PIXELS }).png().toBuffer();
  if (output.length > MAX_RESULT) throw new InvalidImage('The edited image exceeds the result limit.', 413);
  return output;
}
async function boundedBody(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new InvalidImage('Image and selection exceed the upload limit.', 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

export async function GET() {
  return NextResponse.json({ configured: endpoint() !== null, operations, videoEditing: false }, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reply('Use the editor on this site.', 403);
  const target = endpoint();
  if (!target) return reply('Connect an image editing service before applying AI cleanup. Your image has not been uploaded.', 503);
  if (Number(request.headers.get('content-length') || 0) > MAX_UPLOAD) return reply('Image and selection exceed the upload limit.', 413);
  let form: FormData;
  try {
    if (!request.body) return reply('Choose an image and selection.', 400);
    const bytes = await boundedBody(request.body, MAX_UPLOAD);
    form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
  } catch (error) {
    return reply(error instanceof InvalidImage ? error.message : 'Choose an image and selection.', error instanceof InvalidImage ? error.status : 400);
  }
  const allowed = ['image', 'mask', 'operation', 'prompt', 'confirmed'];
  if ([...form.keys()].some(key => !allowed.includes(key) || form.getAll(key).length !== 1)) return reply('The request contains unsupported or duplicate fields.', 400);
  const image = form.get('image'), mask = form.get('mask'), operation = form.get('operation'), instruction = form.get('prompt') ?? '', prompt = typeof instruction === 'string' ? instruction.trim() : null;
  if (!(image instanceof File) || !(mask instanceof File) || !formats[image.type] || mask.type !== 'image/png' || image.size > MAX_SOURCE || mask.size > MAX_SOURCE || !image.size || !mask.size || typeof operation !== 'string' || !operations.includes(operation) || prompt === null || prompt.length > 1000 || form.get('confirmed') !== 'true') return reply('Invalid image, mask, operation or confirmation.', 400);
  let source, selection;
  try {
    source = await decode(Buffer.from(await image.arrayBuffer()), image.type, MAX_SOURCE);
    selection = await selectedMask(Buffer.from(await mask.arrayBuffer()), source.info.width, source.info.height);
  } catch (error) {
    return reply(error instanceof InvalidImage ? error.message : 'Invalid image or selection.', error instanceof InvalidImage ? error.status : 400);
  }
  const body = new FormData();
  body.append('image', new Blob([new Uint8Array(source.data)], { type: 'image/png' }), 'selected-source');
  body.append('mask', new Blob([new Uint8Array(selection.image)], { type: 'image/png' }), 'selection.png');
  body.append('operation', operation);
  body.append('prompt', prompt);
  body.append('scope', 'selected-image-only');
  try {
    const response = await fetch(target, { method: 'POST', body, headers: { Accept: 'image/png,image/webp', ...(process.env.BAZAARA_IMAGE_EDIT_API_KEY ? { Authorization: `Bearer ${process.env.BAZAARA_IMAGE_EDIT_API_KEY}` } : {}) }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(60_000) });
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (!response.ok || !['image/png', 'image/webp'].includes(type || '') || Number(response.headers.get('content-length') || 0) > MAX_RESULT || !response.body) return reply('The editing service could not return a valid image. The original is preserved.', 502);
    const bytes = await boundedBody(response.body, MAX_RESULT), result = await decode(bytes, type!, MAX_RESULT);
    if (result.info.width !== source.info.width || result.info.height !== source.info.height) return reply('The editing service changed the image dimensions. The original is preserved.', 502);
    const output = await compositeSelection(source.data, result.data, selection.pixels, source.info.width, source.info.height);
    return new NextResponse(new Uint8Array(output), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline; filename="bazaara-edited-image.png"' } });
  } catch { return reply('Image editing is unavailable. Your original and selection are preserved.', 502); }
}
