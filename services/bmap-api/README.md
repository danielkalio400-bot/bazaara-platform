# BMap v16

API port: 4038. Web port: 3038. `GET /health/live` identifies `bmap-api`, release `bmap-v16`. `GET /v1/capabilities` reports the actual public index size and configured integrations. No places, ratings, road routes or live traffic are seeded.

Node 22.13+ is required for the durable `node:sqlite` canonical place index. Copy `.env.example` to `.env`, configure server-only secrets as needed, then run `npm run dev --workspaces=false` in this directory. Start the web app independently in `apps/bmap-web`. Full map rendering currently uses MapLibre and OpenFreeMap vector styles with OpenStreetMap attribution; an owned tile/PostGIS pipeline remains a production deployment requirement.

## Public API

Both `/v1/...` and `/api/v1/...` paths are accepted.

- `GET /v1/search?q=...&bbox=west,south,east,north&category=...&limit=20`: owned public place search. Optional `lat`, `lon`, `radius` sort/filter by metres. `geocode=1` explicitly permits the configured geocoder when no indexed result matches.
- `GET /v1/autocomplete?q=...`: owned index prefix search, never sends autocomplete to public Nominatim.
- `GET /v1/nearby?lat=...&lon=...&radius=5000`: bounded local proximity search.
- `GET /v1/places/plc_...`: canonical details and source aliases.
- `GET /v1/reverse?lat=...&lon=...`: explicit configured Nominatim lookup.
- `GET /v1/pins?lat=...&lon=...` or `?pin=BM1-...`: documented microdegree location code with transcription checksum. It is not a postal address.
- `POST /v1/routes`: origin/destination coordinates or canonical place IDs, `mode=drive|walk|cycle`, optional `avoid=[tolls,highways,ferries]`, `alternatives=true`. Requires configured Valhalla, graph version and attribution. Returns real GeoJSON, distance/time and maneuvers. No live traffic or active navigation is claimed.

The web BFF `/api/map/...` bounds request/response sizes, rejects cross-site mutations, forwards only allowed paths/parameters, and uses fixed operator-configured service origins. Public Search can consume `/v1/search` or web `/api/map/search` without account identity or external geocoding.

## Permissioned data import and review

`POST /v1/admin/places/import` requires `Authorization: Bearer <BMAP_ADMIN_TOKEN>` and a JSON body:

```json
{
  "indexPermission": true,
  "places": [{
    "source": "permitted-source-name", "sourceId": "source-record-id",
    "license": "applicable-data-license", "attribution": "Required source attribution",
    "name": "Actual verified place name", "category": "restaurant",
    "address": "Actual public address", "lat": 4.81, "lon": 7.03
  }]
}
```

This illustrates the record contract; it is not installed or used as real map data. Import 1–500 licensed public records per request. Private records are rejected. All records are validated before a transaction; one invalid record leaves the index unchanged. Supply an established `id` when assigning a new source alias to an existing canonical entity. Source alias/name/location changes preserve canonical URLs and saved-place references. Every successful update stores a version with actor and timestamp.

Operators can read `/v1/admin/places/:id/versions` and `POST /v1/admin/places/:id/restore` with `{"version": 1}` to publish a new audited version from history. Restoring preserves history. `POST /v1/admin/contributions/:id` with `{"decision":"accepted"}` or `rejected` records review only; accepting a claim never verifies ownership or publishes map facts automatically. Verified publication requires a separate licensed import.

## BazID and privacy

Saved places and contributions use `/v1/saved` and `/v1/contributions`. API callers must supply the server-only internal secret and a verified account subject. The web BFF resolves a real cookie/native token through BazID `/v1/bazid/me` first; `bazid_sub` cookies and browser-supplied account headers are ignored. Signed-out map browsing, searches and dropped pins work without identity. Saved places and trip plans remain available in browser storage; explicit **Sync with BazID** uploads canonical saved places. Dropped pins remain browser-local. Recents are off by default and can be cleared independently. No location history or traffic telemetry is collected.

## External requirements

Self-hosted Nominatim and Valhalla URLs accept HTTPS or loopback HTTP only. Public Nominatim is optional, needs an operator contact email, is rate-limited and cached, and is never used for autocomplete. Corpus coverage, geographic correctness and routing reach depend on actual licensed input records and road graphs. This build does not provision global PostGIS/vector tiles, imagery rights, GTFS/live traffic, an offline navigation graph, production developer billing or a map intelligence model. Capability responses explicitly mark those features unavailable.

Run `npm test --workspaces=false` for import atomicity, aliases/version restoration, viewport/dateline/nearby queries, BM1 checksums, API trust boundaries, private separation and bounded provider geometry tests.
