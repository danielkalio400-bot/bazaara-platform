import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@bazaara/db";
import { captureTravelPayment, finalizeTravelRefund } from "./travel.js";
import {
  merchantTokenMatches,
  paymentModeMatches,
  matchingCapture,
  refundableAmount,
  approvedReturnURL,
} from "./travel-policy.js";

test("travel merchant credentials, mode and return URLs cannot cross configuration boundaries", () => {
  const secret = "a".repeat(32);
  assert.equal(merchantTokenMatches("Bearer " + secret, secret), true);
  for (const header of [
    undefined,
    "Bearer short",
    "Basic " + secret,
    "Bearer " + secret + "x",
  ])
    assert.equal(merchantTokenMatches(header, secret), false);
  assert.equal(merchantTokenMatches("Bearer short", "short"), false);
  assert.equal(paymentModeMatches(true, "sk_test_fixture"), true);
  assert.equal(paymentModeMatches(false, "sk_test_fixture"), false);
  assert.equal(paymentModeMatches(true, "sk_live_fixture"), false);
  assert.equal(
    approvedReturnURL("http://localhost:3072/connected?reservation=abc", [
      "http://localhost:3072",
    ]),
    "http://localhost:3072/connected?reservation=abc",
  );
  for (const url of [
    "https://evil.example/connected",
    "http://localhost:3072/redirect",
    "http://user@localhost:3072/connected",
  ])
    assert.equal(approvedReturnURL(url, ["http://localhost:3072"]), null);
});
test("capture requires exact minor units and currency; refunds cannot exceed unreserved funds", () => {
  const expected = { amountMinor: 500n, currency: "NGN" };
  assert.equal(
    matchingCapture(expected, {
      status: "CAPTURED",
      amountMinor: 500,
      currency: "NGN",
    }),
    true,
  );
  for (const value of [
    { status: "PENDING", amountMinor: 500, currency: "NGN" },
    { status: "CAPTURED", amountMinor: 501, currency: "NGN" },
    { status: "CAPTURED", amountMinor: 500, currency: "USD" },
    { status: "CAPTURED", amountMinor: 500.5, currency: "NGN" },
  ])
    assert.equal(matchingCapture(expected, value), false);
  assert.equal(refundableAmount(500n, 300n, 200), true);
  for (const amount of [201, 0, -1, 0.1])
    assert.equal(refundableAmount(500n, 300n, amount), false);
});

