import { db, Prisma } from "@bazaara/db";
import { postJournal } from "@bazaara/ledger";
import { AppError } from "../errors.js";
import { env } from "../config.js";
import { paymentProvider } from "../payments/registry.js";
import { compareProviderCapture } from "../payments/provider.js";
import { monnifyConfigured } from "../payments/monnify.js";
import type { ExternalPaymentMethod } from "@bazaara/contracts";
import { queueBusinessFoodOrderReceivedTx } from "./notifications.js";

export type FoodPaymentMethod = "BAZAARA_PAY" | ExternalPaymentMethod;

function safeMinor(value: bigint) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new Error("Monetary value exceeds transport range");
  return amount;
}

async function ensureWalletAccountTx(
  tx: Prisma.TransactionClient,
  input: { ownerKey: string; currency: string; userId?: string | null },
) {
  let wallet = await tx.wallet.findUnique({ where: { ownerKey_currency: { ownerKey: input.ownerKey, currency: input.currency } } });
  if (!wallet) {
    wallet = await tx.wallet.create({
      data: {
        ownerKey: input.ownerKey,
        currency: input.currency,
        userId: input.userId ?? null,
        status: "ACTIVE",
      },
    });
  }
  if (wallet.status !== "ACTIVE") throw new AppError("CONFLICT", "Wallet is not active", 409);
  let account = await tx.ledgerAccount.findFirst({
    where: { walletId: wallet.id, currency: input.currency, kind: "WALLET_LIABILITY" },
  });
  if (!account) {
    account = await tx.ledgerAccount.create({
      data: {
        walletId: wallet.id,
        code: `wallet:${wallet.id}:${input.currency}`,
        currency: input.currency,
        kind: "WALLET_LIABILITY",
      },
    });
  }
  return { wallet, account };
}

async function accountBalanceTx(tx: Prisma.TransactionClient, accountId: string) {
  const grouped = await tx.ledgerEntry.groupBy({
    by: ["direction"],
    where: { accountId },
    _sum: { amountMinor: true },
  });
  let credit = 0n;
  let debit = 0n;
  for (const row of grouped) {
    if (row.direction === "CREDIT") credit = row._sum.amountMinor ?? 0n;
    else debit = row._sum.amountMinor ?? 0n;
  }
  return credit - debit;
}

export async function settleFoodPaymentTx(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    orderId: string;
    paymentMethod: FoodPaymentMethod;
    amountMinor: bigint;
    currency: string;
  },
) {
  if (input.paymentMethod === "BAZAARA_PAY") {
    const source = await ensureWalletAccountTx(tx, {
      ownerKey: `user:${input.userId}`,
      currency: input.currency,
      userId: input.userId,
    });
    const available = await accountBalanceTx(tx, source.account.id);
    if (available < input.amountMinor) {
      throw new AppError(
        "CONFLICT",
        `Insufficient Wallet balance. Available ${safeMinor(available)} minor units.`,
        409,
      );
    }

    const clearing = await ensureWalletAccountTx(tx, {
      ownerKey: "platform:bazaara:food-clearing",
      currency: input.currency,
    });

    const journal = await postJournal(tx, {
      reference: `food-wallet:${input.orderId}`,
      kind: "FOOD_PAYMENT",
      currency: input.currency,
      description: `Food order ${input.orderId}`,
      lines: [
        { accountId: source.account.id, direction: "DEBIT", amountMinor: input.amountMinor },
        { accountId: clearing.account.id, direction: "CREDIT", amountMinor: input.amountMinor },
      ],
    });

    await tx.payment.create({
      data: {
        internalReference: `FOOD:${input.orderId}`,
        provider: "BAZAARA_PAY",
        status: "CAPTURED",
        amountMinor: input.amountMinor,
        currency: input.currency,
        ledgerTransactionId: journal.id,
      },
    });

    return { paymentStatus: "PAID" as const };
  }

  await tx.payment.create({
    data: {
      internalReference: `FOOD:${input.orderId}`,
      provider: "MONNIFY",
      status: "CREATED",
      amountMinor: input.amountMinor,
      currency: input.currency,
    },
  });
  return { paymentStatus: "PENDING" as const };
}

