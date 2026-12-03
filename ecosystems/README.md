# BAZAARA — one platform, three ecosystems

This repository is one monorepo, `bazaara-platform`. Applications are located in `apps/`, `services/`, and `packages/`; ecosystem directories hold **manifest metadata**, not copied sources.

## Verified existing product assignments (October 8, 2026 audit)

| Ecosystem | Existing `products[]` | Development milestone | Global release/build gate |
| --- | ---: | --- | --- |
| Ecosystem 1 — Commerce & Everyday Life | 9 | Active build | `ACTIVE` |
| Ecosystem 2 — Social, Media & Communication | 7 | Independent Product Beta 1 (preview, not release approval) | `BLOCKED_UNTIL_ECOSYSTEM_1_STABLE` |
| Ecosystem 3 — Intelligence, Productivity & Infrastructure | 31 | Some existing prototype workspaces, release reserved | `BLOCKED_UNTIL_ECOSYSTEM_2_STABLE` |

**Do not confuse current workspace folders or beta milestones with production approval.** Release gates in `build-state.json` remain unchanged. `products[]` is the canonical currently assigned product set; `plannedProducts[]` contains proposed additions **not enabled or authorized for release**.

## Catalog reconciliation

The 75-product specification contains 31 names not separately assigned in these manifests. Three have explicitly retired standalone identities: BazClips -> ZimZam, BazCircle -> Bicord, BazForum -> Bicord. The remaining **28 are proposed assignments**: 10 to Ecosystem 1, 3 to Ecosystem 2, and 15 to Ecosystem 3. These need owner confirmation before promotion from `plannedProducts[]` into `products[]`.

Six more candidates (Places, Transit, Flights, Hotels, Booking, Kids) appear in broader specifications but **not** the 75-product catalog and are not counted among the 28.

See `product-reconciliation.json` and `RECONCILIATION-2026-10-08.md` for evidence, aliases and disposition. Run `node ecosystems/validate-inventory.mjs` to check the package after installation.

## Shared foundation

BazID, Operations, GO, authorization, Wallet ledger primitives, support, notifications, security/risk, analytics, localization, media storage, event contracts, and design system are shared. Bazaara Platform Home at `apps/bazaara-web` remains the shared front door; the Ecosystem 3 name Bazaara.com is a reserved product identity, not authorization to duplicate that source.

BazID may recommend matching `@bmail.com` addresses; actual Bmail mailboxes depend on Ecosystem 3 product implementation. Never claim a reserved address is an operational mailbox.
