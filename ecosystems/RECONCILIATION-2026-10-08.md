# BAZAARA application and manifest reconciliation — 8 October 2026

## Scope and evidence

- Source: `BAZAARA-LATEST-AUDIT-20261008-204240.zip` (metadata and documentation only, no full source code).
- Product baseline: Bazaara Ecosystem Book Edition 2.2 (75 catalog product labels).
- Source inventory: 66 physical `apps/*` workspaces; 9/7/31 existing ecosystem product assignments.
- **No full code builds, integrations, deployment actions, or runtime tests have been executed.**

## What this repair corrects

1. Ecosystem 2's naming registry now agrees with its current **seven-app manifest**, including Biflix.
2. Ecosystem 2's README includes Biflix (port 3055, demo) and the BazForum (3016) retired compatibility status.
3. The global build/release gates are unchanged. Separate `developmentMilestones` clarify why E2 can have a beta preview and E3 can have prototype folders while still being gated.
4. Ecosystem 3 documentation distinguishes existing workspaces from authorization to build/release.
5. **31** catalog names not separately assigned are accounted for: **3 intentionally retired** + **28 proposed additions**. The proposals are in `plannedProducts[]`, not the launch-driving `products[]`.
6. **6** further broader-spec service candidates remain undecided, separate from the 75-catalog reconciliation.
7. Compatibility workspace and naming aliases are recorded without destructive renames or loss of historical APIs.

## Proposed catalog distribution — needs product-owner approval

**Ecosystem 1 — 10:** Auto, BazServices, Care, Family, Gov, Health, Home, Property, Travel, Weather.

**Ecosystem 2 — 3:** BazGames, BMessage, Phone.

**Ecosystem 3 — 15:** Admin, Analytics, BazLenz, BazShield, BazStore, Browser, Dev, Groups, Jobs, Learn, Marketplace, PDF, School, Search, Tasks.

**Retired as standalone product names:** BazCircle -> Bicord, BazClips -> ZimZam, BazForum -> Bicord.

**Broader-spec candidates — not in 75-product catalog:** Places, Transit, Flights, Hotels, Booking, Kids. Suggest Ecosystem 1 only provisionally because these are primarily consumer-facing services. Owner must decide whether each is standalone or a feature inside BMap, Travel, Booking, Family, etc.

## Existing technical names that must not be mass-renamed

- `bazcircle-web` -> current public identity Bicord
- `bazclips-web` -> current public identity ZimZam
- `baztune-web` -> BTune
- `bazchat-web` -> BChat
- `bazsend-web` -> BSend
- `pay-web` / `pay-mobile` -> Wallet
- `bazaara-web` -> shared Bazaara Platform Home and Bazaara.com planned identity

Keep port assignments stable; do not re-enable retired port 3016. Confirm actual deployed services separately. Some product labels have spelling variants (BazLens/BazLenz; Ɓiflix/Biflix; BMail/Bmail), which should be normalized at the presentation layer before any technical-folder migration.

## Known unresolved work beyond this safe documentation patch

- Original source code and runtime have not been provided: no component logic, database, backend, permissions, APIs or UI behavior has been changed.
- `plannedProducts[]` are recommendations and **are not active assignments**. Confirm domain ownership before promoting.
- Browser compatibility, tests, build gates, licensing rights, accessibility, privacy, security, load tests and deployment require real code and infrastructure access.
- Source workspaces may be prototypes and must be validated independently. Presence of `package.json` is not sufficient for production status.
- Changes to port-map, app naming, dependencies or package.json scripts are deliberately out of scope without source-based tests.

## Validate

Run `node ecosystems/validate-inventory.mjs` from your repo root after copying the patch. The validator checks product counts, duplicate assignments, E2 naming parity, unchanged gate rules, Biflix port and retirements, 28 planned additions, and relevant workspace existence.
