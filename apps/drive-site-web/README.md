# Drive by Bazaara — Public Website Source

**Status:** local website rebuild, 8 November 2026. Separate from the live rider and driver experiences. Not published.

## Visual identity

- Existing Bazaara brand graphic from the account's trademark asset: `public/bazaara-brand.png`.
- Small header emblem: `public/bazaara-mark.png` (cropped from the same original brand asset, not a replacement logo).
- Primary palette: deep navy `#060b1d`, midnight blue `#0c1538`, electric blue `#3679ff`, lighter blue `#83b9ff` and restrained purple accent `#8267ff`.
- Responsive Next.js App Router layouts for phones, tablets and desktops.

## Install target and local port

This website installs to `bazaara-platform/apps/drive-site-web` and runs on **3068**. It leaves these independent products untouched:

- `apps/drive-web` — rider booking web, commonly 3009
- `apps/drive-driver-web` — driver application, commonly 3057
- `apps/drive-rider-mobile` — rider mobile app
- `apps/drive-driver-mobile` — driver mobile app

From the root:

```powershell
npm install
npm run dev --workspace=@bazaara/drive-site-web
```

Open `http://localhost:3068`.

## Pages

- `/` — redesigned brand homepage, route illustration and rider/driver product showcase
- `/riders` — booking flow, ride classes, Wallet fare structure, PIN checks
- `/drivers` — driver onboarding, safety and vehicle requirements, earnings overview
- `/safety` — two PINs, driver identity, pickup and drop-off checks, privacy and reporting
- `/download` — official rider and driver Google Play / Apple App Store / web portal links, disabled until configured
- `/about` — vision and operating boundaries
- `/achievements` — documented development milestones; no invented metrics
- `/help` — searchable FAQ with current planning details and clear public launch state
- `/legal` and `/legal/[slug]` — nine working legal draft articles including cancellation and refunds

## Configuration

Copy `.env.example` to `.env.local`. Only enter verified **public** values. `NEXT_PUBLIC_*` variables are public in browser bundles and must never contain keys or secrets.

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Your canonical public domain once owned/configured; `drive.bazaara.app` is proposed, not asserted active |
| `NEXT_PUBLIC_RIDER_WEB_URL` | Confirmed rider portal URL |
| `NEXT_PUBLIC_DRIVER_WEB_URL` | Confirmed driver portal URL |
| `NEXT_PUBLIC_RIDER_ANDROID_URL` | Official Google Play rider listing |
| `NEXT_PUBLIC_RIDER_IOS_URL` | Official Apple rider listing |
| `NEXT_PUBLIC_DRIVER_ANDROID_URL` | Official Google Play driver listing |
| `NEXT_PUBLIC_DRIVER_IOS_URL` | Official Apple driver listing |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Verified public support address |
| `NEXT_PUBLIC_SUPPORT_PHONE` | Verified public support phone |

If an external link is absent, the corresponding button is visibly disabled. Do not use test/development APK links for public app stores.

## Account-derived specifications and cautions

Latest rider/driver plans include Wallet-only booking, 50% debit plus 50% reserved fare, separate pickup/drop-off PINs, masked contact, location-aware completion and driver screening. A Drive 2.0 planning document dated 21 October 2026 provides a 15% completed-ride platform commission, five minutes of free wait, then ₦100 per additional minute to ₦1,500. Subsequent discussions and work packages changed cancellation/breaking-fee conditions, so legal documents clearly remain unapproved drafts until implementation and consumer terms are reconciled.

Driver verification 3.10.0, packaged 8 November 2026, introduces the Bazaara, Comfort, XL, Premium and Travellers category presentation, document review, verified car details and a Comfort minimum *actual model year* of 2005. Travellers is not available until a regional tariff is approved. Live identity-provider configuration has not been confirmed.

This website does not prove production readiness of these features. No awards, user counts, live service areas, permits or company registration numbers are asserted.

## Quality and publication

```powershell
npm run test --workspace=@bazaara/drive-site-web
npm run typecheck --workspace=@bazaara/drive-site-web
npm run build --workspace=@bazaara/drive-site-web
```

The source tests check route content, logo files, noindex posture, and safe download-link defaults. Build and browser tests require local npm dependencies. Accessibility, legal review, mobile-device verification and provider-specific policy validation are necessary before going public. The source package itself does not run API operations, Git commands, deployment commands or database migrations.


## Website v1.2.0 — editorial mobility homepage
The homepage uses an original Bazaara-specific, editorial layout taking broad inspiration from contemporary mobility sites, including the section organisation of bolt.eu (hero, ride categories, rider journey, safety, driver opportunities, downloads, news). No Bolt imagery, copy, logos, code, fonts or other proprietary assets are reused.

This package updates only the separate `apps/drive-site-web` workspace, preserves all existing rider and driver applications, and keeps legal policies and app-store URLs clearly marked as non-final.
