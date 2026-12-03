# Bazaara shared ecosystem runtime v16

This local modular runtime adds the reusable layer specified in the ecosystem PDFs: capability
discovery, explicit domain ownership, durable integration deliveries and a shared text/reasoning
model gateway. It **does not** replace BazID, BMap, the existing Prisma transactional outbox,
platform-api notification/media workers, or any domain's authoritative database.

## Run

Node **22.16 or later** is required for `node:sqlite`. There are no third-party dependencies.

```powershell
Set-Location "$env:USERPROFILE\Bazaara\bazaara-platform\services\ecosystem-api"
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env -ErrorAction Stop }
npm.cmd run dev --workspaces=false
```

The default listener is `127.0.0.1:4032`. `GET /health/live` and `/health/ready` return service
`bazaara-ecosystem-api`, release `ecosystem-v16` and actual SQLite readiness. The public
`GET /v1/capabilities` registry reports configured, unavailable or limited dependencies. It does
not claim that a configured model has been independently health/evaluation certified.

Empty workload/model/subscription settings are intentional: public discovery works immediately,
while protected calls require an operator-configured trusted connector. No demo records, model
responses, credentials or user content are seeded. `ECOSYSTEM_SEARCH_API_ORIGIN` points only to
the operator's fixed BSearch gateway. Public queries are already usable independently through
BSearch; this optional shared tool requires a workload signature.

## Trust and data boundaries

Set `ECOSYSTEM_WORKLOAD_KEYS_JSON` to server-only issuer keys (at least 32 random bytes per key)
and explicit scopes. Deliver credentials through a secret manager in production. Keys must never
be put in a browser bundle, public runtime config or request arguments. See the separate
`packages/ecosystem-contracts/README.md` for the signing contract.

Each request is signed for an exact method, path and body, with a nonce and expiration no longer
than 60 seconds. The broker consumes nonces once, limits request bodies/rates/concurrency and
rejects browser `x-bazaara-user`/internal-secret identity headers. Token scopes cannot exceed the
configured issuer's permission list. A valid signature proves a configured workload issued the
request; it does not independently prove a BazID session or user consent. Product connectors must
check current identity, permissions, consent and workspace membership **before** signing. This
service neither mints BazID tokens nor reads identity databases.

Public, private-owner and enterprise-workspace namespaces remain distinct. Private operations
derive their owner from the signed subject. Enterprise operations require the signed workspace.
Changing a JSON user/workspace field cannot change authorization. Public Search tools reject
private and enterprise fallback rather than sending private content to the web. Nova cannot
directly modify domain data or execute arbitrary model-returned tools.

## API

All responses contain `request_id`, use stable `code`/`message` errors, and prohibit caching.
Public routes: `GET /health/live`, `GET /health/ready`, `GET /v1/capabilities`.
Protected routes require `Authorization: Workload <signed-token>` and JSON for POSTs.

| Endpoint | Purpose | Scope |
| --- | --- | --- |
| `POST /v1/events` | Publish an owned, versioned compact integration event | `events:publish:<boundary>` |
| `POST /v1/events/claim` | Claim up to 25 namespace-scoped deliveries | `events:consume:<boundary>` |
| `POST /v1/events/ack` | Acknowledge or fail a leased delivery | `events:consume:<boundary>` |
| `POST /v1/events/dead-letters` | Inspect this consumer and namespace's failures | `events:consume:<boundary>` |
| `POST /v1/events/replay` | Replay a scoped dead-letter delivery | `events:replay:<boundary>` |
| `POST /v1/ai/generate` | Bounded text/reasoning inference | `ai:<boundary>` |
| `GET /v1/ai/usage` | View this delegated principal's daily quota usage | `quota:read` |
| `GET /v1/audit` | View this delegated principal's last 100 metadata audit records | `audit:read` |
| `POST /v1/tools/execute` | Run the approved fixed public Search adapter | `tool:search:public` |

Events use immutable IDs and schema version 1:

```json
{"id":"event-123","type":"STORY_UPDATED","schema_version":1,"entity_id":"story-123","boundary":"public","idempotency_key":"event-123","data":{"version":2,"source_refs":["article-456"]}}
```

Only the event's owner domain may publish it (`STORY_UPDATED` belongs to `news`, payment events
to `pay`, message events to `message`, etc.). Allowed compact data fields are `version`, `status`,
`changed_fields`, `source_refs`, `object_ref`. The API rejects bodies, binary media, arbitrary
payload fields and signed delivery URLs. Source references are opaque IDs; consumers obtain
content from the owner's permission-checked API rather than another service's database.

`ECOSYSTEM_SUBSCRIPTIONS_JSON` explicitly lists `{consumer,event_types,boundaries}`. Consumers
pull `{boundary,limit}`; acknowledgements contain `{boundary,delivery_id,lease_token,success,
error_code?}`. Consumer identity is the signed issuer, never a request parameter. Publication and
delivery creation commit in one SQLite transaction. Reusing a matching publication idempotency
key returns the original event; changed content with that key fails. This is the integration
broker's inbox/queue boundary. A producing domain still needs its existing transactional outbox
or equivalent write-and-publish retry to avoid losing an event after a business write.

