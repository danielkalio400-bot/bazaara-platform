import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { db } from '@bazaara/db';
import { postJournal } from '@bazaara/ledger';
import { LogisticsEngine, split, type Actor } from './engine.js';
import { PrismaStore } from './prisma.js';
import { fixtures, actors, testPhoto } from './fixtures.js';

// Explicitly opt in using a disposable PostgreSQL database, never a live Wallet.
const enabled = process.env.LOGISTICS_QA_DATABASE === '1';
test('Prisma adapter against an isolated PostgreSQL engine', { skip: !enabled }, async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? 'http://invalid');
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '55438');
  assert.equal(await db.logisticsV2Record.count(), 0, 'Use a fresh, empty QA database');
  const at = Date.parse('2026-10-25T08:00:00Z');
  const store = new PrismaStore();
  const engine = new LogisticsEngine(store, 'qa-only-code-key-at-least-32-characters', () => at);
  const cmd = (actor: Actor, name: string, input: Record<string, any>, key = randomUUID()) =>
    engine.command(actor, name, key, input);
  const get = async (kind: string, id: string) => store.run((tx) => tx.get(kind, id));
  const balance = async (code: string) => {
    const entries = await db.ledgerEntry.findMany({ where: { account: { code } } });
    return entries.reduce(
      (n, e) => n + (e.direction === 'CREDIT' ? e.amountMinor : -e.amountMinor),
      0n,
    );
  };
  try {
    for (const actor of Object.values(actors)) await db.user.create({ data: { id: actor.id } });
    const wallet = await db.wallet.create({
      data: { ownerKey: 'user:' + actors.customer.id, userId: actors.customer.id, currency: 'NGN' },
    });
    const liability = await db.ledgerAccount.create({
      data: {
        code: 'wallet:' + wallet.id + ':NGN',
        walletId: wallet.id,
        currency: 'NGN',
        kind: 'WALLET_LIABILITY',
      },
    });
    const cash = await db.ledgerAccount.create({
      data: { code: 'qa-opening-cash:NGN', currency: 'NGN', kind: 'QA_ASSET' },
    });
    await postJournal(db, {
      reference: 'qa-opening',
      kind: 'QA_OPENING',
      currency: 'NGN',
      lines: [
        { accountId: cash.id, direction: 'DEBIT', amountMinor: 100000000n },
        { accountId: liability.id, direction: 'CREDIT', amountMinor: 100000000n },
      ],
    });
    for (const [key, doc] of Object.entries(fixtures(at).docs))
      await store.run((tx) => tx.put(key.slice(0, key.indexOf(':')), doc));
    const q = (
      await cmd(actors.customer, 'quote', {
        sourceId: 'SHOPPING:demo-shopping',
        vehicle: 'BIKE',
        premiumPackaging: false,
      })
    ).body.quote;
    let id = '';
    await t.test('concurrent funding replays one durable receipt and debit', async () => {
      const key = randomUUID();
      const results = await Promise.all([
        cmd(actors.customer, 'place-order', { quoteId: q.id }, key),
        cmd(actors.customer, 'place-order', { quoteId: q.id }, key),
      ]);
      id = results[0].body.order.id;
      assert.equal(results[1].body.order.id, id);
      assert.equal(results.filter((x) => x.replayed).length, 1);
      assert.equal(await balance(liability.code), 100000000n - BigInt(q.total));
      assert.equal(
        await db.ledgerTransaction.count({ where: { kind: 'LOGISTICS_V2_FUNDING' } }),
        1,
      );
      assert.equal((await get('order', id))?.status, 'PENDING_ASSIGNMENT');
    });
    const photo = async (actor: Actor, purpose: string) =>
      (
        await cmd(actor, 'upload-photo', {
          orderId: id,
          purpose,
          mime: 'image/png',
          base64: testPhoto,
        })
      ).body.evidence.id as string;
    await t.test('full database custody and 90/10 settlement use the shared ledger', async () => {
      const order = await get('order', id);
      assert(order);
      await cmd(actors.operations, 'bind-insurance', {
        orderId: id,
        insurance: {
          insurer: 'QA-insurer',
          policy: 'QA-policy',
          evidence: 'QA-only-cover',
          from: new Date(at - 60000).toISOString(),
          until: new Date(at + 86400000).toISOString(),
          value: order.source.value,
          premium: order.insuranceFee,
          refundable: 0,
          endorsement: null,
        },
      });
      await cmd(actors.operations, 'match', { orderId: id });
      await cmd(actors.courier, 'accept-offer', { orderId: id });
      await cmd(actors.packer, 'qa', {
        orderId: id,
        stage: 1,
        passed: true,
        evidenceId: await photo(actors.packer, 'PACKAGING'),
      });
      await cmd(actors.inspector, 'qa', {
        orderId: id,
        stage: 2,
        passed: true,
        evidenceId: await photo(actors.inspector, 'PACKAGING'),
      });
      await cmd(actors.merchant, 'verify-pickup', {
        orderId: id,
        code: (await engine.codes(actors.courier, id)).pickupCode,
        evidenceId: await photo(actors.courier, 'PICKUP'),
      });
      await cmd(actors.courier, 'start-transit', { orderId: id });
      await cmd(actors.courier, 'verify-delivery', {
        orderId: id,
        code: (await engine.codes(actors.customer, id)).deliveryCode,
        evidenceId: await photo(actors.courier, 'DELIVERY'),
      });
      await cmd(actors.operations, 'settle', { orderId: id });
      const courierWallet = await db.wallet.findUniqueOrThrow({
        where: { ownerKey_currency: { ownerKey: 'user:' + actors.courier.id, currency: 'NGN' } },
      });
      assert.equal(
        await balance('wallet:' + courierWallet.id + ':NGN'),
        BigInt(split(order.deliveryFee).courier),
      );
      assert.equal(await balance('l2:revenue:NGN'), BigInt(split(order.deliveryFee).platform));
      assert.equal(await balance('l2:insurance:' + id + ':NGN'), BigInt(order.insuranceFee));
      assert.equal((await get('order', id))?.payment, 'SETTLED');
    });
    await t.test('private evidence keeps the original image bytes', async () => {
      const evidenceId = await photo(actors.courier, 'DELIVERY');
      const evidence = await engine.photo(actors.customer, evidenceId);
      assert.equal(
        createHash('sha256').update(Buffer.from(evidence.base64, 'base64')).digest('hex'),
        createHash('sha256').update(Buffer.from(testPhoto, 'base64')).digest('hex'),
      );
    });
    await t.test('an exception after a Wallet journal rolls back money and documents', async () => {
      const before = await balance(liability.code),
        reference = 'qa-rollback-' + randomUUID();
      await assert.rejects(
        store.run(async (tx) => {
          await tx.journal({
            reference,
            kind: 'QA_ROLLBACK',
            lines: [
              { account: 'user:' + actors.customer.id, direction: 'DEBIT', amount: 100 },
              { account: 'l2:delivery:rollback', direction: 'CREDIT', amount: 100 },
            ],
          });
          await tx.put('order', { id: 'qa-rollback-order' });
          throw new Error('QA injected failure');
        }),
        /QA injected failure/,
      );
      assert.equal(await balance(liability.code), before);
      assert.equal(await db.ledgerTransaction.count({ where: { reference } }), 0);
      assert.equal(await get('order', 'qa-rollback-order'), null);
    });
  } finally {
    await db.$disconnect();
  }
});
