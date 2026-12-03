import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { fail, safeURL } from "../../../../packages/travel-ui/src/model.mjs";
import { origin, requestJSON } from "./providers.mjs";
function secret(env) {
  const raw = env.BOOKING_ENCRYPTION_KEY || "",
    key = Buffer.from(raw, "base64url");
  if (key.length !== 32 || !/^[A-Za-z0-9_-]{43}$/.test(raw))
    throw fail(
      "Configure the Booking private-data encryption key before checkout.",
      503,
    );
  return key;
}
export function protect(data, owner, env = process.env) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", secret(env), iv);
  cipher.setAAD(Buffer.from(owner));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((b) => b.toString("base64url"))
    .join(".");
}
export function unprotect(raw, owner, env = process.env) {
  const [iv, tag, data] = raw
      .split(".")
      .map((v) => Buffer.from(v, "base64url")),
    decipher = createDecipheriv("aes-256-gcm", secret(env), iv);
  decipher.setAAD(Buffer.from(owner));
  decipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([decipher.update(data), decipher.final()]).toString(),
  );
}
export function bpayAdapter(env = process.env, fetcher = fetch) {
  const request = async (path, body, key, method = "POST") => {
    if (!env.BOOKING_BPAY_ORIGIN || !env.BOOKING_BPAY_KEY)
      throw fail(
        "Connect BPay merchant checkout before collecting payment.",
        503,
      );
    return (
      await requestJSON(
        origin(env.BOOKING_BPAY_ORIGIN) + "/v1/travel/" + path,
        {
          method,
          body,
          headers: {
            authorization: "Bearer " + env.BOOKING_BPAY_KEY,
            ...(key ? { "idempotency-key": key } : {}),
          },
          fetcher,
        },
      )
    ).data;
  };
  return {
    configured() {
      try {
        secret(env);
        return !!env.BOOKING_BPAY_KEY && !!origin(env.BOOKING_BPAY_ORIGIN);
      } catch {
        return false;
      }
    },
    async readiness(offer) {
      const result = (reason, message, extra = {}) => ({
        ready: false,
        reason,
        message,
        checkedAt: new Date().toISOString(),
        ...extra,
      });
      if (!this.configured())
        return result("not_configured", "BPay checkout is not connected yet.");
      if (offer.liveMode && env.BOOKING_LIVE_ENABLED !== "true")
        return result(
          "live_disabled",
          "Live sales are disabled until supplier and BPay onboarding is complete.",
        );
      try {
        const value = await request("capabilities", undefined, null, "GET");
        if (!value || value.ready !== true) {
          const messages = {
            disabled: "BPay travel checkout is disabled on the payment server.",
            processor_unavailable:
              "The BPay payment processor is not configured yet.",
            storage_unavailable:
              "BPay payment storage is not ready. The operator must check the database migrations.",
          };
          return result(
            value?.reason || "unavailable",
            messages[value?.reason] ||
              "BPay checkout could not be verified. Try checking again.",
          );
        }
        if (value.mode !== (offer.liveMode ? "live" : "test"))
          return result(
            "mode_mismatch",
            "The supplier and BPay use different test/live modes. Checkout is paused.",
          );
        if (
          !Array.isArray(value.currencies) ||
          !value.currencies.includes(offer.currency)
        )
          return result(
            "currency_unavailable",
            "BPay is not configured to settle this reservation’s currency.",
          );
        return result(
          null,
          offer.liveMode
            ? "BPay is ready for this quote. You will review payment on the secure checkout page."
            : "BPay test checkout is ready for this quote. This is a supplier test reservation.",
          { ready: true, mode: value.mode },
        );
      } catch {
        return result(
          "unavailable",
          "BPay checkout is unavailable. No payment or reservation has been created.",
        );
      }
    },
    async initialize(record, email, key) {
      const value = await request(
        "payment-intents",
        {
          merchantReference: record.id,
          owner: record.owner,
          amountMinor: record.offer.totalMinor,
          currency: record.offer.currency,
          email,
          returnURL:
            (env.BOOKING_APP_ORIGIN || "http://localhost:3072") +
            "/connected?reservation=" +
            record.id,
          test: !record.offer.liveMode,
        },
        key,
      );
      if (
        typeof value.id !== "string" ||
        !/^[A-Za-z0-9_-]{1,160}$/.test(value.id) ||
        typeof value.checkoutURL !== "string"
      )
        throw fail("BPay returned an invalid checkout session.", 502);
      let url;
      try {
        url = new URL(value.checkoutURL);
      } catch {
        throw fail("BPay returned an invalid checkout URL.", 502);
      }
      const allowed = (env.BOOKING_CHECKOUT_ORIGINS || "")
        .split(",")
        .filter(Boolean)
        .map(origin);
      if (
        !allowed.includes(url.origin) ||
        url.username ||
        url.password ||
        url.hash
      )
        throw fail("The BPay checkout origin is not approved.", 502);
      if (
        value.amountMinor !== record.offer.totalMinor ||
        value.currency !== record.offer.currency ||
        value.merchantReference !== record.id ||
        value.test !== !record.offer.liveMode
      )
        throw fail(
          "BPay checkout did not match the reviewed amount, currency or mode.",
          502,
        );
      return { id: value.id, checkoutURL: url.href, status: "pending" };
    },
    async verify(record) {
      const result = await request(
        "payment-intents/" + encodeURIComponent(record.payment.id),
        undefined,
        null,
        "GET",
      );
      if (
        result.merchantReference !== record.id ||
        result.amountMinor !== record.offer.totalMinor ||
        result.currency !== record.offer.currency ||
        result.test !== !record.offer.liveMode
      )
        throw fail(
          "Payment verification did not match this reservation. Contact support.",
          409,
        );
      return {
        paid: result.status === "captured",
        status: ["pending", "captured", "failed", "refunded"].includes(
          result.status,
        )
          ? result.status
          : "unknown",
        receiptURL: safeURL(result.receiptURL),
        receipt:
          result.status === "captured"
            ? {
                paymentId: record.payment.id,
                reference:
                  typeof result.providerReference === "string"
                    ? result.providerReference.slice(0, 160)
                    : record.payment.id,
                amountMinor: result.amountMinor,
                currency: result.currency,
                capturedAt: Number.isFinite(Date.parse(result.capturedAt))
                  ? result.capturedAt
                  : null,
                test: result.test === true,
              }
            : null,
      };
    },
    async verifyRefund(record) {
      const value = await request(
        "payment-intents/" +
          encodeURIComponent(record.payment.id) +
          "/refunds/" +
          encodeURIComponent(record.refund.id),
        undefined,
        null,
        "GET",
      );
      if (
        value.amountMinor !== record.refund.amountMinor ||
        value.currency !== record.offer.currency ||
        value.merchantReference !== record.id
      )
        throw fail("Refund verification requires reconciliation.", 409);
      return {
        status:
          value.status === "succeeded"
            ? "succeeded"
            : value.status === "failed"
              ? "failed"
              : "pending",
      };
    },
    async refund(record, amountMinor) {
      if (
        !Number.isSafeInteger(amountMinor) ||
        amountMinor < 1 ||
        amountMinor > record.offer.totalMinor
      )
        throw fail("Invalid refund amount.");
      const result = await request(
        "payment-intents/" + encodeURIComponent(record.payment.id) + "/refunds",
        {
          amountMinor,
          currency: record.offer.currency,
          merchantReference: record.id,
        },
        "refund-" + record.id,
      );
      if (
        typeof result.id !== "string" ||
        result.amountMinor !== amountMinor ||
        result.currency !== record.offer.currency
      )
        throw fail("BPay refund did not match this cancellation.", 502);
      return {
        id: result.id,
        status: result.status === "succeeded" ? "succeeded" : "pending",
        amountMinor,
        currency: record.offer.currency,
      };
    },
  };
}
