import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { ZodError } from 'zod';
import { randomBytes, randomUUID } from 'node:crypto';
import { check, LogisticsError, LogisticsEngine } from './engine.js';
import { MemoryStore } from './memory.js';
import { fixtures, actors } from './fixtures.js';
import { registerHttp } from './http.js';
// Developer simulation only. This server is never imported by production app.ts.
const engine = new LogisticsEngine(
  new MemoryStore(fixtures()),
  randomBytes(48).toString('base64url'),
);
for (const origin of ['SHOPPING', 'GROCERY', 'FOOD']) {
  const q = await engine.command(actors.customer, 'quote', randomUUID(), {
    sourceId: origin + ':demo-' + origin.toLowerCase(),
    vehicle: 'BIKE',
    premiumPackaging: false,
  });
  await engine.command(actors.customer, 'place-order', randomUUID(), { quoteId: q.body.quote.id });
}
const app = Fastify({ logger: false });
await app.register(cookie);
app.addHook('onRequest', async (r) => {
  check(
    /^(localhost|127\.0\.0\.1):4008$/.test(r.headers.host ?? ''),
    'FORBIDDEN',
    'Local simulation accepts loopback hostnames only',
    403,
  );
  if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method))
    check(
      [
        'http://localhost:3007',
        'http://127.0.0.1:3007',
        'http://localhost:4008',
        'http://127.0.0.1:4008',
      ].includes(r.headers.origin ?? ''),
      'FORBIDDEN',
      'Cross-site mutation rejected',
      403,
    );
});
app.get('/health/live', async () => ({ status: 'ok', simulation: true }));
app.post('/v2/logistics/local-session', async (r, reply) => {
  const key = (r.body as { actor?: string })?.actor;
  check(key && Object.hasOwn(actors, key), 'INVALID_ACTOR', 'Choose a sample account', 400);
  reply.setCookie('logistics_local_actor', key, { httpOnly: true, sameSite: 'strict', path: '/' });
  return { actor: actors[key as keyof typeof actors] };
});
await registerHttp(app, {
  engine,
  simulation: true,
  actor: async (r) =>
    actors[(r.cookies.logistics_local_actor ?? 'operations') as keyof typeof actors] ??
    actors.operations,
  verifyPin: async () => {},
  verifySource: async () => {
    throw new LogisticsError('SIMULATION_ONLY', 'Sample sources are seeded locally');
  },
});
app.setErrorHandler((e, r, reply) =>
  reply
    .code(
      e instanceof LogisticsError
        ? e.status
        : e instanceof ZodError
          ? 400
          : ((e as { statusCode?: number }).statusCode ?? 500),
    )
    .send({
      error: {
        code: e instanceof LogisticsError ? e.code : 'INVALID_REQUEST',
        message: e instanceof Error ? e.message : 'Request rejected',
      },
    }),
);
await app.listen({ host: '127.0.0.1', port: 4008 });
console.log('Local Logistics simulation API: http://127.0.0.1:4008');
const stop = async () => {
  await app.close();
  process.exit(0);
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