function fixture() {
  const payment: any = {
      id: "pay1",
      providerReference: "processor1",
      merchantReference: "reservation_1",
      amountMinor: 500n,
      currency: "NGN",
      status: "PENDING",
    },
    refund: any = {
      id: "refund1",
      paymentId: "pay1",
      amountMinor: 500n,
      status: "PENDING",
    },
    journals: any[] = [];
  const tx: any = {
    travelMerchantPayment: {
      findUnique: async () => ({ ...payment }),
      updateMany: async ({ where, data }: any) => {
        if (payment.status !== where.status) return { count: 0 };
        Object.assign(payment, data);
        return { count: 1 };
      },
      update: async ({ data }: any) => Object.assign(payment, data),
    },
    travelMerchantRefund: {
      updateMany: async ({ where, data }: any) => {
        if (refund.status !== where.status) return { count: 0 };
        Object.assign(refund, data);
        return { count: 1 };
      },
      findUniqueOrThrow: async () => refund,
      update: async ({ data }: any) => Object.assign(refund, data),
      aggregate: async () => ({
        _sum: { amountMinor: refund.status === "SUCCEEDED" ? 500n : 0n },
      }),
    },
    ledgerAccount: {
      upsert: async ({ create }: any) => ({ id: create.code, ...create }),
    },
    ledgerTransaction: {
      create: async ({ data }: any) => {
        journals.push(data);
        return { id: "journal" + journals.length };
      },
    },
  };
  const client = {
    $transaction: async (fn: (tx: any) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  return { client, payment, refund, journals };
}
test("verified travel capture journals clearing and merchant liability once", async () => {
  const f = fixture(),
    result = {
      providerReference: "processor1",
      status: "CAPTURED" as const,
      amountMinor: 500,
      currency: "NGN",
    };
  await captureTravelPayment(f.payment.id, result, f.client);
  await captureTravelPayment(f.payment.id, result, f.client);
  assert.equal(f.payment.status, "CAPTURED");
  assert.equal(f.journals.length, 1);
  assert.deepEqual(
    f.journals[0].entries.create.map((l: any) => [l.direction, l.amountMinor]),
    [
      ["DEBIT", 500n],
      ["CREDIT", 500n],
    ],
  );
  assert.match(f.journals[0].entries.create[0].accountId, /clearing/);
  assert.match(f.journals[0].entries.create[1].accountId, /merchant-liability/);
});
test("mismatched transaction reference or amount never creates a capture journal", async () => {
  for (const value of [
    { providerReference: "other", amountMinor: 500 },
    { providerReference: "processor1", amountMinor: 501 },
  ]) {
    const f = fixture();
    await assert.rejects(
      captureTravelPayment(
        f.payment.id,
        { ...value, status: "CAPTURED", currency: "NGN" },
        f.client,
      ),
      /did not match/,
    );
    assert.equal(f.journals.length, 0);
    assert.equal(f.payment.status, "PENDING");
  }
});
test("refund completion reverses the journal only once and marks a fully refunded payment", async () => {
  const f = fixture();
  f.payment.status = "CAPTURED";
  await finalizeTravelRefund(f.payment, f.refund, f.client);
  await finalizeTravelRefund(f.payment, f.refund, f.client);
  assert.equal(f.journals.length, 1);
  assert.equal(f.refund.status, "SUCCEEDED");
  assert.equal(f.payment.status, "REFUNDED");
  assert.match(f.journals[0].entries.create[0].accountId, /merchant-liability/);
  assert.match(f.journals[0].entries.create[1].accountId, /clearing/);
});

test("merchant payment routes fail closed before any database or processor access", async () => {
  const { default: Fastify } = await import("fastify"),
    { travelPaymentRoutes } = await import("./travel.js");
  const app = Fastify(),
    enabled = process.env.TRAVEL_PAYMENTS_ENABLED,
    secret = process.env.BOOKING_BPAY_KEY;
  try {
    await app.register(travelPaymentRoutes);
    process.env.TRAVEL_PAYMENTS_ENABLED = "false";
    let response = await app.inject({
      method: "POST",
      url: "/v1/travel/payment-intents",
      payload: {},
    });
    assert.equal(response.statusCode, 503);
    process.env.TRAVEL_PAYMENTS_ENABLED = "true";
    process.env.BOOKING_BPAY_KEY = "a".repeat(32);
    response = await app.inject({
      method: "POST",
      url: "/v1/travel/payment-intents",
      headers: { authorization: "Bearer wrong" },
      payload: {},
    });
    assert.equal(response.statusCode, 401);
  } finally {
    await app.close();
    if (enabled === undefined) delete process.env.TRAVEL_PAYMENTS_ENABLED;
    else process.env.TRAVEL_PAYMENTS_ENABLED = enabled;
    if (secret === undefined) delete process.env.BOOKING_BPAY_KEY;
    else process.env.BOOKING_BPAY_KEY = secret;
  }
});

test("travel checkout readiness checks storage without making a processor request", async () => {
  const { travelPaymentReadiness } = await import("./travel-readiness.js");
  let reads = 0;
  const table = {
      findFirst: async () => {
        reads++;
        return null;
      },
    },
    client = {
      travelMerchantPayment: table,
      travelMerchantRefund: table,
      ledgerAccount: table,
      ledgerTransaction: table,
    } as unknown as PrismaClient,
    processor = {
      createPayment: () => {
        throw Error("A probe cannot charge");
      },
    } as any,
    options = {
      client,
      processor,
      processorKey: "sk_test_fixture",
      currencies: "NGN, USD,invalid",
      enabled: false,
    };
  assert.equal((await travelPaymentReadiness(options)).reason, "disabled");
  assert.equal(reads, 0);
  const ready = await travelPaymentReadiness({ ...options, enabled: true });
  assert.equal(ready.ready, true);
  assert.equal(ready.mode, "test");
  assert.equal(ready.liveOperationVerified, false);
  assert.deepEqual(ready.currencies, ["NGN", "USD"]);
  assert.equal(reads, 4);
  assert.equal(
    (
      await travelPaymentReadiness({
        ...options,
        enabled: true,
        processor: null,
      })
    ).reason,
    "processor_unavailable",
  );
  const missing = {
    ...client,
    travelMerchantRefund: {
      findFirst: async () => {
        throw Error("missing migration");
      },
    },
  } as unknown as PrismaClient;
  assert.equal(
    (
      await travelPaymentReadiness({
        ...options,
        client: missing,
        enabled: true,
      })
    ).reason,
    "storage_unavailable",
  );
});
test("BPay readiness remains authenticated while payments are disabled", async () => {
  const { default: Fastify } = await import("fastify"),
    { travelPaymentRoutes } = await import("./travel.js"),
    app = Fastify(),
    previous = {
      enabled: process.env.TRAVEL_PAYMENTS_ENABLED,
      key: process.env.BOOKING_BPAY_KEY,
    };
  try {
    process.env.TRAVEL_PAYMENTS_ENABLED = "false";
    process.env.BOOKING_BPAY_KEY = "r".repeat(32);
    await app.register(travelPaymentRoutes);
    assert.equal(
      (await app.inject({ method: "GET", url: "/v1/travel/capabilities" }))
        .statusCode,
      401,
    );
    const r = await app.inject({
      method: "GET",
      url: "/v1/travel/capabilities",
      headers: { authorization: "Bearer " + process.env.BOOKING_BPAY_KEY },
    });
    assert.equal(r.statusCode, 200);
    assert.equal(r.headers["cache-control"], "private, no-store");
    assert.equal(r.json().ready, false);
    assert.equal(r.json().reason, "disabled");
  } finally {
    await app.close();
    for (const [field, name] of [
      ["enabled", "TRAVEL_PAYMENTS_ENABLED"],
      ["key", "BOOKING_BPAY_KEY"],
    ] as const) {
      if (previous[field] === undefined) delete process.env[name];
      else process.env[name] = previous[field];
    }
  }
});