export async function settleFoodCourierTx(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.foodOrder.findUniqueOrThrow({ where: { id: orderId }, include: { economics: true } });
  if (order.status !== "DELIVERED" || order.paymentStatus !== "PAID" || order.paymentMethod !== "BAZAARA_PAY" ||
      !order.courierUserId || !order.deliveryPinVerifiedAt || order.deliveryPinVerifiedBy !== order.courierUserId || !order.economics) return;

  const { currency, totalMinor, deliveryFeeMinor, tipMinor, economics, courierUserId } = order;
  const payout = economics.courierNetMinor + tipMinor;
  if (economics.courierGrossMinor !== deliveryFeeMinor || economics.courierNetMinor < 0n ||
      economics.goCommissionMinor < 0n || economics.courierNetMinor + economics.goCommissionMinor !== deliveryFeeMinor ||
      tipMinor < 0n || payout <= 0n || payout > totalMinor) return;

  const reference = `food-courier-settle:${orderId}`;
  if (await tx.ledgerTransaction.findUnique({ where: { reference }, select: { id: true } })) return;
  const payment = await tx.payment.findUnique({
    where: { internalReference: `FOOD:${orderId}` },
    include: { ledgerTransaction: { include: { entries: { include: { account: { include: { wallet: true } } } } } } },
  });
  const capture = payment?.ledgerTransaction;
  if (payment?.provider !== "BAZAARA_PAY" || payment.status !== "CAPTURED" || payment.currency !== currency ||
      payment.amountMinor !== totalMinor || capture?.reference !== `food-wallet:${orderId}` ||
      capture.kind !== "FOOD_PAYMENT" || capture.currency !== currency || capture.entries.length !== 2) return;
  const payer = capture.entries.find(entry => entry.direction === "DEBIT" && entry.amountMinor === totalMinor);
  const clearing = capture.entries.find(entry => entry.direction === "CREDIT" && entry.amountMinor === totalMinor);
  if (payer?.account.wallet?.userId !== order.userId || clearing?.account.wallet?.ownerKey !== "platform:bazaara:food-clearing") return;

  await tx.$queryRaw`SELECT "id" FROM "LedgerAccount" WHERE "id" = ${clearing.accountId} FOR UPDATE`;
  if (await accountBalanceTx(tx, clearing.accountId) < payout) return;
  const walletKey = { ownerKey: `user:${courierUserId}`, currency };
  const destination = await tx.wallet.findUnique({ where: { ownerKey_currency: walletKey }, select: { status: true, userId: true } });
  if (destination && (destination.status !== "ACTIVE" || destination.userId !== courierUserId)) return;
  const courier = await ensureWalletAccountTx(tx, { ...walletKey, userId: courierUserId });
  await postJournal(tx, {
    reference, kind: "FOOD_COURIER_SETTLEMENT", currency,
    description: `Verified Food delivery ${orderId}`,
    lines: [
      { accountId: clearing.accountId, direction: "DEBIT", amountMinor: payout },
      { accountId: courier.account.id, direction: "CREDIT", amountMinor: payout },
    ],
  });
}

