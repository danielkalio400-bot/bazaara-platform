import assert from "node:assert/strict";
import test from "node:test";
import { passwordPolicyError } from "./password-policy.js";
import { handlePolicyError, normalizeHandle, parsePrivateBirthday } from "./identifier-policy.js";
import { identifierLoginSchema, registerSchema } from "./schemas.js";

test("password policy rejects common words, patterns and account names without forcing character classes", () => {
  for (const password of ["Password123456!", "aaaaaaaaaaaa", "123456789012", "abababababab"]) assert.ok(passwordPolicyError(password));
  assert.ok(passwordPolicyError("myDanielLongPassphrase", ["Daniel", "daniel@example.test"]));
  assert.equal(passwordPolicyError("quiet rivers carry moonlight"), undefined);
  assert.equal(passwordPolicyError("空に浮かぶ七色の静かな雲たち"), undefined);
  assert.equal(passwordPolicyError("!@#$%^&*()<>?"), undefined);
  assert.ok(passwordPolicyError("x".repeat(257)));
});
test("public handles normalize and reject reserved or malformed identities", () => {
  assert.equal(normalizeHandle(" @River.Cloud "), "river.cloud");
  for (const handle of ["admin", "s.u.p.p.o.r.t", "ab", "123name", "foo..bar", "foo.", "john@host.test"]) assert.ok(handlePolicyError(handle));
  assert.equal(handlePolicyError("river.cloud_7"), undefined);
});
test("private birthday validation rejects impossible and future calendar dates", () => {
  assert.equal(parsePrivateBirthday("2025-02-29"), undefined);
  assert.equal(parsePrivateBirthday("2000-13-01"), undefined);
  assert.equal(parsePrivateBirthday("2999-01-01"), undefined);
  assert.equal(parsePrivateBirthday("2000-02-29")?.toISOString(), "2000-02-29T00:00:00.000Z");
});
test("registration schemas keep optional legacy compatibility while validating new fields", () => {
  assert.equal(registerSchema.parse({ email: "person@example.test", password: "a unique long passphrase", handle: "@Cloud.River", region: "ng" }).handle, "cloud.river");
  assert.equal(registerSchema.safeParse({ email: "person@example.test", password: "a unique long passphrase", birthDate: "2025-02-30" }).success, false);
  assert.equal(identifierLoginSchema.parse({ identifier: " @cloud.river ", password: "anything" }).identifier, "@cloud.river");
});
