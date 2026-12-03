# Ecosystem 2 — Independent Social, Media & Communication Products

Development milestone: **INDEPENDENT_PRODUCT_BETA_1** (local preview, not a production-readiness claim).
Global gate: **BLOCKED_UNTIL_ECOSYSTEM_1_STABLE**. Existing prototypes may be audited or tested, but opening the release gate requires formal Ecosystem 1 stabilization signoff.

## Seven products in the authoritative manifest

| Product | Local port | Existing compatibility workspace |
| --- | ---: | --- |
| BChat | 3013 | `apps/bazchat-web` |
| ZimZam | 3014 | `apps/bazclips-web` |
| BTune | 3015 | `apps/baztune-web` |
| Bicord | 3017 | `apps/bazcircle-web` |
| BazCut | 3018 | `apps/bazcut-web` |
| BSend | 3019 | `apps/bazsend-web` |
| Biflix | 3055 | `apps/biflix-web` (demo) |

**Port 3016** is held for BazForum compatibility only, with `RETIRED_NOT_LAUNCHED` status; the BazForum product experience is merged into Bicord. BazCircle was retired as a distinct product name in favor of Bicord; BazClips retired in favor of ZimZam. Do not delete or rename underlying folders without a tested migration of routes, package names and API clients.

## Proposed catalog additions (not active)

BazGames, BMessage, Phone — tracked in `plannedProducts[]` but not promoted to the authoritative `products[]` list.

## Architecture and production boundaries

Each product has independent UI, navigation, and workflow. Cross-app integrations remain optional. BazID and central media/notification/security infrastructure can be shared without coupling user journeys. Production readiness additionally requires malware scanning, media transcoding, moderation operations, scalable real-time messaging, browser/load testing, and authorization checks. No claims of end-to-end encryption, offline P2P, licensed media or production encoding until demonstrated.
