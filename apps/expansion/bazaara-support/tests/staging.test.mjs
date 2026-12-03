import test from "node:test";
import assert from "node:assert/strict";
import { guard, localActor, productionUnavailable } from "../services/staging.ts";
const now = 1791504000000;
test("scope guard rejects expired, revoked, missing permission and cross-tenant actors", () => {
  const actor = localActor(["demo:read"]);
  assert.equal(guard(null, "demo:read", "demo-studio", now).code, "unauthorized");
  assert.equal(guard({ ...actor, expiresAt: now }, "demo:read", "demo-studio", now).code, "expired");
  assert.equal(guard({ ...actor, revoked: true }, "demo:read", "demo-studio", now).code, "revoked");
  assert.equal(guard(actor, "demo:write", "demo-studio", now).code, "forbidden");
  assert.equal(guard(actor, "demo:read", "another-organization", now).code, "forbidden");
  assert.equal(guard(actor, "demo:read", "demo-studio", now).ok, true);
});
test("production operations remain disabled", () => {
  assert.deepEqual(productionUnavailable().code, "configuration");
});
