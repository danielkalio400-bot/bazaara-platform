export const driveGlassNavigationAction = 'driveGlassNavigation';
export const driveGlassNavigationPress = 'bazaara-drive:glass-navigation-press';

export type DriveNavigationRole = 'RIDER' | 'DRIVER';
type DriveTab = 'home' | 'trips' | 'earnings' | 'account';

export function driveNavigationKeys(role: DriveNavigationRole): readonly DriveTab[] {
  return role === 'RIDER' ? ['home', 'trips', 'account'] : ['home', 'earnings', 'account'];
}

export type GlassNavigation = {
  bounds: { left: number; top: number; width: number; height: number };
  items: { key: DriveTab; label: string }[];
  selected: DriveTab | null;
};

export function parseGlassNavigation(value: unknown, role: DriveNavigationRole): GlassNavigation | null {
  if (!value || typeof value !== 'object') return null;
  const { bounds, items, selected } = value as Partial<GlassNavigation>;
  if (!bounds || !Array.isArray(items) || items.length !== 3) return null;
  const { left, top, width, height } = bounds;
  if (![left, top, width, height].every(Number.isFinite) || left < 0 || top < 0 ||
      width < 240 || width > 2048 || height < 44 || height > 144) return null;
  const keys = driveNavigationKeys(role);
  if (selected !== null && (!selected || !keys.includes(selected))) return null;
  if (!items.every((item, index) => item && item.key === keys[index] &&
      typeof item.label === 'string' && item.label.trim().length > 0 &&
      item.label.length <= 64 && !/[\x00-\x1f\x7f]/.test(item.label))) return null;
  return {
    bounds: { left, top, width, height },
    items: items.map(({ key, label }) => ({ key, label })),
    selected,
  };
}
