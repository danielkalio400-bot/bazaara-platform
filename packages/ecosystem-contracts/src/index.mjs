import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const RELEASE = 'ecosystem-v16';
export const DOMAIN_OWNERS = Object.freeze({
  bazid: ['identity', 'sessions', 'consent'],
  nova: ['model-routing', 'tool-execution'],
  bazlens: ['visual-processing'],
  translate: ['language-processing'],
  search: ['public-web-index'],
  news: ['articles', 'story-clusters'],
  bmap: ['places', 'geospatial-records'],
  mail: ['mailboxes'],
  message: ['conversations', 'delivery'],
  bicord: ['communities', 'channels'],
  cloud: ['objects', 'sync-metadata'],
  commerce: ['catalog', 'orders'],
  pay: ['payment-intents', 'ledger'],
  workspace: ['organization-membership', 'policies'],
  developer: ['projects', 'api-grants'],
  ecosystem: ['capabilities', 'integration-deliveries', 'ai-quota-metadata'],
});
export const EVENT_OWNERS = Object.freeze({
  FILE_UPLOADED: 'cloud', PHOTO_PROCESSED: 'cloud', ARTICLE_INGESTED: 'news', STORY_UPDATED: 'news',
  MAIL_RECEIVED: 'mail', MESSAGE_SENT: 'message', MESSAGE_DELIVERED: 'message', CHANNEL_CREATED: 'bicord',
  CART_CHECKED_OUT: 'commerce', ORDER_CREATED: 'commerce', PAYMENT_CAPTURED: 'pay', REFUND_COMPLETED: 'pay',
  API_KEY_CREATED: 'developer', WEBHOOK_DELIVERY_FAILED: 'developer', QUOTA_THRESHOLD_REACHED: 'ecosystem',
  AI_JOB_COMPLETED: 'nova', EMBEDDING_READY: 'nova', TRANSLATION_COMPLETED: 'translate',
  USER_NOTIFICATION_REQUESTED: 'ecosystem', MEDIA_SCAN_FAILED: 'cloud', SEARCH_REINDEX_REQUESTED: 'search',
});
export const BOUNDARIES = Object.freeze(['public', 'private', 'enterprise']);
export const sha256 = value => createHash('sha256').update(value).digest('hex');

export class EcosystemError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}
export const requireThat = (condition, code, message, status = 400) => {
  if (!condition) throw new EcosystemError(code, message, status);
};
export const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const identifier = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value);
export function exactKeys(value, keys) {
  requireThat(isRecord(value) && Object.keys(value).every(key => keys.includes(key)), 'INVALID_REQUEST', 'Unsupported request fields.');
}

/** This belongs only in a trusted server connector after BazID and domain authorization. */
export function signWorkload(secret, { issuer, subject, workspace = null, scopes = [], method, path, body = '', expiresIn = 30, now = Date.now() }) {
  requireThat(typeof secret === 'string' && Buffer.byteLength(secret) >= 32, 'INVALID_KEY', 'A workload key of at least 32 bytes is required.');
  requireThat(identifier(issuer) && identifier(subject) && (!workspace || identifier(workspace)), 'INVALID_CONTEXT', 'Invalid workload identity context.');
  requireThat(Number.isInteger(expiresIn) && expiresIn > 0 && expiresIn <= 60, 'INVALID_CONTEXT', 'Workload tokens last at most 60 seconds.');
  const payload = Buffer.from(JSON.stringify({ aud: 'bazaara-ecosystem-v1', iss: issuer, sub: subject, workspace,
    scopes, method, path, body_sha256: sha256(body), exp: Math.floor(now / 1000) + expiresIn, jti: randomUUID() })).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
}

export function verifyWorkload(keys, token, { method, path, body = '', now = Date.now() }) {
  const fail = () => { throw new EcosystemError('UNAUTHORIZED', 'A valid, scoped workload signature is required.', 401); };
  if (typeof token !== 'string' || token.length > 8192) return fail();
  const parts = token.split('.');
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/u.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/u.test(parts[1])) return fail();
  let claims;
  try { claims = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch { return fail(); }
  if (!isRecord(claims) || !identifier(claims.iss)) return fail();
  const key = keys[claims.iss]; if (!key || typeof key.secret !== 'string' || Buffer.byteLength(key.secret) < 32) return fail();
  const expected = createHmac('sha256', key.secret).update(parts[0]).digest();
  const supplied = Buffer.from(parts[1], 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return fail();
  const time = Math.floor(now / 1000);
  if (claims.aud !== 'bazaara-ecosystem-v1' || claims.method !== method || claims.path !== path || claims.body_sha256 !== sha256(body)
      || !identifier(claims.sub) || !identifier(claims.jti) || (claims.workspace !== null && !identifier(claims.workspace))
      || !Number.isInteger(claims.exp) || claims.exp <= time || claims.exp > time + 60
      || !Array.isArray(claims.scopes) || claims.scopes.length > 32 || claims.scopes.some(scope => typeof scope !== 'string' || !key.scopes.includes(scope))) return fail();
  return Object.freeze(claims);
}

export function authorize(claims, scope) {
  requireThat(claims.scopes.includes(scope), 'FORBIDDEN', 'This workload does not have the required capability.', 403);
}
export function boundaryContext(claims, boundary, prefix) {
  requireThat(BOUNDARIES.includes(boundary), 'INVALID_BOUNDARY', 'Select a public, private or enterprise data boundary.');
  authorize(claims, `${prefix}:${boundary}`);
  if (boundary === 'enterprise') requireThat(identifier(claims.workspace), 'WORKSPACE_REQUIRED', 'Enterprise operations require a verified workspace context.', 403);
  return boundary === 'public' ? 'public' : boundary === 'private' ? `private:${claims.sub}` : `enterprise:${claims.workspace}`;
}

export function validateEvent(input, claims) {
  exactKeys(input, ['id', 'type', 'schema_version', 'entity_id', 'boundary', 'idempotency_key', 'data']);
  requireThat(identifier(input.id) && identifier(input.entity_id) && identifier(input.idempotency_key), 'INVALID_EVENT', 'Events require stable IDs and an idempotency key.');
  requireThat(input.schema_version === 1 && EVENT_OWNERS[input.type] === claims.iss, 'DOMAIN_OWNERSHIP', 'The publisher must own this versioned event type.', 403);
  const namespace = boundaryContext(claims, input.boundary, 'events:publish');
  exactKeys(input.data, ['version', 'status', 'changed_fields', 'source_refs', 'object_ref']);
  requireThat(Object.keys(input.data).length > 0 && Buffer.byteLength(JSON.stringify(input.data)) <= 4096, 'INVALID_EVENT', 'Events contain compact references, not content bodies.');
  if (input.data.version !== undefined) requireThat(Number.isInteger(input.data.version) && input.data.version >= 1, 'INVALID_EVENT', 'Entity versions must be positive integers.');
  if (input.data.status !== undefined) requireThat(typeof input.data.status === 'string' && input.data.status.length <= 80, 'INVALID_EVENT', 'Status is limited to 80 characters.');
  for (const field of ['changed_fields', 'source_refs']) if (input.data[field] !== undefined) requireThat(Array.isArray(input.data[field]) && input.data[field].length <= 20 && input.data[field].every(identifier), 'INVALID_EVENT', 'Event lists must contain bounded identifiers.');
  if (input.data.object_ref !== undefined) requireThat(identifier(input.data.object_ref), 'INVALID_EVENT', 'Use an opaque object reference, never a signed URL or binary content.');
  return { ...input, namespace };
}