Delivery is **at least once**: 60-second leases, exponential backoff, five attempts, a durable
dead-letter queue and explicit scoped replay. Consumers must retain their own processed-event
ID within their domain transaction for idempotent side effects. No arbitrary webhook URL or
external worker target is accepted. Merely subscribing does not implement a product projection.

## Shared Nova model routing

`ECOSYSTEM_MODEL_ROUTES_JSON` contains operator-approved OpenAI-compatible endpoints and
model IDs, task/boundary allowlists, server environment key references and input/output token
prices in integer micro-currency units per million tokens. Use one consistent accounting currency
for every configured route. Endpoints require HTTPS, or loopback HTTP for local development;
redirects are disabled. The first configured authorized route for a task is selected. Provider
endpoints, credentials, custom headers and system instructions cannot come from a request.

```json
{"task":"text","mode":"grounded","prompt":"Explain the indexed evidence.","source_refs":[{"id":"source-1","title":"Example","text":"Authorized excerpt.","url":"https://example.org/page"}],"boundary":"public","max_output_tokens":1024,"idempotency_key":"inference-123"}
```

`task` supports `text` and `reasoning`. `mode` is `answer` or `grounded`; a grounded request
requires 1–12 authorized source excerpts. Context is bounded (20 KB by default); output tokens
are capped (2,048 by default), the provider has a deadline, streamed JSON is capped at 160 KB,
and arbitrary generated tool/function calls are rejected. Structured output must contain an
answer and a nonempty set of known source IDs for grounded mode. The response preserves
model identity, generated-content labeling, cited source references and actual usage when valid.

Citation membership is checked, **not** factual entailment or current source reliability. Search
additionally verifies original source URL membership. The configured model/provider is responsible
for its licensed behavior; trained safety classifiers, language-specific evaluations, prompt-injection
detection, vision, audio/ASR/TTS, embeddings, geographic routing and on-device inference are not
implemented by this text adapter. Their registry entries stay unavailable. No training opt-in is
implied by inference, and provider retention policies must be reviewed before private contexts
are authorized.

Daily UTC quota accounting is scoped by issuer, delegated subject and workspace. Before dispatch,
the database atomically reserves a conservative context-token budget plus maximum output,
along with configured cost. Oversubscribed requests fail before calling a model. Provider-reported
usage settles the reservation when valid; otherwise conservative reservation accounting applies.
Failed/time-limited/interrupted calls may still incur provider charges and therefore retain a
conservative charge. Provider-reported overruns are recorded in full and block further requests;
tokenizer-specific guarantees require a calibrated tokenizer adapter. Duplicate inference keys
never repeat or charge a call within the same principal/UTC day; prompts and answers are not
stored to enable replay. Reissuing a completed key returns a conflict rather than fabricated text.

`ECOSYSTEM_FEATURE_FLAGS_JSON` supports explicit kill switches and deterministic percentage
rollout for `nova.generate`, `search.query` and `events.publish`. Flags can reduce availability,
but cannot bypass identity, scope or domain authorization.

## Persistence, operations and remaining integration

SQLite owns only the broker's event reference log, deliveries, replay nonces, quota ledgers and
metadata audit. It does not store prompt/source excerpt/answer bodies, mail, credentials,
payment records, raw media or unrelated identity data. Audit contains hashed principal context,
request/operation IDs, action, outcome and timestamps. No query/prompt URL logging is used.
Reference events expire after 30 days by default (configurable 1–90); metadata audit/settled
inference entries and quota days expire after 30 days. Cleanup runs at startup and hourly.
Orphaned SQLite WAL/SHM files are preserved: restore the complete database or choose an
explicit fresh data path rather than deleting recovery files. Stale inference reservations are
settled conservatively after twice the maximum provider deadline without repeating inference.

Use an OS/SQLite-aware backup including committed WAL state, and test restoration before
claiming disaster recovery. This local SQLite adapter is not Kafka, multi-region replication,
an externally certified secrets/KMS service or an HA deployment. Domain adapters, transactional
outbox forwarding, tenant/BazID connectors, real notification/media workers and configured models
remain explicit integration work. They are not made complete by registry entries. The existing
platform-api outbox/webhooks, notifications and domain databases remain available and unchanged.

Run checks:

```sh
node --test services/ecosystem-api/test/*.test.mjs
```

The suite exercises signature tampering/expiry/replay, scope and namespace isolation, real HTTP
publication and acknowledgement, durable queue reopen, retries/DLQ/replay, atomic reservations,
inference idempotence, citation rejection, deadline/accounting behavior, fixed tool targets,
feature switches, response stream bounds and recovery-file preservation. Controlled model
responses exist only in tests; production startup never seeds them.
