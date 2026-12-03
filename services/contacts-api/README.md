# BContacts API

Private owner contacts, reviewed imports, duplicate merge, Trash, conflict-aware edits and selected-field vCard/QR sharing for contacts-web. See `../../docs/PEOPLE-MAIL-UNIFIED-2026-COVERAGE.md` for exact features and outstanding providers.

Configure matching server-only random `CONTACTS_INTERNAL_SECRET` values of at least 32 characters, a private single-writer `CONTACTS_DATA_ROOT` and trusted `PLATFORM_API_ORIGIN` in the web app. The proxy verifies BazID `/v1/bazid/me`; the API requires a signed product/method/path/owner identity token. Start with `npm run dev --workspace=@bazaara/contacts-api` and `npm run dev --workspace=@bazaara/contacts-web` after creating `.env` files.

Imports preview without saving and require `confirm:true` to commit. Keep the preview's `importId` when retrying so duplicate confirmation cannot create another batch. Updates can include a stale `version` and reviewed `base`; non-overlapping fields merge and conflicts return 409. Merge requires both reviewed record versions. Share accepts one owner contact ID and an explicit safe field list including name; private notes and addresses are excluded unless selected. Full owner export is an explicit separate operation. Device/SIM/external-provider sync, OCR, discovery/payment transports and scheduled expired-Trash physical cleanup are absent.

Run `npm test --workspace=@bazaara/contacts-api` for signed-owner, durable concurrency, import, conflict, merge, Trash and privacy tests.
