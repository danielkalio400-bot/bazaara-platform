import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, Prisma } from "@bazaara/db";
import { postJournal } from "@bazaara/ledger";
import { z } from "zod";
import { AppError } from "../errors.js";
import { env } from "../config.js";
import { paymentProvider } from "../payments/registry.js";
import type { ProviderPaymentResult } from "../payments/provider.js";
import { travelPaymentReadiness } from "./travel-readiness.js";
import {
  merchantTokenMatches,
  paymentModeMatches,
  matchingCapture,
  refundableAmount,
  approvedReturnURL,
} from "./travel-policy.js";
const initialize = z.object({
  merchantReference: z.string().regex(/^reservation_[A-Za-z0-9-]{1,100}$/),
  owner: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  amountMinor: z.number().int().positive().max(100_000_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  email: z.string().email().max(320),
  returnURL: z.string().url(),
  test: z.boolean(),
});
function merchant(request: FastifyRequest) {
  if (
    !merchantTokenMatches(
      request.headers.authorization,
      process.env.BOOKING_BPAY_KEY,
    )
  )
    throw new AppError(
      "UNAUTHENTICATED",
      "A verified Booking merchant credential is required",
      401,
    );
}
function check(request: FastifyRequest) {
  if (process.env.TRAVEL_PAYMENTS_ENABLED !== "true")
    throw new AppError(
      "PROVIDER_UNAVAILABLE",
      "BPay travel payments are not enabled on this server",
      503,
    );
  merchant(request);
}
function key(request: FastifyRequest) {
  const value = String(request.headers["idempotency-key"] || "");
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(value))
    throw new AppError(
      "BAD_REQUEST",
      "A bounded Idempotency-Key is required",
      400,
    );
  return value;
}
function currencySupported(currency: string) {
  return (process.env.TRAVEL_SETTLEMENT_CURRENCIES || "NGN,USD,GHS,ZAR,KES")
    .split(",")
    .map((value) => value.trim())
    .includes(currency);
}
function publicPayment(row: Prisma.TravelMerchantPaymentGetPayload<{}>) {
  return {
    id: row.id,
    merchantReference: row.merchantReference,
    amountMinor: Number(row.amountMinor),
    currency: row.currency,
    test: row.test,
    checkoutURL: row.checkoutUrl,
    status:
      row.status === "CAPTURED"
        ? "captured"
        : row.status === "FAILED"
          ? "failed"
          : row.status === "REFUNDED"
            ? "refunded"
            : "pending",
    capturedAt: row.capturedAt?.toISOString() || null,
    providerReference: row.providerReference,
  };
}
async function accounts(tx: Prisma.TransactionClient, currency: string) {
  const clearing = await tx.ledgerAccount.upsert({
      where: { code: "bpay:travel:clearing:" + currency },
      update: {},
      create: {
        code: "bpay:travel:clearing:" + currency,
        currency,
        kind: "PAYMENT_CLEARING_ASSET",
      },
    }),
    liability = await tx.ledgerAccount.upsert({
      where: { code: "bpay:travel:merchant-liability:" + currency },
      update: {},
      create: {
        code: "bpay:travel:merchant-liability:" + currency,
        currency,
        kind: "MERCHANT_PAYABLE",
      },
    });
  return { clearing, liability };
}
export async function captureTravelPayment(
  id: string,
  result: ProviderPaymentResult,
  client = db,
) {
  return client.$transaction(
    async (tx) => {
      const row = await tx.travelMerchantPayment.findUnique({ where: { id } });
      if (!row)
        throw new AppError("NOT_FOUND", "Travel payment not found", 404);
      if (row.status === "CAPTURED" || row.status === "REFUNDED") return row;
      if (
        !matchingCapture(row, result) ||
        result.providerReference !== row.providerReference
      )
        throw new AppError(
          "CONFLICT",
          "The provider capture did not match this amount and currency",
          409,
        );
      const claim = await tx.travelMerchantPayment.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "CAPTURING" },
      });
      if (claim.count !== 1)
        throw new AppError(
          "CONFLICT",
          "This payment requires reconciliation before capture",
          409,
        );
      const { clearing, liability } = await accounts(tx, row.currency),
        journal = await postJournal(tx, {
          reference: "bpay-travel-capture:" + id,
          kind: "TRAVEL_CUSTOMER_PAYMENT",
          currency: row.currency,
          description: "Supplier reservation funds " + row.merchantReference,
          lines: [
            {
              accountId: clearing.id,
              direction: "DEBIT",
              amountMinor: row.amountMinor,
            },
            {
              accountId: liability.id,
              direction: "CREDIT",
              amountMinor: row.amountMinor,
            },
          ],
        });
      return tx.travelMerchantPayment.update({
        where: { id },
        data: {
          status: "CAPTURED",
          capturedAt: new Date(),
          ledgerTransactionId: journal.id,
          failureMessage: null,
        },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
async function getPayment(id: string) {
  let row = await db.travelMerchantPayment.findUnique({ where: { id } });
  if (!row) throw new AppError("NOT_FOUND", "Travel payment not found", 404);
  if (row.status === "PENDING" && row.providerReference) {
    const provider = paymentProvider(row.provider);
    if (!provider?.reconcile)
      throw new AppError(
        "PROVIDER_UNAVAILABLE",
        "Payment verification is unavailable",
        503,
      );
    const result = await provider.reconcile(row.providerReference);
    if (result.status === "CAPTURED")
      row = await captureTravelPayment(id, result);
    else if (result.status === "FAILED")
      row = await db.travelMerchantPayment.update({
        where: { id },
        data: {
          status: "FAILED",
          failureMessage: "The payment provider reported failure",
        },
      });
  }
  return row;
}
async function refundStatus(paymentId: string, id: string) {
  let refund = await db.travelMerchantRefund.findFirst({
    where: { id, paymentId },
  });
  if (!refund) throw new AppError("NOT_FOUND", "Travel refund not found", 404);
  const payment = await db.travelMerchantPayment.findUniqueOrThrow({
    where: { id: paymentId },
  });
  if (refund.status === "PENDING" && refund.providerReference) {
    const provider = paymentProvider(payment.provider);
    if (provider?.reconcileRefund) {
      const result = await provider.reconcileRefund(refund.providerReference);
      if (result.status === "SUCCEEDED") {
        if (
          result.amountMinor === undefined ||
          !Number.isSafeInteger(result.amountMinor) ||
          BigInt(result.amountMinor) !== refund.amountMinor ||
          result.currency !== payment.currency
        )
          throw new AppError(
            "CONFLICT",
            "The verified refund amount or currency does not match",
            409,
          );
        refund = await finalizeTravelRefund(payment, refund);
      } else if (result.status === "FAILED")
        refund = await db.travelMerchantRefund.update({
          where: { id },
          data: {
            status: "FAILED",
            failureMessage: "The payment provider reported a failed refund",
          },
        });
    }
  }
  return {
    id: refund.id,
    merchantReference: payment.merchantReference,
    amountMinor: Number(refund.amountMinor),
    currency: payment.currency,
    status:
      refund.status === "SUCCEEDED"
        ? "succeeded"
        : refund.status === "FAILED"
          ? "failed"
          : "pending",
  };
}
export async function travelPaymentRoutes(app: FastifyInstance) {
  app.get("/v1/travel/capabilities", async (request, reply) => {
    merchant(request);
    reply.header("cache-control", "private, no-store");
    return travelPaymentReadiness();
  });
  app.post(
    "/v1/travel/payment-intents",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      check(request);
      const input = initialize.parse(request.body),
        idempotencyKey = key(request);
      if (!currencySupported(input.currency))
        throw new AppError(
          "BAD_REQUEST",
          "This currency is not configured for BPay travel settlement",
          400,
        );
      if (!paymentModeMatches(input.test, env.PAYSTACK_SECRET_KEY))
        throw new AppError(
          "CONFLICT",
          "Supplier test/live mode must match the BPay processor key",
          409,
        );
      const returnURL = approvedReturnURL(
        input.returnURL,
        (
          process.env.TRAVEL_PAYMENT_RETURN_ORIGINS || "http://localhost:3072"
        ).split(","),
      );
      if (!returnURL)
        throw new AppError(
          "BAD_REQUEST",
          "The travel return origin is not approved",
          400,
        );
      const owner = await db.user.findUnique({
        where: { id: input.owner },
        select: { id: true, status: true },
      });
      if (!owner || owner.status !== "ACTIVE")
        throw new AppError(
          "FORBIDDEN",
          "The reservation account is not available",
          403,
        );
      let existing = await db.travelMerchantPayment.findUnique({
        where: { merchantReference: input.merchantReference },
      });
      if (existing) {
        if (
          existing.ownerId !== input.owner ||
          existing.amountMinor !== BigInt(input.amountMinor) ||
          existing.currency !== input.currency ||
          existing.test !== input.test ||
          existing.idempotencyKey !== idempotencyKey
        )
          throw new AppError(
            "CONFLICT",
            "The merchant reference is already associated with another request",
            409,
          );
        return publicPayment(existing);
      }
      const provider = paymentProvider("PAYSTACK");
      if (!provider)
        throw new AppError(
          "PROVIDER_UNAVAILABLE",
          "Connect a supported BPay payment processor",
          503,
        );
      let row;
      try {
        row = await db.travelMerchantPayment.create({
          data: {
            merchantReference: input.merchantReference,
            ownerId: input.owner,
            idempotencyKey,
            amountMinor: BigInt(input.amountMinor),
            currency: input.currency,
            test: input.test,
          },
        });
      } catch {
        throw new AppError(
          "CONFLICT",
          "Checkout initialization already exists. Reconcile before retrying",
          409,
        );
      }
      try {
        const result = await provider.createPayment({
          paymentIntentId: "travel_" + row.id,
          amountMinor: input.amountMinor,
          currency: input.currency,
          paymentMethod: "PAYSTACK_CARD",
          idempotencyKey,
          customerEmail: input.email,
          callbackUrl: returnURL,
          metadata: {
            kind: "BAZAARA_TRAVEL",
            travelPaymentId: row.id,
            reservationId: input.merchantReference,
            ownerId: input.owner,
          },
        });
        if (!result.checkoutUrl || !result.providerReference)
          throw Error("No checkout session");
        const url = new URL(result.checkoutUrl);
        if (url.protocol !== "https:" || url.username || url.password)
          throw Error("Invalid checkout URL");
        row = await db.travelMerchantPayment.update({
          where: { id: row.id },
          data: {
            providerReference: result.providerReference,
            checkoutUrl: url.href,
            status: "PENDING",
          },
        });
        return publicPayment(row);
      } catch {
        await db.travelMerchantPayment.update({
          where: { id: row.id },
          data: {
            status: "ATTENTION",
            failureMessage:
              "Checkout initialization outcome needs reconciliation; no automatic retry",
          },
        });
        throw new AppError(
          "PROVIDER_UNAVAILABLE",
          "BPay could not finalize checkout. Reconcile this request before retrying",
          503,
        );
      }
    },
  );
  app.get("/v1/travel/payment-intents/:id", async (request) => {
    check(request);
    return publicPayment(
      await getPayment((request.params as { id: string }).id),
    );
  });
  app.post(
    "/v1/travel/payment-intents/:id/refunds",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request) => {
      check(request);
      const { id } = request.params as { id: string },
        idempotencyKey = key(request),
        input = z
          .object({
            amountMinor: z.number().int().positive().max(100_000_000_000),
            currency: z.string().length(3),
            merchantReference: z.string().min(1).max(160),
          })
          .parse(request.body),
        payment = await getPayment(id);
      if (
        input.currency !== payment.currency ||
        input.merchantReference !== payment.merchantReference
      )
        throw new AppError(
          "CONFLICT",
          "This payment does not match the requested refund",
          409,
        );
      const existing = await db.travelMerchantRefund.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        if (
          existing.paymentId !== id ||
          existing.amountMinor !== BigInt(input.amountMinor)
        )
          throw new AppError(
            "CONFLICT",
            "This refund key belongs to another request",
            409,
          );
        return refundStatus(id, existing.id);
      }
      if (payment.status !== "CAPTURED")
        throw new AppError(
          "CONFLICT",
          "This payment is not eligible for a new refund",
          409,
        );
      const refund = await db.$transaction(
        async (tx) => {
          const reserved = await tx.travelMerchantRefund.aggregate({
            where: {
              paymentId: id,
              status: { notIn: ["FAILED", "CANCELLED"] },
            },
            _sum: { amountMinor: true },
          });
          if (
            !refundableAmount(
              payment.amountMinor,
              reserved._sum.amountMinor ?? 0n,
              input.amountMinor,
            )
          )
            throw new AppError(
              "CONFLICT",
              "This refund exceeds the remaining captured payment",
              409,
            );
          return tx.travelMerchantRefund.create({
            data: {
              paymentId: id,
              idempotencyKey,
              amountMinor: BigInt(input.amountMinor),
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      const provider = paymentProvider(payment.provider);
      if (!provider)
        throw new AppError(
          "PROVIDER_UNAVAILABLE",
          "The payment provider is unavailable",
          503,
        );
      try {
        const result = await provider.requestRefund({
          paymentIntentId: payment.id,
          refundId: refund.id,
          providerReference: payment.providerReference || undefined,
          amountMinor: input.amountMinor,
          currency: payment.currency,
          idempotencyKey,
          reason: "Supplier-approved travel cancellation",
        });
        const raw = result.raw as { id?: number } | undefined,
          reference = Number.isSafeInteger(raw?.id)
            ? String(raw!.id)
            : result.providerReference;
        await db.travelMerchantRefund.update({
          where: { id: refund.id },
          data: { status: "PENDING", providerReference: reference },
        });
        return refundStatus(id, refund.id);
      } catch {
        await db.travelMerchantRefund.update({
          where: { id: refund.id },
          data: {
            status: "ATTENTION",
            failureMessage:
              "Refund submission outcome needs reconciliation; never retry as a new refund",
          },
        });
        throw new AppError(
          "PROVIDER_UNAVAILABLE",
          "The refund needs reconciliation before another attempt",
          503,
        );
      }
    },
  );
  app.get(
    "/v1/travel/payment-intents/:id/refunds/:refundId",
    async (request) => {
      check(request);
      const p = request.params as { id: string; refundId: string };
      return refundStatus(p.id, p.refundId);
    },
  );
}

export async function finalizeTravelRefund(
  payment: Prisma.TravelMerchantPaymentGetPayload<{}>,
  refund: Prisma.TravelMerchantRefundGetPayload<{}>,
  client = db,
) {
  const { id, paymentId } = refund;
  return client.$transaction(
    async (tx) => {
      const claimed = await tx.travelMerchantRefund.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "PROCESSING" },
      });
      if (claimed.count !== 1)
        return tx.travelMerchantRefund.findUniqueOrThrow({ where: { id } });
      const { clearing, liability } = await accounts(tx, payment.currency),
        journal = await postJournal(tx, {
          reference: "bpay-travel-refund:" + id,
          kind: "TRAVEL_CUSTOMER_REFUND",
          currency: payment.currency,
          description:
            "Supplier reservation refund " + payment.merchantReference,
          lines: [
            {
              accountId: liability.id,
              direction: "DEBIT",
              amountMinor: refund!.amountMinor,
            },
            {
              accountId: clearing.id,
              direction: "CREDIT",
              amountMinor: refund!.amountMinor,
            },
          ],
        });
      const row = await tx.travelMerchantRefund.update({
          where: { id },
          data: { status: "SUCCEEDED", ledgerTransactionId: journal.id },
        }),
        completed = await tx.travelMerchantRefund.aggregate({
          where: { paymentId, status: "SUCCEEDED" },
          _sum: { amountMinor: true },
        });
      if (completed._sum.amountMinor === payment.amountMinor)
        await tx.travelMerchantPayment.update({
          where: { id: paymentId },
          data: { status: "REFUNDED" },
        });
      return row;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
