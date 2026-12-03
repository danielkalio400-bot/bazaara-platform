# Bazaara owned Search engine

The service runs the bounded local Bazaara index on **127.0.0.1:4030**. The public Search API gateway uses port4020; Search UI uses3020. Requires Node22.13 or later (SQLite API).

```sh
npm run start --workspace=@bazaara/search-engine
npm run test --workspace=@bazaara/search-engine
```

The release identifier returned by `/health` and `/v1/status` is `2026-10-08-v16`. Set credentials in an untracked environment file or environment variables. Do not ship keys in a browser bundle or ZIP. Default admin credential works only from loopback and must be replaced before exposure.

## Search contract

`GET /v1/search?q=...` accepts category/type `all|web|images|news|videos|shopping|books|places|maps|ecosystem`, page/count, SafeSearch `strict|moderate|off`, site, language (`auto` means no language filter), freshnessDays, before/after ISO dates, filetype and sort `relevance|date`. Images support measured size/orientation and known file extensions. Photo/clipart/transparency/licensing classification is not available and produces a notice instead of an invented filter. Country is contextual metadata; it is not a verified country filter. Places/maps retrieve only genuine indexed Place/LocalBusiness metadata. Coordinates may be absent; no nearby ranking, routing, reviews or live opening-hours calculation is invented.

Operators support domain boundaries (`site:`), exact quoted phrases, exclusions, OR, dates, `filetype:`, `intitle:` and `inurl:`. Normalization retains technical symbols and currency. Explicit dictionary concepts expand bounded hybrid retrieval; feature hashing is transparent and is **not** a trained semantic model. A configured local Ollama embedding model provides model-based vectors; candidate retrieval scans a configurable bounded local set, not a distributed ANN index.

Every result includes source=`bazaara_index`, publisher, retrievedAt/retrieved_at, crawledAt, indexedAt, safety and provenance. Structured data appears only when extracted or supplied with the document. Nova retrieval returns numbered citations and matching supporting passages through `POST /v1/nova/retrieve`; it does not generate a model answer by itself.

Responses include `queryAnalysis` (alias queryUnderstanding), `modules.quickAnswer`, `quickAnswer`, `relatedQueries`, and `correctedQuery`. Calculator uses a bounded arithmetic parser; units use defined factors; city time uses IANA timezones and the server clock. Weather, exchange rates, dictionaries, sports, merchant inventory and live prices require configured data providers. There are no fabricated live values.

## Import a permitted corpus and search its contents

Search finds terms in the owned corpus, with no topic allowlist. It cannot retrieve pages that have never been imported or crawled. `/v1/status` and `/health` expose `coverage.publicDocuments`, imported public-document counts, actual indexed languages/content types, public crawl-frontier counts and the latest public indexing time. They exclude private counts and metadata. `globalWebCoverage` remains false.

Create a JSON array (or `{ "records": [...] }`), or one JSON object per line in a `.jsonl` file. Each record requires an explicit `indexPermission: true` attestation from the authorized operator, a credential-free HTTP(S) source URL, `visibility`, and either inline `body` or a relative `file`. Public/ecosystem records require license/permission and attribution text; private records require both owner and tenant IDs. The importer downloads no publisher content; feature hashing is offline by default. If you explicitly enable a model embedding endpoint, public/ecosystem extracted text is sent to that configured service. Private ingestion and private queries always use local feature hashing and never call the configured model provider. An attestation is not a verification of third-party rights or a safety classification; unknown content stays unclassified.

Example structure, using your actual licensed source rather than generated demo data:

```json
[
  {
    "url": "https://your-publisher.example/guides/reference.pdf",
    "file": "reference.pdf",
    "format": "pdf",
    "title": "Your reference title",
    "language": "en",
    "visibility": "public",
    "indexPermission": true,
    "license": "Your actual license or publisher permission",
    "attribution": "Your actual publisher attribution"
  }
]
```

From the repository root:

```sh
node scripts/automation/ingest-bazaara-search-corpus.mjs --manifest /permitted/corpus.json --dry-run
node scripts/automation/ingest-bazaara-search-corpus.mjs --manifest /permitted/corpus.json --data-dir /protected/owned-index
```

