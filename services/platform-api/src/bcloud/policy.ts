// BAZID_BCLOUD_BULK01 — server-side constants, not client-controlled quotas.
export const FREE_QUOTA_BYTES = 5n * 1024n * 1024n * 1024n;
export const MAX_SINGLE_UPLOAD_BYTES = 50 * 1024 * 1024; // Larger objects need multipart support.
export const INTENT_LIFETIME_MS = 60 * 60 * 1000;

export function quotaAllowsUpload(quotaBytes: bigint, usedBytes: bigint, reservedBytes: bigint, requestedBytes: bigint) {
  return requestedBytes > 0n && usedBytes >= 0n && reservedBytes >= 0n &&
    usedBytes + reservedBytes + requestedBytes <= quotaBytes;
}
export function storageSummary(input: { quotaBytes: bigint; usedBytes: bigint; reservedBytes: bigint }) {
  return { quotaBytes: input.quotaBytes.toString(), usedBytes: input.usedBytes.toString(),
    reservedBytes: input.reservedBytes.toString(), availableBytes:
      (input.quotaBytes > input.usedBytes + input.reservedBytes
        ? input.quotaBytes - input.usedBytes - input.reservedBytes : 0n).toString() };
}
