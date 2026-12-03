import path from 'node:path';
import { BOUNDARIES, EVENT_OWNERS, identifier, isRecord, requireThat } from '../../../packages/ecosystem-contracts/src/index.mjs';

function parseJson(raw, fallback, label) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { throw new Error(`${label} must contain valid JSON.`); }
}
export function fixedEndpoint(value, { originOnly = false } = {}) {
  const url = new URL(value);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  requireThat(!url.username && !url.password && !url.hash && !url.search && (url.protocol === 'https:' || (loopback && url.protocol === 'http:')), 'INVALID_CONFIG', 'Configured adapters require HTTPS, or HTTP loopback for local development.');
  requireThat(!originOnly || url.pathname === '/', 'INVALID_CONFIG', 'Adapter origins cannot include paths.');
  return originOnly ? url.origin : url.href;
}
export function loadConfig(env = process.env) {
  const keys = parseJson(env.ECOSYSTEM_WORKLOAD_KEYS_JSON, {}, 'ECOSYSTEM_WORKLOAD_KEYS_JSON');
  requireThat(isRecord(keys) && Object.keys(keys).length <= 50, 'INVALID_CONFIG', 'Configure at most 50 workload identities.');
  for (const [issuer, key] of Object.entries(keys)) {
    requireThat(identifier(issuer) && isRecord(key) && typeof key.secret === 'string' && Buffer.byteLength(key.secret) >= 32
      && Array.isArray(key.scopes) && key.scopes.length <= 32 && key.scopes.every(scope => /^(?:events:(?:publish|consume|replay):(?:public|private|enterprise)|ai:(?:public|private|enterprise)|tool:search:public|audit:read|quota:read)$/u.test(scope)), 'INVALID_CONFIG', 'Workload identities need strong keys and explicit supported scopes.');
  }
  const subscriptions = parseJson(env.ECOSYSTEM_SUBSCRIPTIONS_JSON, [], 'ECOSYSTEM_SUBSCRIPTIONS_JSON');
  requireThat(Array.isArray(subscriptions) && subscriptions.length <= 50, 'INVALID_CONFIG', 'Configure at most 50 integration subscriptions.');
  const seen = new Set();
  for (const subscription of subscriptions) {
    requireThat(isRecord(subscription) && identifier(subscription.consumer) && !seen.has(subscription.consumer)
      && keys[subscription.consumer] && Array.isArray(subscription.event_types) && subscription.event_types.length > 0
      && subscription.event_types.every(type => EVENT_OWNERS[type]) && Array.isArray(subscription.boundaries)
      && subscription.boundaries.length > 0 && subscription.boundaries.every(value => BOUNDARIES.includes(value)), 'INVALID_CONFIG', 'Subscriptions require a unique authenticated consumer and supported events/boundaries.');
    seen.add(subscription.consumer);
  }
  const models = parseJson(env.ECOSYSTEM_MODEL_ROUTES_JSON, [], 'ECOSYSTEM_MODEL_ROUTES_JSON');
  requireThat(Array.isArray(models) && models.length <= 20, 'INVALID_CONFIG', 'Configure at most 20 model routes.');
  const aliases = new Set();
  for (const model of models) {
    requireThat(isRecord(model) && identifier(model.alias) && !aliases.has(model.alias) && typeof model.model === 'string' && model.model.length > 0 && model.model.length <= 128
      && Array.isArray(model.tasks) && model.tasks.length > 0 && model.tasks.every(task => ['text', 'reasoning'].includes(task))
      && Array.isArray(model.boundaries) && model.boundaries.length > 0 && model.boundaries.every(value => BOUNDARIES.includes(value)), 'INVALID_CONFIG', 'Models need unique aliases, supported tasks and explicit data boundaries.');
    aliases.add(model.alias); model.endpoint = fixedEndpoint(model.endpoint);
    for (const name of ['input_cost_micros_per_million', 'output_cost_micros_per_million']) requireThat(Number.isSafeInteger(model[name]) && model[name] >= 0 && model[name] <= 1_000_000_000_000, 'INVALID_CONFIG', 'Configure bounded integer model token prices in micro-currency units.');
    if (model.api_key_env) requireThat(/^[A-Z][A-Z0-9_]{0,80}$/u.test(model.api_key_env), 'INVALID_CONFIG', 'Provider credentials must reference a server environment variable.');
    model.apiKey = model.api_key_env ? env[model.api_key_env] : '';
    model.configured = !model.api_key_env || Boolean(model.apiKey);
  }
  const flags = parseJson(env.ECOSYSTEM_FEATURE_FLAGS_JSON, {}, 'ECOSYSTEM_FEATURE_FLAGS_JSON');
  requireThat(isRecord(flags) && Object.keys(flags).every(key => ['nova.generate', 'search.query', 'events.publish'].includes(key)), 'INVALID_CONFIG', 'Only approved capability flags may be configured.');
  for (const flag of Object.values(flags)) requireThat(isRecord(flag) && typeof flag.enabled === 'boolean' && Number.isInteger(flag.percentage) && flag.percentage >= 0 && flag.percentage <= 100, 'INVALID_CONFIG', 'Feature flags require enabled and a rollout percentage between 0 and 100.');
  const number = (key, fallback, min, max) => { const value = env[key] === undefined ? fallback : Number(env[key]); requireThat(Number.isInteger(value) && value >= min && value <= max, 'INVALID_CONFIG', `${key} is outside the supported range.`); return value; };
  return { keys, subscriptions, models, flags, dataPath: path.resolve(env.ECOSYSTEM_DATA_PATH ?? path.join(process.cwd(), '.data/ecosystem.sqlite')),
    host: env.ECOSYSTEM_API_HOST ?? '127.0.0.1', port: number('ECOSYSTEM_API_PORT', 4032, 1, 65535),
    searchOrigin: env.ECOSYSTEM_SEARCH_API_ORIGIN ? fixedEndpoint(env.ECOSYSTEM_SEARCH_API_ORIGIN, { originOnly: true }) : null,
    maxDailyTokens: number('ECOSYSTEM_MAX_DAILY_TOKENS', 50000, 1, 10_000_000),
    maxDailyCostMicros: number('ECOSYSTEM_MAX_DAILY_COST_MICROS', 1_000_000, 0, 1_000_000_000_000),
    maxInputBytes: number('ECOSYSTEM_MAX_INPUT_BYTES', 20000, 128, 64000),
    maxOutputTokens: number('ECOSYSTEM_MAX_OUTPUT_TOKENS', 2048, 16, 8192),
    providerTimeoutMs: number('ECOSYSTEM_PROVIDER_TIMEOUT_MS', 20000, 100, 60000),
    eventRetentionDays: number('ECOSYSTEM_EVENT_RETENTION_DAYS', 30, 1, 90),
  };
}
