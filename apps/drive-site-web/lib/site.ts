import { driveWebsiteDestination } from '../../../packages/contracts/src/drive-website-links';

export const siteName = 'Bazaara Drive';
const development = process.env.NODE_ENV === 'development';

function origin(value: string | undefined) {
  const safe = driveWebsiteDestination(value, development);
  const url = safe ? new URL(safe) : null;
  return url && url.pathname === '/' && !url.search && !url.hash ? url.origin : '';
}
export const siteUrl = origin(process.env.NEXT_PUBLIC_SITE_URL);

function webPortal(value: string | undefined, developmentPort: number) {
  const portal = origin(value || (development ? `http://localhost:${developmentPort}` : undefined));
  return portal === siteUrl ? '' : portal;
}

const riderWeb = webPortal(process.env.NEXT_PUBLIC_RIDER_WEB_URL, 3009);
const driverWeb = webPortal(process.env.NEXT_PUBLIC_DRIVER_WEB_URL, 3057);
const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() ?? '';
const phone = process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() ?? '';
export const links = {
  riderWeb: riderWeb !== driverWeb ? riderWeb : '',
  driverWeb: riderWeb !== driverWeb ? driverWeb : '',
  supportEmail: /^[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(email) ? email : '',
  supportPhone: /^\+[1-9]\d{7,14}$/.test(phone) ? phone : '',
};

export const legalArticles = [
  { slug: 'terms', title: 'Terms of Use', summary: 'General conditions for using Drive and related services.' },
  { slug: 'privacy', title: 'Privacy Notice', summary: 'How data may be collected, used, shared and protected.' },
  { slug: 'rider-terms', title: 'Rider Terms', summary: 'Expectations and responsibilities when requesting a ride.' },
  { slug: 'driver-terms', title: 'Driver Terms', summary: 'Conditions for registered drivers and vehicle partners.' },
  { slug: 'cancellations-refunds', title: 'Cancellations & Refunds', summary: 'Fare adjustments, cancellations, disputes and refunds.' },
  { slug: 'community', title: 'Community Guidelines', summary: 'Respectful conduct and fair use of the platform.' },
  { slug: 'cookies', title: 'Cookies Notice', summary: 'Site cookies and how visitors can control them.' },
  { slug: 'data-requests', title: 'Data Rights & Deletion', summary: 'How users can request access, correction or deletion.' },
  { slug: 'accessibility', title: 'Accessibility Statement', summary: 'Our approach to inclusive digital experiences.' },
] as const;

export type LegalSlug = (typeof legalArticles)[number]['slug'];

export const faq = [
  { q: 'Is Bazaara Drive available to book today?', a: 'This public site is a pre-launch information preview. We have not confirmed live commercial availability or cities. Public app-store links appear only after the official release channels are verified.' },
  { q: 'How do I request a ride?', a: 'In the rider experience, choose pickup and destination first, review eligible categories and the proposed fare, then confirm. This website does not book rides or collect payments.' },
  { q: 'How are rides paid for?', a: 'Drive is planned as a Bazaara Wallet-only service. The current planning model secures the fare with a 50% debit and 50% reservation, subject to the live payment policy and approval.' },
  { q: 'Why are there two trip PINs?', a: 'The pickup PIN verifies the start. A separate drop-off PIN and location-aware check are required to verify completion. Do not disclose either code before the appropriate step.' },
  { q: 'How long is the free wait after driver arrival?', a: 'The product-planning baseline allows five free minutes after verified arrival, then ₦100 per billable minute, capped at ₦1,500. These figures are not yet published customer terms and could change during final review.' },
  { q: 'What about cancellation or breaking fees?', a: 'The latest conversation correction says a 20% breaking fee applies only after pickup PIN verification; earlier planning and development work also include cancellation timing rules. The final live fee schedule must be reconciled and disclosed in the app before launch. Never rely on this preview as the binding fee policy.' },
  { q: 'How do I apply to drive?', a: 'Driver onboarding and private identity/vehicle uploads belong in the official driver app, not on the public website. Applications require identity, licence, vehicle and Operations review.' },
  { q: 'Which vehicle categories are planned?', a: 'The latest driver-verification package lists Bazaara, Comfort, XL, Premium and Travellers. Travellers is pending an approved regional tariff and should not be treated as available to book.' },
  { q: 'Can I share my trip?', a: 'Trip sharing and masked contact are part of the design. What is actually shared depends on the installed version; a text trip reference should not be mistaken for live GPS tracking.' },
  { q: 'Where can I download the app?', a: 'Use the Downloads page. Play Store, App Store and web portal buttons remain disabled until exact official destinations are provided. Development APKs are not presented as public store releases.' },
  { q: 'How do I get support?', a: 'Use the in-app help tools for account or trip-specific issues. The public support contact is displayed only after the company verifies the email or telephone number.' },
];