export async function foodPaymentCapabilities(userId: string) {
  const wallet = await db.wallet.findUnique({
    where: { ownerKey_currency: { ownerKey: `user:${userId}`, currency: env.CURRENCY } },
  });
  let walletBalanceMinor = 0;
  if (wallet) {
    const account = await db.ledgerAccount.findFirst({
      where: { walletId: wallet.id, currency: env.CURRENCY, kind: "WALLET_LIABILITY" },
    });
    if (account) {
      const grouped = await db.ledgerEntry.groupBy({
        by: ["direction"],
        where: { accountId: account.id },
        _sum: { amountMinor: true },
      });
      let credit = 0n;
      let debit = 0n;
      for (const row of grouped) {
        if (row.direction === "CREDIT") credit = row._sum.amountMinor ?? 0n;
        else debit = row._sum.amountMinor ?? 0n;
      }
      walletBalanceMinor = safeMinor(credit - debit);
    }
  }

  const [providerReady, profile] = await Promise.all([
    Promise.resolve(monnifyConfigured()),
    db.payProfile.findUnique({ where: { userId }, select: { pinHash: true, pinLockedUntil: true } }),
  ]);
  return {
    currency: env.CURRENCY,
    walletBalanceMinor,
    walletPinSet: Boolean(profile?.pinHash),
    walletPinLockedUntil: profile?.pinLockedUntil?.toISOString() ?? null,
    methods: [
      {
        key: "BAZAARA_PAY" as const,
        label: "Wallet",
        available: true,
        reason: walletBalanceMinor > 0 ? null : "Add money to Wallet before using your wallet.",
      },
      {
        key: "MONNIFY_CARD" as const,
        label: "Card",
        available: providerReady,
        reason: providerReady ? null : "Card payments require the configured payment provider.",
      },
      {
        key: "MONNIFY_BANK" as const,
        label: "Bank transfer",
        available: providerReady,
        reason: providerReady ? null : "Bank transfer requires the configured payment provider.",
      },
    ],
  };
}

function foodPaymentReference(orderId: string) {
  return `FOOD:${orderId}`;
}

export async function initializeFoodPayment(input: {
  userId: string;
  orderId: string;
  idempotencyKey: string;
  returnOrigin?: string | null;
}) {
  const order = await db.foodOrder.findFirst({
    where: { id: input.orderId, userId: input.userId },
    include: { user: { include: { emails: { where: { isPrimary: true }, take: 1 } } } },
  });
  if (!order) throw new AppError("NOT_FOUND", "Food order not found", 404);
  if (order.status === "CANCELLED") throw new AppError("CONFLICT","This Food order was cancelled.",409);
  if (order.paymentStatus === "PAID") return { alreadyPaid: true, checkoutUrl: null, paymentStatus: order.paymentStatus };
  if (!/^(MONNIFY|PAYSTACK)_(CARD|BANK)$/.test(order.paymentMethod)) {
    throw new AppError("CONFLICT", "This Food order does not use an external payment method", 409);
  }

  const email = order.user.emails[0]?.email;
  if (!email) throw new AppError("CONFLICT", "A primary BazID email is required for online payment", 409);

  const payment = await db.payment.findUnique({ where: { internalReference: foodPaymentReference(order.id) } });
  if (!payment) throw new AppError("CONFLICT", "Food payment record is missing", 409);

  const provider = paymentProvider(payment.providerReference ? payment.provider : "MONNIFY");
  if (!provider) throw new AppError("PROVIDER_UNAVAILABLE","Online payments are not configured.",503);
  if (payment.providerCheckoutUrl && payment.status==="PENDING") {
    return {alreadyPaid:false,checkoutUrl:payment.providerCheckoutUrl,providerReference:payment.providerReference,paymentStatus:"PENDING"};
  }

  const callbackOrigin = (input.returnOrigin || env.FOOD_WEB_BASE_URL).replace(/\/$/, "");
  const result = await provider.createPayment({
    paymentIntentId: `food-${order.id}`,
    amountMinor: safeMinor(order.totalMinor),
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    idempotencyKey: provider.key==="MONNIFY" ? "food-"+(payment.providerReference ?? payment.id) : input.idempotencyKey,
    customerEmail: email,
    customerName: order.user.displayName ?? undefined,
    callbackUrl: `${callbackOrigin}/orders/${encodeURIComponent(order.id)}?payment=return`,
    channels: order.paymentMethod.endsWith("_CARD") ? ["card"] : ["bank", "bank_transfer", "ussd"],
    metadata: {
      vertical: "FOOD",
      foodOrderId: order.id,
      orderNumber: order.orderNumber,
      userId: input.userId,
    },
  });
  if (!result.checkoutUrl) throw new AppError("CONFLICT", "Payment provider did not return a checkout URL", 409);

  const attached = await db.$transaction(async tx=>{
    const patched=await tx.payment.updateMany({where:{id:payment.id,providerReference:payment.providerReference,status:{in:["CREATED","PENDING","FAILED"]}},
      data:{provider:provider.key,providerReference:result.providerReference,providerCheckoutUrl:result.checkoutUrl,status:"PENDING"}});
    if (!patched.count) return false;
    await tx.foodOrder.updateMany({where:{id:order.id,paymentStatus:{not:"PAID"}},data:{paymentStatus:"PENDING"}});
    return true;
  });
  if(!attached) throw new AppError("CONFLICT","The payment changed. Refresh the order.",409);

  return {
    alreadyPaid: false,
    checkoutUrl: result.checkoutUrl,
    providerReference: result.providerReference,
    paymentStatus: "PENDING",
  };
}

