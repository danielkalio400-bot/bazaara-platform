# Bazaara Authenticator product requirements

Source: “Bazaara Next Applications”, 08 October 2026, 13 pages. Status: **proposed / staging only**. Ecosystem 3; independently owned application. BazID owns identity, login/session, consent and recovery; this product owns domain records, workflows and permissions.

## Proposed capabilities

- Standards-based TOTP enrollment/display under RFC 6238 after security review
- Secure QR enrollment with issuer/account labels
- OS-supported passkey operations
- Protected backup/migration, recovery and revocation
- Device lock, privacy controls, accessibility and offline operation

## Implemented local planning workflow

Only synthetic issuer/account labels are accepted. The local lock hides labels and records local plan revocation; the button is not OS authentication. Unknown fields and provisioning URIs are rejected. No seed, QR, OTP, passkey or recovery function is implemented.

All demo records are synthetic and held in memory. The configuration screen is the default; loading, empty, error, offline, unauthorized and rate-limited states can be previewed. Feature configuration keeps every production capability `enabled=false`. Local tests exercise planning boundaries and do not prove production security or deployment.

## Security and ownership boundaries

- Use vetted cryptographic libraries and Android Keystore/iOS Keychain protections.
- Never log secrets, provisioning URIs, OTP seeds or recovery codes.
- Explicit secure export/import and lost-device threat modeling are required before beta.
- Authenticator is not BazID; it must never request the BazID password.
- High-sensitivity device secrets must never enter shared AI/search infrastructure.

Planned BazID scopes: `authenticator:devices:read`, `authenticator:devices:manage`. Connect through OIDC authorization code plus PKCE and consent. Enforce actual token/issuer/audience validation, expiry/revocation, permissions and resource ownership at the product API. The local guard is only a synthetic-input demonstration.

## Milestones and release gates

1. Establish contracts, scoped API ownership, logging and deployment standards; architecture/security review.
2. Replace synthetic adapters with an independently deployable reviewed vertical slice.
3. Collect the specialized evidence below, then privacy, accessibility, phone/tablet/desktop, operational monitoring, incident response, disaster recovery and rollback evidence.

- Offline codes after real device authentication
- Independent cryptography/device-keystore review
- Secure backup/migration and lost-device recovery without secret exposure

No source merge, Workspace launcher/manifest activation or live provider connection is performed. Preserve existing app source and private data ownership. TFM remains outside every ecosystem in its own Unity repository and release lifecycle.
