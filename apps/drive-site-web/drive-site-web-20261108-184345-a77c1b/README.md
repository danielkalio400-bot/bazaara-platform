# Bazaara Drive — Public Website

Standalone Next.js 16 App Router website for **Bazaara Drive**. This is the **marketing, downloads, safety, policies and company-information website**, not the ride-booking UI.

## Project placement

Install into `bazaara-platform/apps/drive-site-web` alongside (not over) the existing:

- `apps/drive-web` — rider booking web
- `apps/drive-driver-web` — driver web
- `apps/drive-rider-mobile` — rider mobile
- `apps/drive-driver-mobile` — driver mobile

The site runs on **port 3068** by default, to avoid the existing 3009 and 3057 ports.

## Local use

From `bazaara-platform` root:

```powershell
npm install
npm run dev --workspace=@bazaara/drive-site-web
```

Alternatively run from `apps/drive-site-web` with `npm install` then `npm run dev`.

Open http://localhost:3068

For production build:

```powershell
npm run typecheck --workspace=@bazaara/drive-site-web
npm run build --workspace=@bazaara/drive-site-web
```

## Configuration

Copy `.env.example` to `.env.local`, then set only verified production destinations:

| Variable | Purpose |
| --- | --- |
| NEXT_PUBLIC_SITE_URL | Canonical URL, e.g. https://drive.bazaara.app **if you own/configure that domain** |
| NEXT_PUBLIC_RIDER_WEB_URL | Existing ride-booking web URL |
| NEXT_PUBLIC_DRIVER_WEB_URL | Existing driver portal URL |
| NEXT_PUBLIC_RIDER_ANDROID_URL | Verified rider Google Play listing |
| NEXT_PUBLIC_RIDER_IOS_URL | Verified rider App Store listing |
| NEXT_PUBLIC_DRIVER_ANDROID_URL | Verified driver Google Play listing |
| NEXT_PUBLIC_DRIVER_IOS_URL | Verified driver App Store listing |
| NEXT_PUBLIC_SUPPORT_EMAIL | Official support address |
| NEXT_PUBLIC_SUPPORT_PHONE | Official support number |

Unconfigured app-store and web-app links display **Coming soon**, not dead or fake links. Do not enter secrets: `NEXT_PUBLIC_*` values are exposed in the browser.

## Pages

- `/` — editorial landing page
- `/riders` — rider information
- `/drivers` — driver overview and onboarding
- `/safety` — safety principles
- `/download` — store and web entry points
- `/about` — product vision
- `/achievements` — transparent milestones, no fabricated figures
- `/help` — searchable frequently asked questions
- `/legal` — policy index, plus nine drafted documents
- `/robots.txt` and `/sitemap.xml` — SEO scaffolding

## Important publication controls

**The legal documents are unapproved working drafts, not effective legal terms.** Obtain legal review, confirm operator name and registration, licences/transport rules, NDPA privacy/data flows, policy rates, payment partner, support channels, driver status, and actual software behavior before publishing.

The website defaults to **search-engine noindex** with a deny-all robots policy until approved. Only enable indexing after making all factual and legal information release-ready.

No fake download links, app ratings, rider/driver counts, awards, coverage cities, revenue/earnings guarantees or unsupported claims have been added.

## Integration notes

- This package does **not** modify Bazaara Drive's existing rider, driver, mobile, API or payments code.
- No GitHub changes or deployment actions are necessary.
- If you later want a public domain, point the domain's hosting at this site, not the booking app; configure the rider URL separately.
- Do not paste licensed payment partner or banking claims without verification.
- This is informational; it does not collect form submissions or process payments.

## QA checks

- Run `npm run typecheck` and `npm run build`.
- Check navigation, menu and help search on a phone-sized viewport.
- Verify all download destinations with the official developer accounts before enabling.
- Review every legal document and update dates before release.
- Test browser keyboard navigation and screen reader labels.
