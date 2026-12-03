# Bazaara Support product requirements

Source: “Bazaara Next Applications”, 08 October 2026, 13 pages. Status: **proposed / staging only**. Ecosystem 1; independently owned application. BazID owns identity, login/session, consent and recovery; this product owns domain records, workflows and permissions.

## Proposed capabilities

- Ticket intake, assignment, priority/status transitions and workflow templates
- Live support chat and asynchronous case responses
- Knowledge base, FAQs, SLA timers, escalation and supervisor review
- Role-aware customer verification, product access and notifications
- Audit events and aggregate quality insights with minimized private data

## Implemented local planning workflow

Synthetic case intake and sequential agent status transitions. Scope checks reject other organizations/customers and missing permissions. Minimal in-memory audit entries are not a tamper-evident production audit trail.

All demo records are synthetic and held in memory. The configuration screen is the default; loading, empty, error, offline, unauthorized and rate-limited states can be previewed. Feature configuration keeps every production capability `enabled=false`. Local tests exercise planning boundaries and do not prove production security or deployment.

## Security and ownership boundaries

- Scope every case by organization, customer and authorized product.
- Support agents have no default access to BazID recovery data.
- Account recovery/payment disputes need dedicated approvals; local case changes are never those actions.

Planned BazID scopes: `support:cases:read`, `support:cases:write`. Connect through OIDC authorization code plus PKCE and consent. Enforce actual token/issuer/audience validation, expiry/revocation, permissions and resource ownership at the product API. The local guard is only a synthetic-input demonstration.

## Milestones and release gates

1. Establish contracts, scoped API ownership, logging and deployment standards; architecture/security review.
2. Replace synthetic adapters with an independently deployable reviewed vertical slice.
3. Collect the specialized evidence below, then privacy, accessibility, phone/tablet/desktop, operational monitoring, incident response, disaster recovery and rollback evidence.

- Cross-tenant and customer-access isolation
- Tamper-evident audit records for sensitive actions
- Private-data minimization in analytics/logs, limited agent access and SLA operations

No source merge, Workspace launcher/manifest activation or live provider connection is performed. Preserve existing app source and private data ownership. TFM remains outside every ecosystem in its own Unity repository and release lifecycle.
