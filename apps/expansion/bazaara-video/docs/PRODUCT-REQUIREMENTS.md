# Bazaara Video product requirements

Source: “Bazaara Next Applications”, 08 October 2026, 13 pages. Status: **proposed / staging only**. Ecosystem 2; independently owned application. BazID owns identity, login/session, consent and recovery; this product owns domain records, workflows and permissions.

## Proposed capabilities

- Creator channels, metadata, tags, uploads and publishing
- Encoding, thumbnails, captions and adaptive streaming delivery
- Discover, subscribe, playlists, history and recommendations
- Rights management, reporting, moderation and content review
- Analytics, monetization support and creator dashboards
- Parent-owned Livestreaming preparation, scheduling, broadcast, chat/moderation and replay

## Implemented local planning workflow

Metadata-only creator drafts and consent/rights/moderation preparation. Future live-preparation scheduling is inside Video and requires all safety controls. No files, ingest, stream keys, CDN, playback, broadcast, chat or replay exists.

All demo records are synthetic and held in memory. The configuration screen is the default; loading, empty, error, offline, unauthorized and rate-limited states can be previewed. Feature configuration keeps every production capability `enabled=false`. Local tests exercise planning boundaries and do not prove production security or deployment.

## Security and ownership boundaries

- Video is long-form creator content, separate from ZimZam and Biflix.
- Never upload or broadcast without explicit creator authorization.
- Secure uploads, transcoding, rate limits, CDN delivery and audience privacy need real reviewed providers.
- Livestreaming is a Video module; there is no new standalone Live app.

Planned BazID scopes: `video:read`, `video:manage`, `video:live:plan`. Connect through OIDC authorization code plus PKCE and consent. Enforce actual token/issuer/audience validation, expiry/revocation, permissions and resource ownership at the product API. The local guard is only a synthetic-input demonstration.

## Milestones and release gates

1. Establish contracts, scoped API ownership, logging and deployment standards; architecture/security review.
2. Replace synthetic adapters with an independently deployable reviewed vertical slice.
3. Collect the specialized evidence below, then privacy, accessibility, phone/tablet/desktop, operational monitoring, incident response, disaster recovery and rollback evidence.

- Owner authorization for unpublished content
- Media pipeline security, rights checks and moderation before public release
- Live reliability, recording consent, music rights, age/privacy protections and viewer controls

No source merge, Workspace launcher/manifest activation or live provider connection is performed. Preserve existing app source and private data ownership. TFM remains outside every ecosystem in its own Unity repository and release lifecycle.
