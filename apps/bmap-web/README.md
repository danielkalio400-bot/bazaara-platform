# BMap unified web

BMap uses the shared BazID account gateway for private collections and developer keys. Browser subject cookies and user headers are never treated as account proof. The public map index, source provenance, contribution review, routing adapters, scoped keys and licensed place snapshots are implemented by `services/bmap-api`.

Map tools includes published layers, private collections, seven-day place snapshot download/import with SHA-256 integrity checks, and one-time scoped developer-key creation/revocation. Modal actions cancel and ignore responses after close, section changes or unmount. Layer success waits for the renderer to load the current view; failed or cancelled additions restore the previous layer/style state. Viewport coordinates normalize world wrapping and preserve regions crossing the date line.

The live renderer is MapLibre GL 5.17.0, loaded from unpkg with a jsDelivr JavaScript fallback; its stylesheet uses unpkg. Built-in basemaps require access to OpenFreeMap and its OpenStreetMap-based data. Canonical places require imported records or configured adapters; routed directions require a genuine routing provider/graph. Satellite, terrain, transit and traffic stay unavailable unless operators publish a licensed source in `BMAP_LAYERS_JSON`. Traffic has freshness checks. Offline downloads contain licensed place records only, not basemap tiles, a routing graph or a full offline navigation product. External map layer URLs must be public and must never contain provider secrets.

Verification:

- `node --import tsx --test apps/bmap-web/test/*.test.ts` from the repository root.
- `npm run typecheck --workspace=@bazaara/bmap-web`.
- `BAZAARA_NEXT_DIST_DIR=.next-v17-verified npm run build --workspace=@bazaara/bmap-web`.
- `node apps/bmap-web/test/browser.mjs` after that build; set `PLAYWRIGHT_MODULE` and `CHROMIUM_EXECUTABLE` when local paths differ.

The browser gate runs the built Next app with disposable protocol/renderer fixtures to verify lifecycle, accessibility, offline integrity and responsive behavior. It does not certify live geography, a model, traffic feed, routing network or provider availability.
