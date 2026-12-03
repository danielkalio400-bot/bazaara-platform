# BMail API

Owner-scoped mailbox and durable delivery adapter for the unified 2026 web app. See `../../docs/PEOPLE-MAIL-UNIFIED-2026-COVERAGE.md` for exact implemented features and remaining internet email infrastructure.

Copy `.env.example` to `.env`, generate a random `PRODUCT_INTERNAL_SECRET` of at least 32 characters and set the same server-only secret in bmail-web. `DATA_DIR` is the private single-writer durable store root. Run `npm run dev --workspace=@bazaara/bmail-api` and `npm run dev --workspace=@bazaara/bmail-web` from the repository root. The product web proxy verifies the BazID session with `/v1/bazid/me`; the API accepts only signed short-lived product/method/path/owner identity tokens. Raw cookies and `x-bazaara-user` are not authentication.

`BMAIL_TRANSPORT_URL` is optional. Without it, drafts/search/snooze work and queueing send returns 503. A provider adapter must verify the sender, handle SMTP/DNS/signing/abuse controls, honor the delivery job's stable HTTP `idempotency-key`, and acknowledge acceptance accurately. HTTP acceptance is stored as `accepted`, not proof of recipient inbox delivery. Attachments are blocked because upload and malware scanning providers are absent. The API does not provision or claim an internet mailbox.

Run `npm test --workspace=@bazaara/bmail-api` for owner/auth/concurrency/migration/search/queue/retry/schedule/undo/idempotency tests.
