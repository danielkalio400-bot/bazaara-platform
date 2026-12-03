export const driveWebsiteSections = {
  home: 'Homepage', riders: 'Rider information', drivers: 'Driver registration',
  availability: 'Cities and service availability', downloads: 'Download links',
  help: 'Contact and support', faq: 'Frequently asked questions', safety: 'Safety information',
  announcements: 'Announcements and banners', promotions: 'Promotions',
  about: 'Company information', achievements: 'Verified achievements', seo: 'Website metadata',
  'release-rider-android': 'Rider Android release', 'release-rider-ios': 'Rider iOS release',
  'release-driver-android': 'Driver Android release', 'release-driver-ios': 'Driver iOS release',
  terms: 'Terms of use', privacy: 'Privacy notice', 'rider-terms': 'Rider terms',
  'driver-terms': 'Driver terms', 'cancellations-refunds': 'Cancellation and refunds',
  community: 'Community guidelines', cookies: 'Cookies notice', 'data-requests': 'Data rights',
  accessibility: 'Accessibility statement', disclosures: 'Legal disclosures',
  'driver-privacy': 'Driver privacy notice', 'driver-agreement': 'Driver agreement',
  'driver-conduct': 'Driver code of conduct', 'driver-fees': 'Driver commission and fees',
  payments: 'Payment policy', 'safety-policy': 'Safety policy',
} as const;

export type DriveWebsiteSection = keyof typeof driveWebsiteSections;
export type DriveWebsiteMarket = 'NG' | 'GH';
export const driveWebsiteLegalSections: readonly DriveWebsiteSection[] = [
  'terms', 'privacy', 'rider-terms', 'driver-terms', 'cancellations-refunds',
  'community', 'cookies', 'data-requests', 'accessibility', 'disclosures',
  'driver-privacy', 'driver-agreement', 'payments', 'safety-policy',
  'driver-conduct', 'driver-fees',
];

export const driveReleaseTargets = {
  'release-rider-android': { role: 'RIDER', platform: 'android', identifier: 'com.bazaara.bazaaradrive' },
  'release-rider-ios': { role: 'RIDER', platform: 'ios', identifier: 'com.bazaara.bazaaradrive' },
  'release-driver-android': { role: 'DRIVER', platform: 'android', identifier: 'com.bazaara.drive.driver' },
  'release-driver-ios': { role: 'DRIVER', platform: 'ios', identifier: 'com.bazaara.drive.driver' },
} as const;
export type DriveReleaseSection = keyof typeof driveReleaseTargets;
export function isDriveReleaseSection(section: string): section is DriveReleaseSection {
  return Object.hasOwn(driveReleaseTargets, section);
}
export type DriveRelease = { version: string; releaseDate: string; storeUrl: string; verifiedAt?: string };

export type DriveWebsiteContent = {
  title: string;
  body: string;
  links: { label: string; href: string }[];
  release?: DriveRelease;
  achievementDate?: string;
  evidence?: string;
};