Windows PowerShell, selecting the same index directory used by the engine:

```powershell
node .\scripts\automation\ingest-bazaara-search-corpus.mjs --manifest "C:\permitted\corpus.json" --data-dir "$env:USERPROFILE\Bazaara\bazaara-platform\services\bazaara-search-engine\data" --dry-run
node .\scripts\automation\ingest-bazaara-search-corpus.mjs --manifest "C:\permitted\corpus.json" --data-dir "$env:USERPROFILE\Bazaara\bazaara-platform\services\bazaara-search-engine\data"
```

File references must remain under the manifest directory or an explicitly supplied `--files-root`; paths escaping through symlinks/junctions are rejected. Formats are UTF-8 HTML, text, Markdown and text-based PDF. PDFs require a separately installed trusted Poppler `pdftotext` executable (`BAZAARA_PDFTOTEXT_PATH`); encrypted, scanned/image-only PDFs need permitted extraction/OCR outside this importer. No executable is downloaded. Limits: 8 MB manifest/input document, 1000 records, 32 MB extracted batch; PDF extraction has a 15-second and 1.5 MB output budget. Every record is validated first; a scope conflict or indexing failure rolls back the entire transaction. HTML `noindex` is preserved. Existing public/private URL ownership cannot be changed by importing another scope.

Optional fields: `description`, `publishedAt`, `sourceUrl`, `author`, `structuredData` (an array), `images` (up to 100 objects), `isNews`, `isVideo`, `isProduct`, `isBook`, `indexable`, and an explicit supported `safety` label. Use actual Schema.org Product/Offer, NewsArticle, VideoObject, Book, Place/LocalBusiness metadata for genuine vertical results. Metadata names, descriptions, SKU/ISBN and image alt/title text participate in retrieval; merchant prices remain captured source values, not live inventory. Image `visualSafety` is independent from document safety. Private corpus records never feed public suggestions or Nova evidence.

UTF-8 multilingual text is searchable without translation. The lexical index folds diacritics and adds bounded CJK character/bigram tokens for unspaced Chinese/Japanese text; it does not claim language translation or trained segmentation. Existing indexes can rebuild lexical tokens after backing up:

```sh
# From services/bazaara-search-engine, using its configured data directory:
node src/cli.mjs rebuild-lexical
```

The source result `provenance` identifies operator import, robots crawl or legacy submission and includes the actual source URL, attribution/license when supplied, capture/import time, format and content hash. Local filenames and private owner/tenant IDs are never returned in public results.

## Private and webmaster routes

Public retrieval, suggestions, Nova evidence and link authority exclude private documents. Private records require visibility=private, ownerId and tenantId at authenticated ingestion. A URL cannot be overwritten by another owner/tenant or changed between public/private scopes. Shared content hashes deduplicate only within the appropriate scope. Private ingestion/retrieval bypasses configured model providers, uses only local hash embeddings, suppresses public spelling suggestions/corrections, and never logs private queries even when global logging is configured.

`GET /v1/private/search` is disabled until `BAZAARA_PRIVATE_SEARCH_KEY` is configured. A trusted backend supplies its credential and `x-bazaara-owner-id`/`x-bazaara-tenant-id` headers **after** validating the user's account, tenant and explicit permission. Browser-supplied identity is not authentication. Account/BazID authorization integration remains required upstream.

Webmaster routes are disabled until `BAZAARA_WEBMASTER_KEY` is configured. The trusted account backend supplies Bearer credentials and `x-bazaara-owner-id`; do not relay arbitrary browser owner IDs. Routes:

- GET/POST `/v1/webmaster/properties`
- POST `/v1/webmaster/verify` (`propertyId`, `method: dns|file|meta`)
- GET `/v1/webmaster/inspect?propertyId=...&url=...`
- POST `/v1/webmaster/recrawl` and `/v1/webmaster/sitemaps` (`propertyId`, `url`)
- GET/POST `/v1/webmaster/removals` (`propertyId`, `url`, `reason`, `evidence`)

