import { env } from "../config.js";

export function resendLocalEnabled() {
  return env.NODE_ENV === "development" &&
    process.env.BAZAARA_RESEND_LOCAL_ENABLED === "true";
}

export async function sendResendEmail(input: {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}) {
  if (!resendLocalEnabled()) {
    throw new Error("Local Resend delivery is disabled");
  }

  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const recipient = process.env.BAZAARA_RESEND_TEST_EMAIL;

  if (!key || !from || !recipient) {
    throw new Error("Resend configuration is incomplete");
  }

  if (input.to !== recipient) {
    throw new Error("Recipient is outside the local test allowlist");
  }

  const response = await fetch(
    "https://api.resend.com/emails",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.text
      }),
      signal: AbortSignal.timeout(15000)
    }
  );

  if (!response.ok) {
    throw new Error(`Resend HTTP ${response.status}`);
  }

  const result = await response.json() as { id?: string };

  if (!result.id) {
    throw new Error("Resend returned no email ID");
  }

  return { id: result.id };
}