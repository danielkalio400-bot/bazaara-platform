const common = [
  ['website', 'Official Drive website', '/'],
  ['about', 'About Bazaara Drive', '/about'],
  ['achievements', 'Achievements', '/achievements'],
  ['celebrations', 'Celebrations and offers', '/celebrations'],
  ['safety', 'Safety Centre', '/safety'],
  ['help', 'Help Centre', '/help'],
  ['contact', 'Contact Support', '/help#contact'],
  ['accessibility', 'Accessibility Commitment', '/legal/accessibility'],
  ['acknowledgements', 'Acknowledgements', '/legal/acknowledgements'],
  ['payments', 'Payment policy', '/legal/payments'],
  ['cancellations', 'Cancellation and refunds', '/legal/cancellations-refunds'],
  ['dataRights', 'Data rights and deletion', '/legal/data-requests'],
] as const;

export function driveWebsiteEntries(role: 'RIDER' | 'DRIVER') {
  const specific = role === 'DRIVER' ? [
    ['terms', 'Driver Terms and Conditions', '/legal/driver-terms'],
    ['privacy', 'Driver Privacy Notice', '/legal/driver-privacy'],
    ['agreement', 'Driver Agreement', '/legal/driver-agreement'],
    ['community', 'Driver Code of Conduct', '/legal/driver-conduct'],
    ['driverRequirements', 'Registration and vehicle requirements', '/drivers#requirements'],
    ['fees', 'Commission and fees', '/legal/driver-fees'],
    ['safetyPolicy', 'Driver safety policy', '/legal/safety-policy'],
    ['updates', 'Driver app updates', '/download#driver'],
  ] as const : [
    ['terms', 'Rider Terms and Conditions', '/legal/rider-terms'],
    ['privacy', 'Privacy Notice', '/legal/privacy'],
    ['community', 'Community Guidelines', '/legal/community'],
    ['safetyPolicy', 'Safety policy', '/legal/safety-policy'],
    ['updates', 'Rider app updates', '/download#rider'],
  ] as const;
  return [...common, ...specific];
}

export function driveWebsiteDestination(value: unknown, allowLocal: boolean) {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f\\]/.test(value)) return null;
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    const local = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(host);
    if (local) return allowLocal && ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    if (url.protocol !== 'https:' || host.endsWith('.localhost') || host.endsWith('.local') ||
      !host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[')) return null;
    return url.href;
  } catch { return null; }
}
