# Bazaara Sign product requirements

Source: “Bazaara Next Applications”, 08 October 2026, 13 pages. Status: **proposed / staging only**. Ecosystem 3; independently owned application. BazID owns identity, login/session, consent and recovery; this product owns domain records, workflows and permissions.

## Proposed capabilities

- Sign requests, recipients, routing order and reminders
- Templates, fields and signable document preview
- Explicit signer consent, authentication and audit record
- Tamper-evident completed document package
- Completion status, revocation and document archive
- Workspace, Docs and PDF integration through scoped APIs

## Implemented local planning workflow

Synthetic request metadata and explicit consent-preview records. Authorization is a local fixture, not authentication. Consent previews cannot be edited through draft-edit operations. No signature, document file, completed PDF or legal evidence is created.

All demo records are synthetic and held in memory. The configuration screen is the default; loading, empty, error, offline, unauthorized and rate-limited states can be previewed. Feature configuration keeps every production capability `enabled=false`. Local tests exercise planning boundaries and do not prove production security or deployment.

## Security and ownership boundaries

- Legal validity, identity assurance, retention and evidentiary requirements need jurisdiction/legal review.
- Never silently sign or infer signer identity from an editable label.
- Only request owners and authorized recipients may access documents.
- Keep completed documents immutable and independently verify signing history.

Planned BazID scopes: `sign:requests:read`, `sign:requests:write`, `sign:consent`. Connect through OIDC authorization code plus PKCE and consent. Enforce actual token/issuer/audience validation, expiry/revocation, permissions and resource ownership at the product API. The local guard is only a synthetic-input demonstration.

## Milestones and release gates

1. Establish contracts, scoped API ownership, logging and deployment standards; architecture/security review.
2. Replace synthetic adapters with an independently deployable reviewed vertical slice.
3. Collect the specialized evidence below, then privacy, accessibility, phone/tablet/desktop, operational monitoring, incident response, disaster recovery and rollback evidence.

- Explicit signer action and scoped recipient authorization
- Completed-document integrity and verifiable evidence
- Jurisdiction/legal, retention and identity-assurance review

No source merge, Workspace launcher/manifest activation or live provider connection is performed. Preserve existing app source and private data ownership. TFM remains outside every ecosystem in its own Unity repository and release lifecycle.
