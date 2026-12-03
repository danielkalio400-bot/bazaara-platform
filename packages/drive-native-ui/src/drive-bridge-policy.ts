export type DriveRole = 'RIDER' | 'DRIVER';
export function trustedDrivePage(value: string, origin: string) {
  try { const u = new URL(value); return u.origin === new URL(origin).origin && ['/', '/settings', '/earnings'].includes(u.pathname) && !u.username && !u.password; } catch { return false; }
}
export function allowedDriveRequest(path: unknown, method: unknown, role: DriveRole): path is string {
  if (typeof path !== 'string' || path.length > 2000 || !/^\/v1\/drive(?:\/|\?|$)/.test(path) || !/^[\w/?=&.:%+,-]+$/.test(path) || /\.\.|%2f|%5c|%2e/i.test(path)) return false;
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(String(method))) return false;
  if (role === 'RIDER' && (/^\/v1\/drive\/driver(?:\/|\?|$)/.test(path) || path.startsWith('/v1/drive/settings/DRIVER'))) return false;
  if (role === 'DRIVER' && (/\/pins(?:\/|\?|$)/.test(path) || path.startsWith('/v1/drive/settings/RIDER'))) return false;
  return true;
}