export async function reconcileFoodPayment(input: { userId: string; orderId: string }) {
  const order = await db.foodOrder.findFirst({ where: { id: input.orderId, userId: input.userId } });
  if (!order) throw new AppError("NOT_FOUND", "Food order not found", 404);
  if (order.status === "CANCELLED") throw new AppError("CONFLICT","This Food order was cancelled.",409);
  if (order.paymentStatus === "PAID") return { reconciled: true, paymentStatus: "PAID", orderId: order.id };
  if (!/^(MONNIFY|PAYSTACK)_(CARD|BANK)$/.test(order.paymentMethod)) {
    throw new AppError("CONFLICT", "This order does not require provider reconciliation", 409);
  }

  const payment = await db.payment.findUnique({ where: { internalReference: foodPaymentReference(order.id) } });
  if (!payment?.providerReference) throw new AppError("CONFLICT", "Payment has not been initialized yet", 409);
  const provider = paymentProvider(payment.provider);
  if (!provider?.reconcile) throw new AppError("PROVIDER_UNAVAILABLE", "Payment reconciliation is unavailable", 503);

  const result = await provider.reconcile(payment.providerReference);
  const comparison = compareProviderCapture({
    expectedAmountMinor: safeMinor(order.totalMinor),
    expectedCurrency: order.currency,
    reportedAmountMinor: result.amountMinor,
    reportedCurrency: result.currency,
  });

  if (result.status === "CAPTURED") {
    if (!comparison.matches) {
      throw new AppError("CONFLICT", "Payment amount or currency did not match this Food order", 409);
    }

    await db.$transaction(async tx => {
      const captured=await tx.payment.updateMany({where:{id:payment.id,providerReference:payment.providerReference,status:{in:["CREATED","PENDING","FAILED"]}},data:{status:"CAPTURED"}});
      if(!captured.count) return;
      const newlyPaid = await tx.foodOrder.updateMany({
        where: { id: order.id, status:{not:"CANCELLED"}, paymentStatus: { not: "PAID" } },
        data: { paymentStatus: "PAID" },
      });
      if (!newlyPaid.count) throw new AppError("CONFLICT","The Food order is no longer payable.",409);
      await queueBusinessFoodOrderReceivedTx(tx, order.id);
    });
  }

  if (result.status === "FAILED") {
    await db.$transaction(async tx => {
      const failed = await tx.payment.updateMany({
        where: { id: payment.id, providerReference: payment.providerReference, status: { in: ["CREATED", "PENDING"] } },
        data: { status: "FAILED" },
      });
      if (failed.count) {
        await tx.foodOrder.updateMany({
          where: { id: order.id, status: { not: "CANCELLED" }, paymentStatus: { not: "PAID" } },
          data: { paymentStatus: "FAILED" },
        });
      }
    });
  }

  const current = await db.foodOrder.findUniqueOrThrow({ where: { id: order.id }, select: { paymentStatus: true } });
  return { reconciled: true, paymentStatus: current.paymentStatus, orderId: order.id };
}
