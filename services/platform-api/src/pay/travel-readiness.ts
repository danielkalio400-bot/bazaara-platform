import { db } from "@bazaara/db";
import { env } from "../config.js";
import { paymentProvider } from "../payments/registry.js";
import { paymentModeMatches } from "./travel-policy.js";

/** Read-only configuration/storage probe. This never contacts a processor. */
export async function travelPaymentReadiness({
  client = db,
  enabled = process.env.TRAVEL_PAYMENTS_ENABLED === "true",
  processor = paymentProvider("PAYSTACK"),
  processorKey = env.PAYSTACK_SECRET_KEY,
  currencies = process.env.TRAVEL_SETTLEMENT_CURRENCIES ||
    "NGN,USD,GHS,ZAR,KES",
} = {}) {
  const mode = paymentModeMatches(true, processorKey)
    ? "test"
    : paymentModeMatches(false, processorKey)
      ? "live"
      : null;
  const result = {
    ready: false,
    mode,
    currencies: [
      ...new Set(
        currencies
          .split(",")
          .map((v) => v.trim())
          .filter((v) => /^[A-Z]{3}$/.test(v)),
      ),
    ],
    reason: "disabled" as
      | "disabled"
      | "processor_unavailable"
      | "storage_unavailable"
      | null,
    checkedAt: new Date().toISOString(),
    liveOperationVerified: false,
  };
  if (!enabled) return result;
  if (!mode || !processor)
    return { ...result, reason: "processor_unavailable" as const };
  const checks = await Promise.allSettled([
    client.travelMerchantPayment.findFirst({ select: { id: true } }),
    client.travelMerchantRefund.findFirst({ select: { id: true } }),
    client.ledgerAccount.findFirst({ select: { id: true } }),
    client.ledgerTransaction.findFirst({ select: { id: true } }),
  ]);
  if (checks.some((r) => r.status === "rejected"))
    return { ...result, reason: "storage_unavailable" as const };
  return { ...result, ready: true, reason: null };
}
