# BChat phone and device prototype

BChat runs separately on web/API ports 3060/4060. Registration requires a configured trusted OTP adapter; it never falls back to a public test code. Requests are signed by the registered device. Private message envelopes and local drafts use browser cryptography, and the service stores ciphertext in SQLite.

This is a static P-256 ECDH/AES-GCM prototype. It has no ratchet or forward secrecy and trusts the key directory, browser origin and service timestamps. Production needs an independently reviewed protocol and key lifecycle, real SMS/voice verification, push and offline delivery, TURN/group SFU, operational limits and backup infrastructure. `BCHAT_PUBLIC_DEPLOYMENT_REVIEWED` is an operator assertion, not security certification. BazID is not BChat identity and does not decrypt private chats.

## Run and verify

Use Node 22.16+ and configure the service/web `.env.example` files. The optional `BCHAT_WEB_ORIGIN` must match the public browser origin when deployed behind a proxy.

```sh
npm test --workspace @bazaara/bchat-api
npm run build --workspace @bazaara/bchat-web
npm run test:browser --workspace @bazaara/bchat-api
```

The browser harness requires an independently installed Playwright module and Chromium. Set `BCHAT_PLAYWRIGHT_MODULE` to its module path, `BCHAT_TEST_CHROMIUM` to the executable and optionally `BCHAT_TEST_ARTIFACTS` to an output directory. Build the web app first and keep ports 3060/4060 free. The harness creates a temporary database and an isolated local OTP adapter; it reads no production account data.

The service suite includes 14 security/cryptography checks and five teardown regression checks (19 tests including the nested fixture). The full Chromium journey verifies phone registration, discovery, two-client encrypted messages and edits, ciphertext drafts and reload, encrypted votes/checklists, authoritative game results, deletion tombstones, mobile layout, Escape/reduced motion, offline/retry, and absence of the private test phrase from HTTP envelopes/SQLite. This evidence proves those local paths, not independent cryptographic security or production delivery.

## Windows temporary-directory cleanup

Test fixtures own all SQLite connections, including connections reopened during persistence checks, and HTTP servers through one teardown. They await resource closure before removing the temporary `bchat-test-*` directory. Temporary Windows file locks receive bounded retries; a persistent deletion error or failed resource close still fails the suite. This only concerns generated test directories and does not delete the service data directory, account records or authentication secret.

The teardown regression uses actual SQLite connections and HTTP requests, with a removal guard that enforces Windows-style closed-handle requirements on Linux CI. Native Windows execution must still be verified on the target machine.
