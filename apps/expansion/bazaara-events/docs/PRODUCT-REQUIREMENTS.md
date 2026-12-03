# Bazaara Events product requirements

Source: “Bazaara Next Applications”, 08 October 2026, 13 pages. Status: **proposed / staging only**. Ecosystem 1; independently owned application. BazID owns identity, login/session, consent and recovery; this product owns domain records, workflows and permissions.

## Proposed capabilities

- Event creation, publishing/editing, organizer roles and dashboards
- Discovery feeds with category, region and date filters
- Capacity, ticket types, registrations and private attendee lists
- Wallet checkout through trusted server-side callbacks
- QR check-in, cancellation, refund, transfer and moderation policies

## Implemented local planning workflow

Synthetic organizer drafts, free reservation counts, duplicate/capacity checks and a visible cancellation-resolution marker. Paid reservations fail. Nothing publishes or issues admission.

All demo records are synthetic and held in memory. The configuration screen is the default; loading, empty, error, offline, unauthorized and rate-limited states can be previewed. Feature configuration keeps every production capability `enabled=false`. Local tests exercise planning boundaries and do not prove production security or deployment.

## Security and ownership boundaries

- Wallet/payment processors own settlement. Never store card or wallet secrets or create a second ledger.
- Paid admission requires verified server-side payment events; a client success signal never issues a ticket.
- Apply visibility, privacy and age protections to discovery, invitations and registration.

Planned BazID scopes: `events:read`, `events:organize`. Connect through OIDC authorization code plus PKCE and consent. Enforce actual token/issuer/audience validation, expiry/revocation, permissions and resource ownership at the product API. The local guard is only a synthetic-input demonstration.

## Milestones and release gates

1. Establish contracts, scoped API ownership, logging and deployment standards; architecture/security review.
2. Replace synthetic adapters with an independently deployable reviewed vertical slice.
3. Collect the specialized evidence below, then privacy, accessibility, phone/tablet/desktop, operational monitoring, incident response, disaster recovery and rollback evidence.

- Ticket integrity and trusted payment reconciliation
- Organizer permissions and attendee isolation
- Visible cancellation and refund-resolution behavior

No source merge, Workspace launcher/manifest activation or live provider connection is performed. Preserve existing app source and private data ownership. TFM remains outside every ecosystem in its own Unity repository and release lifecycle.
