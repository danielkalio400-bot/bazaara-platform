import test from "node:test";
import assert from "node:assert/strict";
import { FREE_QUOTA_BYTES, quotaAllowsUpload, storageSummary } from "./policy.js";

test("every free account receives five GiB", () => {
  assert.equal(FREE_QUOTA_BYTES, 5368709120n);
});
test("reserved and used bytes both count toward the limit", () => {
  assert.equal(quotaAllowsUpload(100n, 70n, 20n, 10n), true);
  assert.equal(quotaAllowsUpload(100n, 70n, 20n, 11n), false);
  assert.equal(quotaAllowsUpload(100n, 70n, 0n, 0n), false);
});
test("storage reporting uses serialized integers", () => {
  assert.deepEqual(storageSummary({quotaBytes: 100n, usedBytes: 60n, reservedBytes: 20n}),
    { quotaBytes: "100", usedBytes: "60", reservedBytes: "20", availableBytes: "20" });
});