Verification checks the registered domain through DNS TXT, a well-known file, or a root-page meta tag. Inspection and submissions require a verified property and domain boundaries. Owner deletions/cache removals are immediately excluded; copyright/privacy/legal requests remain pending for review. `POST /v1/admin/removals/review` (`id`, `status: approved|rejected`) requires admin credentials. Approved tombstones prevent accidental republication on recrawl. Removing a search result does not delete the publisher's original page. Private content is excluded from Webmaster inspection and public removals.

## Crawl and privacy boundaries

BazaaraBot honors robots rules, meta robots and X-Robots-Tag, including redirect targets. Robots failures defer crawling instead of allowing it. Conditional ETag/Last-Modified refreshes preserve unchanged documents. Retryable server failures preserve existing indexed content; 404/410 and unauthorized responses remove stale public entries. Private-cache responses and existing private-scope URLs are never published by the crawler. UTF-8 text/Markdown and text-based PDFs are supported alongside HTML; PDFs need the configured trusted extractor. Sitemap decompression, crawl depth, trap patterns, rendered requests and document bytes are bounded. Renderer is optional and closes browser resources on error; it blocks private/reserved destinations and rejects non-GET requests, downloads, workers and websocket connections. A broad Internet corpus and distributed crawler fleet are not deployed by this service.

The frontier stays within explicitly submitted seed hosts by default. Set `BAZBOT_ALLOWED_HOSTS=publisher.example,another-permitted.example` to restrict seeds and redirects to exact hosts. This does not override robots or confer publisher permission. Cross-host links are not automatic authorization to crawl; an additional host must be submitted/allowlisted. The queue limits default to 1000 discovered URLs per host and 10000 pending/processing URLs globally (`BAZBOT_MAX_PAGES_PER_HOST`, `BAZBOT_MAX_FRONTIER_PENDING`). Automatic crawling remains off until explicitly configured. Use `node src/cli.mjs seed https://your-permitted-publisher.example` and `node src/cli.mjs crawl 10`, review actual status, and expand only the permitted hosts/budgets you intend to operate.

Query logging is off by default. It requires `BAZAARA_SEARCH_QUERY_LOG=1` **and** a trusted explicit per-request opt-in. Incognito/private/Nova searches are never logged. Query logs never feed public autocomplete. Retention defaults to7 days when enabled; `/v1/admin/telemetry/delete` removes the local query log. Do not enable raw-query telemetry without the published consent/retention controls.

Safety is a local rule/supplied-label layer, not a trained classifier or external malware reputation feed. **Strict SafeSearch fails closed:** source pages and images must have explicit safe labels; unclassified results are excluded. Moderate may display unknown material with a coverage warning and cannot guarantee content safety. Explicit/high-risk labels are excluded according to policy. Images can receive independent `visualSafety` and supplied license metadata at authenticated ingestion, but verified licensing/visual category filtering requires further classification. Deploying independent search globally still requires corpus development, trained safety/quality models, external trustworthy feeds, production account integrations, distributed storage/replicas, observability and human review operations.

## Reports and local operations

`POST /v1/reports` accepts `{url,reason,notes?}`. Reasons: inaccurate, unsafe, spam, broken, outdated, copyright, privacy. Notes are capped at2000 characters; do not include passwords, payment data or unnecessary personal information. Intake returns a reference ID and received status. It does not remove results automatically or promise a review outcome/deadline. Per-address transient limits apply; IPs and original queries are not stored in report records. Local report retention defaults to30 days (`BAZAARA_SEARCH_REPORT_RETENTION_DAYS`). Admin list/review endpoints require the admin key: `/v1/admin/reports`, `/v1/admin/reports/review`.

Use `node src/cli.mjs backup /protected/path/index.sqlite` from this service directory for a consistent SQLite snapshot (including private data if configured); the file is restricted to its owner and existing destinations are never overwritten. Restoring a snapshot and operating replica/offsite backups remain operator tasks. `node src/cli.mjs evaluate judgments.json 10` evaluates a supplied array `{query,relevantUrls,options?}` and reports aggregate Precision/Recall@K, MRR, NDCG and latency. It suppresses query logging and does not treat artificial test judgments as production quality evidence.
