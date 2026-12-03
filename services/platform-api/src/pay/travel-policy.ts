import { timingSafeEqual } from "node:crypto";
export function merchantTokenMatches(
  header: string | undefined,
  secret: string | undefined,
) {
  if (!secret || secret.length < 32 || !header?.startsWith("Bearer "))
    return false;
  const a = Buffer.from(header.slice(7)),
    b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function paymentModeMatches(test: boolean, secret: string | undefined) {
  return (
    !!secret &&
    (test ? secret.startsWith("sk_test_") : secret.startsWith("sk_live_"))
  );
}
export function matchingCapture(
  expected: { amountMinor: bigint; currency: string },
  actual: { amountMinor?: number; currency?: string; status: string },
) {
  return (
    actual.status === "CAPTURED" &&
    Number.isSafeInteger(actual.amountMinor) &&
    BigInt(actual.amountMinor!) === expected.amountMinor &&
    actual.currency === expected.currency
  );
}
export function refundableAmount(
  captured: bigint,
  reserved: bigint,
  amount: number,
) {
  return (
    Number.isSafeInteger(amount) &&
    amount > 0 &&
    BigInt(amount) <= captured - reserved
  );
}
export function approvedReturnURL(raw: string, origins: readonly string[]) {
  try {
    const u = new URL(raw);
    return !u.username &&
      !u.password &&
      ["https:", "http:"].includes(u.protocol) &&
      origins.includes(u.origin) &&
      u.pathname === "/connected"
      ? u.href
      : null;
  } catch {
    return null;
  }
}
