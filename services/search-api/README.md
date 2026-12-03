# Bazaara Search gateway

The v16 gateway runs on loopback port **4020** and uses the owned search engine on **4030** first. It does not crawl the internet automatically, invent missing results, return private documents, or record per-query history. The browser's history feature is opt-in and local to that browser. Personal-content intent such as `my invoice` returns a sign-in/integration requirement before any network retrieval. A fresh public corpus is empty; this service cannot search the whole web until permitted content or a licensed provider is actually connected.

Start the owned engine, then `npm run dev --workspace=@bazaara/search-api`. The production package's Search startup script starts both.

## Configuration

- `OWNED_SEARCH_API_ORIGIN` defaults to `http://127.0.0.1:4030`.
- `SEARCH_API_HOST` / `SEARCH_API_PORT` default to `127.0.0.1` / `4020`.
- Optional licensed fallback needs **both** `SEARCH_EXTERNAL_FALLBACK=true` and `BRAVE_SEARCH_API_KEY`. The caller's cookies, IP forwarding headers and user agent are never forwarded. Every external result and response is labelled as external.
- Optional Nova generation needs `NOVA_SEARCH_GENERATION_URL` (an OpenAI-compatible chat completions URL) and `NOVA_SEARCH_MODEL`; set `NOVA_SEARCH_API_KEY` if the server needs one. Without this configuration, Overview returns labelled source excerpts with numbered citations. Generated responses are rejected if any section lacks valid source citations.
- The preferred shared Nova path uses `SEARCH_NOVA_SHARED=true`, `ECOSYSTEM_API_ORIGIN` (normally `http://127.0.0.1:4032`) and a server-only `SEARCH_WORKLOAD_SECRET` of at least 32 bytes. Configure the same `search` issuer secret and `ai:public` scope in the shared service's `ECOSYSTEM_WORKLOAD_KEYS_JSON`. Search signs the exact request method, path and body for the fixed `service:search-public` workload. Caller cookies and IDs are never used as identity. When this path is enabled, failures return source excerpts; they do not silently bypass shared policy via the legacy direct model.
- Optional public federation requires `SEARCH_PUBLIC_FEDERATION=true` and actual origins. `SEARCH_CATALOG_API_ORIGIN` (platform API, normally4000) and `SEARCH_SHOPPING_WEB_ORIGIN` (normally3003) connect **GET `/v1/shopping/products`**, which searches active public Shopping listings without creating commerce search-history events. The platform API's configured access logs may retain query strings: responses disclose this, and private mode excludes this adapter. Product price and stock are timestamped observed responses; checkout reconfirms them. Currency minor units are respected.
- `SEARCH_NEWS_WEB_ORIGIN` (normally3040) connects **GET `/api/headlines?category=top`**. Query terms are filtered locally against the actual recent headline window; terms are not passed to publishers. It is not a complete news archive. Partial feed failures are identified.
- The preferred native map connection is `BMAP_PUBLIC_API_ORIGIN=http://127.0.0.1:4038`. Status uses **GET `/v1/capabilities`** and search uses **GET `/v1/search?q=...&limit=8`**, without `geocode=1`, coordinates, identity headers or private endpoints. This reads only the owned canonical public place index; empty data remains an honest empty result and no external geocoder is called. Provenance retains the licensed source ID, attribution, source URL and supplied verification metadata. There is no port scanning or automatic service discovery.
- The backwards-compatible `BMAP_API_ORIGIN` connects the BMap web bridge (normally3038 `/api/geocode`). This can query owned public places and an explicitly configured geocoder on a submitted address lookup. If both origins are configured, the separate native public API takes precedence; they are not queried as hidden fallback pairs. Owned Search's imported Place/LocalBusiness records complement BMap. No coordinates, nearby businesses or reviews are invented. Nearby navigation and routes use BMap's own explicit contracts, not a fabricated Search answer.

All values are server-only. Set environment variables in the service process; the example file documents them and is not loaded implicitly.

## GET endpoints

| Endpoint | Response |
| --- | --- |
| `/v1/search?q=...` | Results, individual source/provenance, pagination, query analysis, supported deterministic quick answers, corrections and related indexed queries |
| `/v1/suggest?q=...&limit=6` | Indexed suggestions `{query,label,source:'index'}` |
| `/v1/overview?q=...&mode=overview` | Grounded `source-excerpts` or configured `generated` sections, citations and source passages |
| `/v1/status` / `/v1/capabilities` | Release `production-v16`, actual public-only owned counts, selected source configuration, unchecked-provider states and capability gaps |
| `/health/live` | Process liveness |
| `/health/ready` | Verified owned-index readiness; a configured provider key alone does not prove upstream availability |

Search options: `source=auto|owned|external|ecosystem|personal`, `category=all|web|images|videos|news|shopping|books|places|maps`, `page=1..10`, `safe=off|moderate|strict`, ISO3166 two-letter `country` or `ALL`, `language`, `site`, `filetype`, `after`, `before`, `time=any|hour|day|week|month|year`, `freshnessDays`, `sort=relevance|date`, and image metadata refinements. Image format values `jpg|png|webp|gif` are supported by the owned index. Content-type classifications such as photo or transparent are unavailable without a classifier. Country preference remains visible but the owned index explicitly reports that verified country filtering is unavailable. Places/Maps return an honest empty state until public place records or a geocoder is connected. Image pagination, live prices, weather data, flights and hotels are not fabricated.

`owned` makes no licensed-provider/public-commerce/news calls. `external` requires both operator permission and the configured licensed key; it does not secretly query the owned index. `ecosystem` uses only configured public catalog/news or BMap contracts. `auto` preserves the owned results, invokes explicitly enabled public adapters and uses licensed web fallback only when the owned index has no matches or is unavailable. Multiple sources are deduplicated by destination; each has its own checked status and provenance. A blended page can contain up to ten results per source, and each source advances independently. Unsupported domain/date/language/file refinements and Strict SafeSearch exclude public catalog/news because those APIs cannot substantiate the requested filter. Public-origin URLs are constructed only from operator configuration and verified product slugs.

`personal` is explicitly unavailable until a trusted BazID session and product-specific authorization connector is installed. Browser owner IDs, spoofed headers, unsigned cookies and knowledge of a user ID do not grant private search. Existing news, translation and BMap alpha `/api/v1/items` stores are user-scoped and are excluded. Overview follows the selected source, and personal, private-intent, private-mode and non-owned source suggestions are suppressed. The public status API never exposes aggregate private document/image inventories.

`quick` and `overview` are supported Overview request modes. Deep/research requests report their provider dependency rather than implying a research run happened. In excerpts mode, displayed text is extracted from retrieved public source content and is not described as AI-generated.

The Search web app exposes these through `/api/search`, `/api/suggest`, `/api/overview` and `/api/search-status` with bounded no-store same-origin proxying. `BAZAARA_SEARCH_API` or `SEARCH_API_ORIGIN` can override its configured gateway origin.

## Checks

`npm test --workspace=@bazaara/search-api` exercises 50 cases including owned-first fallback, all source scopes, public/private source isolation, catalog/news contracts, partial failures, actual indexed suggestions, native BMap compatibility through its actual HTTP server, signed shared Nova with citation/provenance checks and a real local HTTP bridge, streamed byte limits, input filters, provider failures and HTTP/rate-limit behavior. Fixtures stay in tests; no test makes an external crawl. `npm run typecheck --workspace=@bazaara/search-api` checks every source module.
