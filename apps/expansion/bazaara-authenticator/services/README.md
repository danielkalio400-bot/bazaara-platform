# Bazaara Authenticator service boundary

No production provider is connected. `staging.ts` validates synthetic scope/session/organization inputs only; it is not token verification. `domain.ts` owns the local product planning workflow. Replace these adapters with independently deployed per-product APIs after architecture and security review. BazID must use authorization code plus PKCE and scoped consent; product APIs must validate issuer, audience, expiry, revocation, role and resource ownership server-side. Never send private product data to another app by default.

Production operations return a configuration failure. There are no environment files, secrets, external network requests, cookies, private persistence, analytics or background services in this shell.
