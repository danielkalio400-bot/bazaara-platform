# BazLenz unified web

AI Select supports local rectangle/brush selection, keyboard selection fields, image and selection export, seven configured image operations, per-action transmission consent, reviewed image history, undo/redo and restoring the original. Images stay local until the user explicitly applies a confirmed operation. Changing the source or leaving the studio cancels the pending request; delayed responses cannot replace a newer source or its history.

The edit route fully decodes still PNG/JPEG/WebP sources and provider results with sharp. It requires a matching nonempty opaque grayscale PNG mask and rejects truncated, mismatched, animated, oversized and invalid images. Source normalization removes metadata. Local lossless compositing preserves unselected decoded source pixels even if the provider edits outside the requested mask. Provider output must retain the source dimensions.

AI editing requires `BAZAARA_IMAGE_EDIT_ENDPOINT` and optional server-only API key. It must implement the multipart image/mask/operation/prompt protocol and return a genuine PNG or WebP. HTTPS is required for remote providers; explicit loopback HTTP is accepted for a local service. Recognition/OCR/visual matches use a separate `BAZAARA_VISION_ENDPOINT`. Local selection/crop/export remains available without a model provider. Video cleanup, tracking/reconstruction, and provenance/authenticity detection require additional providers and are not simulated. The image service receives only the explicitly selected local image, its mask and instruction; the app does not read BChat content.

Saved scans contain notes and image metadata, not uploaded image files. The saved-scan BFF verifies the session cookie against a fixed BazID `/v1/bazid/me` endpoint and derives the account subject from that response. It ignores browser subject cookies and identity headers. Same-origin mutation checks use validated Host authority; forwarded headers cannot select a target origin. Set `BAZLENS_WEB_ORIGIN` to the external origin behind a TLS proxy. Service requests use a server-only shared secret and are bounded and timed. `services/bazlens-api` stores at most 300 notes per verified account in its local alpha JSON store, with atomic writes and serialized changes within one process; it is intended for one local writer.

Verification from the repository root:

- `npm test --workspace=@bazaara/bazlens-web` checks the real edit and saved-scan routes with captured, bounded provider/identity responses.
- `npm test --workspace=@bazaara/bazlens-api` checks authenticated owner isolation, rejected anonymous/unsafe subjects, payload limits and concurrent persistence.
- `npm run typecheck --workspace=@bazaara/bazlens-web`.
- `BAZAARA_NEXT_DIST_DIR=.next-v17-verified npm run build --workspace=@bazaara/bazlens-web`.
- `BAZAARA_NEXT_DIST_DIR=.next-v17-verified node apps/bazlens-web/test/browser.mjs` after the build, with `PLAYWRIGHT_MODULE`/`CHROMIUM_EXECUTABLE` set when required by the local machine.

Browser tests use disposable genuine PNG files and explicitly labeled local image-service fixtures. They verify UI behavior and the HTTP image protocol, not model quality or external provider availability.
