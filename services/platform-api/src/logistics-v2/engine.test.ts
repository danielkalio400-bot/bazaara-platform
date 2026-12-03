import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { LogisticsEngine, LogisticsError, split, subsidy, type Actor, type Doc } from './engine.js';
import { MemoryStore } from './memory.js';
import { fixtures, actors as a, testPhoto } from './fixtures.js';
import { registerHttp } from './http.js';
function setup() {
  let at = Date.parse('2026-10-25T08:00:00Z');
  const store = new MemoryStore(fixtures(at)),
    engine = new LogisticsEngine(store, 'test-only-secret-at-least-32-characters', () => at);
  const doc = (kind: string, id: string) => {
      const d = store.state.docs[kind + ':' + id];
      assert(d);
      return d;
    },
    order = (id: string) => doc('order', id);
  const cmd = (who: Actor, name: string, i: Record<string, any>, key = randomUUID()) =>
    engine.command(who, name, key, i);
  const quote = async (origin = 'SHOPPING') =>
    (
      await cmd(a.customer, 'quote', {
        sourceId: origin + ':demo-' + origin.toLowerCase(),
        vehicle: 'BIKE',
        premiumPackaging: false,
      })
    ).body.quote;
  const place = async (origin = 'SHOPPING') =>
    (await cmd(a.customer, 'place-order', { quoteId: (await quote(origin)).id })).body.order
      .id as string;
  const bind = async (id: string, extra = {}) =>
    cmd(a.operations, 'bind-insurance', {
      orderId: id,
      insurance: {
        insurer: 'DEMO-insurer',
        policy: 'DEMO-policy',
        evidence: 'DEMO-issued-cover',
        from: new Date(at - 3600000).toISOString(),
        until: new Date(at + 86400000).toISOString(),
        value: order(id).source.value,
        premium: order(id).insuranceFee,
        refundable: order(id).insuranceFee,
        endorsement: null,
        ...extra,
      },
    });
  const assign = async (id: string) => {
    await bind(id);
    await cmd(a.operations, 'match', { orderId: id });
    await cmd(a.courier, 'accept-offer', { orderId: id });
  };
  const photo = async (id: string, who: Actor, purpose: string) =>
    (await cmd(who, 'upload-photo', { orderId: id, purpose, mime: 'image/png', base64: testPhoto }))
      .body.evidence.id as string;
  const qa = async (id: string) => {
    await cmd(a.packer, 'qa', {
      orderId: id,
      stage: 1,
      passed: true,
      evidenceId: await photo(id, a.packer, 'PACKAGING'),
    });
    await cmd(a.inspector, 'qa', {
      orderId: id,
      stage: 2,
      passed: true,
      evidenceId: await photo(id, a.inspector, 'PACKAGING'),
    });
  };
  const pickup = async (id: string) =>
    cmd(a.merchant, 'verify-pickup', {
      orderId: id,
      code: (await engine.codes(a.courier, id)).pickupCode,
      evidenceId: await photo(id, a.courier, 'PICKUP'),
    });
  const complete = async (id: string) => {
    await assign(id);
    await qa(id);
    await pickup(id);
    await cmd(a.courier, 'start-transit', { orderId: id });
    await cmd(a.courier, 'verify-delivery', {
      orderId: id,
      code: (await engine.codes(a.customer, id)).deliveryCode,
      evidenceId: await photo(id, a.courier, 'DELIVERY'),
    });
  };
  return {
    store,
    engine,
    cmd,
    doc,
    order,
    quote,
    place,
    bind,
    assign,
    photo,
    qa,
    pickup,
    complete,
    advance: (ms: number) => {
      at += ms;
    },
  };
}
const rejects = (code: string) => (e: unknown) => e instanceof LogisticsError && e.code === code;
test('immediate payment and concurrent idempotent retries debit once', async () => {
  const t = setup(),
    q = await t.quote(),
    key = randomUUID(),
    i = { quoteId: q.id };
  const r = await Promise.all([
    t.cmd(a.customer, 'place-order', i, key),
    t.cmd(a.customer, 'place-order', i, key),
  ]);
  assert.equal(r[0].body.order.id, r[1].body.order.id);
  assert.equal(r[1].replayed, true);
  assert.equal(r[0].body.order.status, 'PENDING_ASSIGNMENT');
  assert.equal(t.store.state.journals.length, 1);
  assert.equal(t.store.state.balances['user:' + a.customer.id], 100000000 - q.total);
  assert.equal(q.total, q.deliveryFee + q.insuranceFee);
});
test('idempotency keys reject changed payloads', async () => {
  const t = setup(),
    key = randomUUID();
  await t.cmd(a.customer, 'quote', { sourceId: 'SHOPPING:demo-shopping', vehicle: 'BIKE' }, key);
  await assert.rejects(
    t.cmd(a.customer, 'quote', { sourceId: 'FOOD:demo-food', vehicle: 'BIKE' }, key),
    rejects('IDEMPOTENCY_CONFLICT'),
  );
});
test('insufficient funds roll back order and financial journal', async () => {
  const t = setup();
  t.store.state.balances['user:' + a.customer.id] = 0;
  await assert.rejects(t.place(), rejects('INSUFFICIENT_FUNDS'));
  assert.equal(Object.keys(t.store.state.docs).filter((k) => k.startsWith('order:')).length, 0);
  assert.equal(t.store.state.journals.length, 0);
});
test('second quote cannot fund the same origin delivery twice', async () => {
  const t = setup();
  await t.place();
  await assert.rejects(t.place(), rejects('DUPLICATE_DELIVERY'));
  assert.equal(t.store.state.journals.length, 1);
});
test('existing origin delivery payment prevents double charge', async () => {
  const t = setup();
  t.doc('source', 'SHOPPING:demo-shopping').deliveryAlreadyPaid = true;
  await assert.rejects(t.place(), rejects('DELIVERY_ALREADY_PAID'));
});
test('zone readiness gates block checkout', async () => {
  const t = setup();
  t.doc('zone', 'demo-lagos').readiness.insurance = null;
  await assert.rejects(t.place(), rejects('ZONE_NOT_READY'));
});
test('unsafe perishables fail closed', async () => {
  const t = setup();
  t.doc('source', 'FOOD:demo-food').foodSafety = null;
  await assert.rejects(t.place('FOOD'), rejects('FOOD_SAFETY_BLOCKED'));
});
test('Premium packaging cannot be granted by request data', async () => {
  const t = setup();
  await assert.rejects(
    t.cmd(a.customer, 'quote', {
      sourceId: 'SHOPPING:demo-shopping',
      vehicle: 'BIKE',
      premiumPackaging: true,
    }),
    rejects('PREMIUM_REQUIRED'),
  );
});
test('missing or low-value insurance blocks dispatch', async () => {
  const t = setup(),
    id = await t.place();
  await assert.rejects(t.cmd(a.operations, 'match', { orderId: id }), rejects('INSURANCE_BLOCKED'));
  await assert.rejects(t.bind(id, { value: 1 }), rejects('INSURANCE_BLOCKED'));
});
test('expired insurance blocks dispatch', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  t.advance(2 * 86400000);
  await assert.rejects(t.cmd(a.operations, 'match', { orderId: id }), rejects('INSURANCE_BLOCKED'));
});
test('high-value endorsement is required above configured limit', async () => {
  const t = setup(),
    id = await t.place();
  t.doc('zone', 'demo-lagos').insuredLimit = 1;
  await assert.rejects(t.bind(id), rejects('HIGH_VALUE_COVER_REQUIRED'));
});
test('expired internal courier documents trigger vetted partner fallback', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  t.doc('courier', a.courier.id).documentsUntil = '2026-10-01T00:00:00Z';
  await t.cmd(a.operations, 'match', { orderId: id });
  assert.equal(t.order(id).offer.courierId, a.external.id);
});
test('six continuous work hours block a fresh assignment', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  t.doc('courier', a.courier.id).workStarted = '2026-10-25T02:00:00Z';
  await t.cmd(a.operations, 'match', { orderId: id });
  assert.equal(t.order(id).offer.courierId, a.external.id);
});
test('no capacity keeps pending assignment and escalates only internally', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  t.doc('courier', a.courier.id).available = false;
  t.doc('courier', a.external.id).available = false;
  await t.cmd(a.operations, 'match', { orderId: id });
  t.advance(120 * 60000);
  await t.cmd(a.operations, 'match', { orderId: id });
  assert.equal(t.order(id).status, 'PENDING_ASSIGNMENT');
  assert.equal(
    t.store.state.events.filter((e) => e.type === 'OPS_ASSIGNMENT_ESCALATION').length,
    2,
  );
});
test('racing offer acceptance produces one active courier', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  await t.cmd(a.operations, 'match', { orderId: id });
  const r = await Promise.allSettled([
    t.cmd(a.courier, 'accept-offer', { orderId: id }),
    t.cmd(a.courier, 'accept-offer', { orderId: id }),
  ]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
});
test('expired offers reassign without a second Wallet debit', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  await t.cmd(a.operations, 'match', { orderId: id });
  t.advance(31 * 60000);
  await assert.rejects(
    t.cmd(a.courier, 'accept-offer', { orderId: id }),
    rejects('OFFER_UNAVAILABLE'),
  );
  await t.cmd(a.operations, 'match', { orderId: id });
  assert.equal(t.order(id).offer.courierId, a.external.id);
  assert.equal(t.store.state.journals.length, 1);
});
test('pickup needs independent QA and exterior photo', async () => {
  const t = setup(),
    id = await t.place();
  await t.assign(id);
  await assert.rejects(t.pickup(id), rejects('QA_BLOCKED'));
  await t.qa(id);
  await assert.rejects(
    t.cmd(a.merchant, 'verify-pickup', {
      orderId: id,
      code: (await t.engine.codes(a.courier, id)).pickupCode,
      evidenceId: 'missing',
    }),
    rejects('PHOTO_REQUIRED'),
  );
});
test('packer cannot self-certify independent inspection', async () => {
  const t = setup(),
    id = await t.place(),
    both = { ...a.packer, roles: ['PACKER', 'INSPECTOR'] };
  const e = await t.photo(id, both, 'PACKAGING');
  await t.cmd(both, 'qa', { orderId: id, stage: 1, passed: true, evidenceId: e });
  await assert.rejects(
    t.cmd(both, 'qa', { orderId: id, stage: 2, passed: true, evidenceId: e }),
    rejects('INDEPENDENT_QA_REQUIRED'),
  );
});
test('failed QA requires rework and fresh independent inspection', async () => {
  const t = setup(),
    id = await t.place();
  await t.assign(id);
  await t.cmd(a.packer, 'qa', {
    orderId: id,
    stage: 1,
    passed: true,
    evidenceId: await t.photo(id, a.packer, 'PACKAGING'),
  });
  await t.cmd(a.inspector, 'qa', {
    orderId: id,
    stage: 2,
    passed: false,
    evidenceId: await t.photo(id, a.inspector, 'PACKAGING'),
  });
  await assert.rejects(t.pickup(id), rejects('QA_BLOCKED'));
  await t.qa(id);
  await t.pickup(id);
  assert.equal(t.order(id).qa.cycle, 2);
});
test('five wrong codes persist lockout; one retried key counts once', async () => {
  const t = setup(),
    id = await t.place();
  await t.assign(id);
  await t.qa(id);
  const i = { orderId: id, code: '000000', evidenceId: await t.photo(id, a.courier, 'PICKUP') },
    key = randomUUID();
  await t.cmd(a.merchant, 'verify-pickup', i, key);
  await t.cmd(a.merchant, 'verify-pickup', i, key);
  assert.equal(t.order(id).pickupCode.attempts, 1);
  for (let n = 0; n < 4; n++)
    assert.equal((await t.cmd(a.merchant, 'verify-pickup', i)).status, 403);
  assert(t.order(id).pickupCode.locked);
  assert.equal(t.order(id).status, 'ASSIGNED');
});
test('Code 1 and Code 2 are disclosed to different participants', async () => {
  const t = setup(),
    id = await t.place();
  await t.assign(id);
  assert.equal((await t.engine.codes(a.customer, id)).pickupCode, undefined);
  assert.equal((await t.engine.codes(a.courier, id)).deliveryCode, undefined);
  await assert.rejects(t.engine.codes(a.operations, id), rejects('FORBIDDEN'));
});
test('cross-customer and wrong-zone packaging access are denied', async () => {
  const t = setup(),
    id = await t.place(),
    stranger = { id: 'stranger', roles: [], merchants: [], zones: [] };
  await assert.rejects(t.engine.detail(stranger, id), rejects('NOT_FOUND'));
  assert.equal((await t.engine.workspace(stranger)).orders.length, 0);
  await assert.rejects(
    t.photo(id, { ...a.packer, zones: ['other'] }, 'PACKAGING'),
    rejects('NOT_FOUND'),
  );
});
test('post-pickup reassignment requires physical custody-transfer workflow', async () => {
  const t = setup(),
    id = await t.place();
  await t.assign(id);
  await t.qa(id);
  await t.pickup(id);
  await assert.rejects(
    t.cmd(a.operations, 'reassign', { orderId: id, reason: 'Vehicle fault' }),
    rejects('CUSTODY_TRANSFER_REQUIRED'),
  );
});
test('completed handover settles delivery fee 90/10 and segregates insurance', async () => {
  const t = setup(),
    id = await t.place();
  await t.complete(id);
  await t.cmd(a.operations, 'settle', { orderId: id });
  const o = t.order(id),
    s = split(o.deliveryFee);
  assert.equal(t.store.state.balances['user:' + a.courier.id], s.courier);
  assert.equal(t.store.state.balances['l2:revenue'], s.platform);
  assert.equal(t.store.state.balances['l2:insurance:' + id], o.insuranceFee);
  await assert.rejects(
    t.cmd(a.operations, 'settle', { orderId: id }),
    rejects('SETTLEMENT_BLOCKED'),
  );
});
test('open disputes block settlement', async () => {
  const t = setup(),
    id = await t.place();
  await t.complete(id);
  await t.cmd(a.customer, 'open-dispute', { orderId: id, reason: 'Damage reported' });
  await assert.rejects(
    t.cmd(a.operations, 'settle', { orderId: id }),
    rejects('SETTLEMENT_BLOCKED'),
  );
});
test('customer cancellation moves no funds; Admin approves and initiates refund', async () => {
  const t = setup(),
    id = await t.place();
  await t.bind(id);
  const debit = t.store.state.balances['user:' + a.customer.id];
  await t.cmd(a.customer, 'cancel-request', { orderId: id, reason: 'Please cancel' });
  assert.equal(t.store.state.balances['user:' + a.customer.id], debit);
  await assert.rejects(
    t.cmd(a.customer, 'approve-cancellation', {
      orderId: id,
      delivery: 1,
      premium: 0,
      reason: 'Test',
    }),
    rejects('FORBIDDEN'),
  );
  const o = t.order(id);
  await t.cmd(a.operations, 'approve-cancellation', {
    orderId: id,
    delivery: o.deliveryFee,
    premium: o.insuranceFee,
    reason: 'Insurer refund documented',
  });
  assert.equal(t.store.state.journals.length, 1);
  await t.cmd(a.operations, 'initiate-refund', { orderId: id });
  assert.equal(t.store.state.balances['user:' + a.customer.id], 100000000);
  assert.equal(t.store.state.balances['l2:revenue'] ?? 0, 0);
});
test('delay credit uses original ETA once without automatic courier recovery', async () => {
  const t = setup(),
    id = await t.place('FOOD');
  t.advance(70 * 60000);
  await t.cmd(a.operations, 'delay-credit', {
    orderId: id,
    cause: 'COURIER',
    evidence: 'Verified-investigation',
  });
  assert.equal(t.order(id).delayCredit.amount, 50000);
  assert.equal(t.store.state.balances['user:' + a.courier.id] ?? 0, 0);
  await assert.rejects(
    t.cmd(a.operations, 'delay-credit', { orderId: id, cause: 'COURIER', evidence: 'Same case' }),
    rejects('CREDIT_ALREADY_APPLIED'),
  );
});
test('location staleness is truthful and private photos expire at 180 days', async () => {
  const t = setup(),
    id = await t.place();
  await t.assign(id);
  await t.cmd(a.courier, 'location', { orderId: id, latitude: 6.5, longitude: 3.4, accuracy: 20 });
  t.advance(121000);
  assert((await t.engine.detail(a.customer, id)).order.location.stale);
  const e = await t.photo(id, a.packer, 'PACKAGING');
  t.advance(181 * 86400000);
  await assert.rejects(t.engine.photo(a.customer, e), rejects('NOT_FOUND'));
});
test('exact kobo economics and Premium successful-withdrawal caps', () => {
  assert.deepEqual(split(200000), { platform: 20000, courier: 180000, bps: 1000 });
  assert.deepEqual(subsidy(true, 9, 92000, 12000), { covered: 8000, courierFee: 4000 });
  assert.equal(subsidy(true, 10, 0, 12000).covered, 0);
});
test('HTTP rejects anonymous reads, missing idempotency keys and invalid bodies', async () => {
  const t = setup(),
    app = Fastify();
  await registerHttp(app, {
    engine: t.engine,
    actor: async (r) => {
      if (r.headers['x-test-user'] !== 'customer')
        throw new LogisticsError('UNAUTHENTICATED', 'Authentication required', 401);
      return a.customer;
    },
    verifyPin: async () => {},
    verifySource: async () => {
      throw new Error('Unused');
    },
  });
  app.setErrorHandler((e, r, reply) =>
    reply
      .code(e instanceof LogisticsError ? e.status : e instanceof ZodError ? 400 : 500)
      .send({ error: { message: e instanceof Error ? e.message : 'Rejected' } }),
  );
  assert.equal((await app.inject({ url: '/v2/logistics/workspace' })).statusCode, 401);
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/v2/logistics/commands/quote',
        headers: { 'x-test-user': 'customer' },
        payload: { sourceId: 'SHOPPING:demo-shopping', vehicle: 'BIKE' },
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/v2/logistics/commands/quote',
        headers: { 'x-test-user': 'customer', 'idempotency-key': randomUUID() },
        payload: { sourceId: 'SHOPPING:demo-shopping', vehicle: 'PLANE' },
      })
    ).statusCode,
    400,
  );
  await app.close();
});
