# BazID Unified 2026

BazID runs on port 3004 and uses the platform identity API on port 4000. Set server-only `API_BASE_URL` when the API is elsewhere. Registration, sessions and recovery require the PostgreSQL database configured by the platform API; UI pages alone do not create an identity service.

## Install the identity migration

From the repository root, using the configured database:

```sh
npm run db:generate --workspace=@bazaara/db
npm run db:migrate:deploy --workspace=@bazaara/db
npm run dev --workspace=@bazaara/platform-api
npm run dev --workspace=@bazaara/bazid-web
```

The v16 migration is `20261008120000_bazid_identity_recovery`; it adds optional private profile fields, unique public handles and hashed recovery codes. The additive Unified 2026 migration `20261008160000_unified_identity_security` adds passkeys, encrypted TOTP factors, security challenges, trusted devices and recovery requests. Existing account IDs remain unchanged. The updater copies source files; it does not silently migrate a database or dispatch notification deliveries.

## Implemented

- Five-step existing-email registration with separate private account names, optional private birthday/region, optional public display name and public handle. It preserves native PKCE authorization return paths.
- Identifier-first password sign-in using email, `@handle`, or an already verified E.164 phone. The first screen does not look up or expose account existence. Unknown/locked password attempts perform Argon2id verification work and return the same authentication error.
- Argon2id password storage, 12–256-character passphrases, local common-password/pattern/identifier screening, failed-attempt lockout and route rate limits. Local screening is not a comprehensive compromised-password database.
- Security Center with browser and native app sessions, individual/bulk revocation, password-change date, real sign-in activity and stored security notifications. A browser session is not a trusted recovery device.
- Ten random 160-bit one-time recovery codes, shown only upon creation and stored as SHA-256 hashes. Creation requires the current password and a fresh TOTP code when enabled. Regeneration invalidates all prior codes. Recovery atomically consumes a matching account proof, changes the Argon2id password, and revokes every browser/native session, outstanding authorization code and remaining recovery code.
- Password changes revoke all native sessions and outstanding authorization codes as well as other browser sessions. Security events queue in-app notifications and configured external channels; a queued notification does not prove external delivery.
- Same-origin browser mutations, 64 KiB streamed auth requests, 1 MiB upstream responses, upstream timeouts and no-store responses. Return destinations use the configured Bazaara origin allowlist.

## API paths

New API routes: `POST /v1/bazid/login/identifier`, `GET /v1/bazid/handles/availability`, `GET /v1/bazid/security`, `POST /v1/bazid/recovery/codes`, `POST /v1/bazid/recovery/complete`, `DELETE /v1/bazid/native-sessions/:sessionId`, and `POST /v1/bazid/sessions/revoke-others`.

`/v1/bazid/security` reports `release: "bazid-unified2026-v17"`, actual stored recovery-code counts and explicit factor configuration. Master passwords and recovery codes are never shared with connected apps through OIDC. Private first/last names, birth dates and recovery hashes are excluded from identity profile and token responses.

## Dependencies still required by the master specification

BMail mailbox/address provisioning, communication-channel verification, email/SMS/contact recovery, independently verified delayed-recovery approval, family/age/jurisdiction policy enforcement, multi-account isolation, workspace SSO/enterprise controls, production signing-key rotation and full infrastructure/abuse monitoring are not implemented by this upgrade. No unavailable factor is treated as proof. Optional birthday and region are currently stored privately without enforcing a regional/age eligibility rule. An existing session alone cannot enroll or remove protections. Device approval additionally requires a registered private-key signature.

Production notification delivery and OIDC signing require configured providers/keys. Do not interpret a local successful registration or an in-app security notification as verified email ownership or successful external delivery.

## Verification

Pure policy/schema and same-origin/request-bound tests run with Node and `tsx`. The identity integration test requires an explicitly isolated migrated PostgreSQL fixture and `BAZID_IDENTITY_FIXTURE=1`; it is skipped by default to avoid writing to a developer's ordinary database. It checks handle and verified-phone login, private-field exclusion, session ownership, recovery-code hashing, one-time replay including a concurrent race, native/browser/code revocation, password lockout and stored security notifications. No notification worker is started by that test.

## Unified security methods

Passkeys use maintained SimpleWebAuthn v14 libraries with required user verification, matching RP/origin, expiring hashed challenges, atomic counter updates and one-time challenge consumption. Biometrics/private keys stay with the authenticator. Configure server-only BAZID_WEBAUTHN_RP_ID and BAZID_WEBAUTHN_ORIGIN. Development defaults are localhost/http://localhost:3004; production fails closed without an explicit matching HTTPS domain/origin. Enrollment challenges are bound to the account's current password and MFA state. Password changes invalidate pending enrollment and recovery approvals.

Authenticator codes use RFC6238 SHA1/30-second/six-digit semantics with a one-step clock window and atomic last-used-step replay rejection. Setup secrets are encrypted with AES256-GCM using server-only BAZID_SECURITY_ENCRYPTION_KEY (32 random bytes encoded as base64); no enrollment is enabled without that key. The setup secret is displayed only in the enrolling response/UI and omitted from Security Center list responses. Password sign-in and sensitive password proof require TOTP when enabled; UV passkeys are an independent strong sign-in method. Local screening and route/account throttling are not a complete distributed risk engine.

Trusted recovery devices store public P256 keys durably; the browser stores a nonextractable signing key in IndexedDB. Registration requires password/TOTP proof plus a signed enrollment challenge. Recovery approval requires a fresh signed request, separate from a browser session cookie. Revoking a device cancels its outstanding recovery approvals. Clearing browser data loses the device key; save recovery codes too. Device trust and browser/native sessions are separate resources.

The recovery page now creates durable requests and accepts one-time recovery-code proof or trusted-device approval. Waiting periods never authorize a reset by elapsed time alone. Terminal states, expiry, attempt limits and opaque bearer capabilities prevent reference-only resets. Approved reset revokes old sessions, codes, passkeys, authenticator and trusted-device relationships and requires new enrollment. All changes queue security notifications; external delivery still requires a configured provider.

New paths under /v1/bazid: totp/setup, totp/confirm, totp; passkeys/options, passkeys/verify, passkeys/:id; auth/passkey/options and verify; devices/options, devices/verify, devices/:id, devices/recovery; recovery/requests, recovery/requests/:id and proof/reset/cancel. The browser allowlisted proxy is /api/native-bazid/security-factors/….

See [Unified coverage](../../docs/BAZID-BMEET-UNIFIED-2026-COVERAGE.md) for specification gaps and tests. These additions do not replace independent security review, comprehensive compromised-password screening, production key rotation, verified-channel provisioning, phishing/automation threat assessment or penetration testing.

The retained browser gate is `services/platform-api/src/identity/browser.integration.cjs`. Run it only with `BAZID_IDENTITY_FIXTURE=1`, a disposable migrated PostgreSQL identity API (workers disabled with `NODE_ENV=test`) and BazID pointing to that API. It needs Playwright and Chromium; `BAZID_PLAYWRIGHT_MODULE`, `BAZID_CHROMIUM_PATH`, `BAZID_BROWSER_URL` and `BAZID_BROWSER_ARTIFACT_DIR` select those local test resources. The gate uses a real virtual WebAuthn authenticator, signed cross-browser device recovery, forged-origin/signature/user-handle rejection, concurrent assertion replay, and four responsive widths. It never starts notification delivery.
