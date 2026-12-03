# Bazaara Drive Website — Local Acceptance Checklist

## Build
- [ ] `npm install` completes on a network-connected development machine.
- [ ] `npm run typecheck --workspace=@bazaara/drive-site-web` succeeds.
- [ ] `npm run build --workspace=@bazaara/drive-site-web` succeeds.
- [ ] `http://localhost:3068` loads without console errors.

## Site functions
- [ ] Header links navigate to the intended page.
- [ ] Mobile menu opens/closes and navigation dismisses it.
- [ ] Main homepage CTA links to rider and driver pages.
- [ ] FAQ search filters questions; accordion opens/closes.
- [ ] Every legal index card navigates to its draft.
- [ ] All internal cross-links work.
- [ ] App download cards show *Coming soon* until verified URLs exist.
- [ ] App download links open verified official URLs after configuration.
- [ ] Support email/phone only show after verified configuration.

## Layout and accessibility
- [ ] Test 320px, 360px, 390px, 430px, 768px, 1024px and 1440px widths.
- [ ] No horizontal overflow, clipped CTA, unreadable text or overlapping cards.
- [ ] Header and FAQ controls are usable by keyboard.
- [ ] Focus styles and text contrast are reviewed in production browsers.
- [ ] Reduced-motion preference causes no essential-content loss.

## Publication controls
- [ ] Confirm operator's registered legal name, address and approved support contact.
- [ ] Verify service jurisdictions, relevant transport and payment licences, and partner agreements.
- [ ] Approve rider/driver terms, privacy, cancellation rules, data requests and cookies.
- [ ] Match public statements to actually released functionality.
- [ ] Remove unapproved draft warnings only after final legal approval.
- [ ] Configure real app-store links, not guessed listing URLs.
- [ ] Confirm domain ownership and TLS/HTTPS.
- [ ] Change `robots.ts` and root metadata from noindex only when publishing approved content.
