export const siteName = 'Bazaara Drive';
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://drive.bazaara.app';

export const links = {
  riderWeb: process.env.NEXT_PUBLIC_RIDER_WEB_URL || '',
  driverWeb: process.env.NEXT_PUBLIC_DRIVER_WEB_URL || '',
  riderAndroid: process.env.NEXT_PUBLIC_RIDER_ANDROID_URL || '',
  riderIos: process.env.NEXT_PUBLIC_RIDER_IOS_URL || '',
  driverAndroid: process.env.NEXT_PUBLIC_DRIVER_ANDROID_URL || '',
  driverIos: process.env.NEXT_PUBLIC_DRIVER_IOS_URL || '',
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || '',
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || '',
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
  { q: 'How do I request a ride?', a: 'Open the Bazaara Drive rider app or web booking interface when available, enter your pickup and destination, compare eligible ride options and confirm your trip.' },
  { q: 'How are rides paid for?', a: 'Drive is designed to use Bazaara Wallet for ride payments. The app should display the amount and applicable charges before you confirm.' },
  { q: 'How do pickup and trip verification work?', a: 'The Drive product uses trip verification steps such as a pickup PIN. Always check that the car, driver and trip information match what the app shows.' },
  { q: 'Can I share a trip?', a: 'Trip sharing is part of the Drive safety design. Availability and exactly what is shared depend on the version of the rider app. Never assume a shared reference includes live GPS tracking.' },
  { q: 'What happens if I cancel?', a: 'Cancellation and refund eligibility depend on the confirmed policy in force and the status of your trip. Review the charge displayed in the app before cancelling; the public policy is currently a draft.' },
  { q: 'How do I become a driver?', a: 'Visit the Drive & Earn page for the driver onboarding overview. Driver registration links will appear when the official application destinations are verified.' },
  { q: 'Where can I download the apps?', a: 'The Downloads page shows the rider and driver app channels. A store button will only become active after its official, verified link is configured.' },
  { q: 'How can I contact support?', a: 'Use the help options available inside your Drive app. Public email and phone contact details will be shown here once officially configured.' },
];
