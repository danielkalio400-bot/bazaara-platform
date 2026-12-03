import test from "node:test";
import assert from "node:assert/strict";
import { relyingParty, webauthnConfigured } from "./webauthn-policy.js";

test("WebAuthn development origin is fixed and production requires explicit HTTPS configuration", () => {
  assert.deepEqual(relyingParty({}), { rpID: "localhost", origin: "http://localhost:3004" });
  assert.equal(webauthnConfigured({ NODE_ENV: "production" }), false);
  assert.equal(webauthnConfigured({ NODE_ENV: "production", BAZID_WEBAUTHN_RP_ID: "localhost", BAZID_WEBAUTHN_ORIGIN: "https://localhost:3004" }), false);
  const good = { NODE_ENV: "production", BAZID_WEBAUTHN_RP_ID: "bazaara.test", BAZID_WEBAUTHN_ORIGIN: "https://id.bazaara.test" };
  assert.deepEqual(relyingParty(good), { rpID: "bazaara.test", origin: "https://id.bazaara.test" });
  for (const origin of ["http://id.bazaara.test", "https://bazaara.test.evil.test", "https://user:password@id.bazaara.test", "https://id.bazaara.test/path", "https://id.bazaara.test/?token=bad", "https://id.bazaara.test/#fragment", "not a URL"]) assert.equal(webauthnConfigured({ ...good, BAZID_WEBAUTHN_ORIGIN: origin }), false);
});
