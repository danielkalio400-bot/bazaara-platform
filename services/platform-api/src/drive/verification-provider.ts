import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';

type Solution = 'PRESENCE' | 'DOCUMENT_SELFIE';
type IdentityDocument = { type: string; country: string };

export function requiredVerificationSolution(): Solution {
  return process.env.DRIVE_VERIFF_SOLUTION === 'DOCUMENT_SELFIE' ? 'DOCUMENT_SELFIE' : 'PRESENCE';
}

// The server-generated binding persists the session's solution across configuration changes.
export function sessionSolution(binding: string | null): Solution {
  return binding?.startsWith('idv-') ? 'DOCUMENT_SELFIE' : 'PRESENCE';
}

export function verificationConfig(solution = requiredVerificationSolution()) {
  const key = solution === 'DOCUMENT_SELFIE' ? process.env.DRIVE_VERIFF_IDV_API_KEY : process.env.DRIVE_VERIFF_PRESENCE_API_KEY;
  const secret = solution === 'DOCUMENT_SELFIE' ? process.env.DRIVE_VERIFF_IDV_SECRET : process.env.DRIVE_VERIFF_PRESENCE_SECRET;
  if (!['PRESENCE', 'DOCUMENT_SELFIE'].includes(process.env.DRIVE_VERIFF_SOLUTION ?? '') ||
      process.env.DRIVE_VERIFF_ENVIRONMENT !== 'LIVE' || !key || !secret) return null;
  try {
    const url = new URL(process.env.DRIVE_VERIFF_API_BASE || 'https://stationapi.veriff.com');
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search ||
        url.port && url.port !== '443' || !['stationapi.veriff.com', 'stationapi.veriff.me'].includes(url.hostname) ||
        url.pathname !== '/') return null;
    return { key, secret, base: url.origin };
  } catch {
    return null;
  }
}

export function presenceURL(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
        url.port && url.port !== '443' || !['magic.veriff.me', 'magic.veriff.com'].includes(url.hostname)) throw Error();
    return url.href;
  } catch {
    throw new AppError('PROVIDER_UNAVAILABLE', 'The live service returned an invalid session URL.', 503);
  }
}

export function reviewerPortalURL() {
  try {
    const url = new URL(process.env.DRIVE_VERIFF_REVIEWER_PORTAL_URL || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        url.port && url.port !== '443' || !/(^|\.)veriff\.(com|me)$/.test(url.hostname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function signedBodyValid(body: Buffer, sig: string | null, secret: string) {
  return Boolean(sig && /^[a-f0-9]{64}$/i.test(sig) &&
    timingSafeEqual(Buffer.from(sig, 'hex'), createHmac('sha256', secret).update(body).digest()));
}

async function request(binding: string, path: string, id?: string, body?: unknown): Promise<unknown> {
  const config = verificationConfig(sessionSolution(binding));
  if (!config) throw new AppError('CONFIGURATION_REQUIRED', 'Live verification is awaiting configuration.', 503);
  try {
    const response = await fetch(config.base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AUTH-CLIENT': config.key,
        ...(id ? { 'X-HMAC-SIGNATURE': createHmac('sha256', config.secret).update(id).digest('hex') } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || !response.body) throw Error();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        length += next.value.byteLength;
        if (length > 1_000_000) throw Error();
        chunks.push(next.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    const raw = Buffer.concat(chunks);
    if (!signedBodyValid(raw, response.headers.get('x-hmac-signature'), config.secret)) throw Error();
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw new AppError('PROVIDER_UNAVAILABLE', 'The live service could not confirm this request.', 503);
  }
}

export async function createVerification(binding: string) {
  const result = z.object({
    status: z.literal('success'),
    verification: z.object({ id: z.string().uuid(), url: z.string().url() }),
  }).parse(await request(binding, '/v1/sessions', undefined, { verification: { vendorData: binding } }));
  return { id: result.verification.id, url: presenceURL(result.verification.url) };
}

const decisionSchema = z.object({
  status: z.literal('success'),
  verification: z.object({
    id: z.string().uuid(),
    vendorData: z.string(),
    status: z.string(),
    code: z.number().int(),
    decisionTime: z.string().nullable().optional(),
    person: z.record(z.string(), z.unknown()).nullable(),
    document: z.record(z.string(), z.unknown()).nullable(),
  }).nullable(),
});

export function parseVerificationDecision(data: unknown, id: string, binding: string, startedAt: Date, identity: IdentityDocument) {
  const { verification } = decisionSchema.parse(data);
  if (!verification) return { status: 'PENDING', at: null };
  if (verification.id !== id || verification.vendorData !== binding) {
    throw new AppError('PROVIDER_UNAVAILABLE', 'The live result did not match this application.', 503);
  }

  const solution = sessionSolution(binding);
  if (solution === 'PRESENCE' &&
      [verification.person, verification.document].some(record => record && Object.values(record).some(value => value !== null))) {
    throw new AppError('CONFIGURATION_REQUIRED', 'This session requires a dedicated Presence integration.', 503);
  }
  const at = verification.decisionTime ? new Date(verification.decisionTime) : null;
  if (verification.status === 'approved' && verification.code === 9001) {
    if (!at || !Number.isFinite(at.getTime()) || at < startedAt || at.getTime() > Date.now() + 60_000) {
      throw new AppError('PROVIDER_UNAVAILABLE', 'The live decision time could not be confirmed.', 503);
    }
    if (solution === 'DOCUMENT_SELFIE') {
      const document = verification.document;
      if (!document?.type || !document.country || !verification.person ||
          !Object.values(verification.person).some(value => typeof value === 'string' && value.trim())) {
        throw new AppError('CONFIGURATION_REQUIRED', 'This session requires a dedicated Document + Selfie integration.', 503);
      }
      const documentType = identity.type === 'NATIONAL_ID' ? 'ID_CARD' : identity.type;
      if (document.type !== documentType || document.country !== identity.country) return { status: 'FAILED', at };
    }
    return { status: 'PASSED', at };
  }
  if (verification.status === 'review') {
    return { status: 'PENDING', at: null, notice: 'The verification provider is reviewing the session.' };
  }
  const failed = ['declined', 'expired', 'abandoned', 'resubmission_requested'].includes(verification.status);
  return { status: failed ? 'FAILED' : 'PENDING', at: failed && at && Number.isFinite(at.getTime()) ? at : null };
}

export async function checkVerification(id: string, binding: string, startedAt: Date, identity: IdentityDocument) {
  const data = await request(binding, '/v1/sessions/' + encodeURIComponent(id) + '/decision', id);
  return parseVerificationDecision(data, id, binding, startedAt, identity);
}
