/** Owner-approved, directed product connections. Account authentication is separate. */
export const BAZAARA_APP_CONNECTIONS = {
  shopping: ['wallet', 'logistics', 'business', 'operations', 'admin', 'analytics'],
  drive: ['wallet', 'operations', 'admin', 'analytics'],
  wallet: ['shopping', 'drive', 'food', 'grocery', 'logistics', 'business', 'operations', 'admin', 'analytics'],
  food: ['wallet', 'logistics', 'business', 'operations', 'admin', 'analytics'],
  grocery: ['wallet', 'logistics', 'business', 'operations', 'admin', 'analytics'],
  logistics: ['shopping', 'food', 'grocery', 'wallet', 'business', 'operations', 'admin', 'analytics'],
  business: ['shopping', 'food', 'grocery', 'logistics', 'wallet', 'operations', 'admin', 'analytics', 'business-premium-analytics'],
  analytics: ['shopping', 'drive', 'wallet', 'food', 'grocery', 'logistics', 'business', 'operations', 'admin', 'business-premium-analytics'],
  operations: ['drive', 'shopping', 'wallet', 'food', 'grocery', 'logistics', 'business', 'analytics', 'admin', 'bazsend', 'bazcut'],
  admin: 'ALL',
  bazsend: ['business', 'wallet', 'bazcut', 'operations', 'admin'],
  bazcut: ['bazsend', 'wallet', 'business', 'operations', 'admin'],
  'business-premium-analytics': ['business', 'shopping', 'food', 'grocery', 'logistics', 'wallet', 'analytics', 'operations', 'admin'],
} as const;

export type ConnectedBazaaraApp = keyof typeof BAZAARA_APP_CONNECTIONS;
export const BAZAARA_CONNECTION_NAMES: Record<ConnectedBazaaraApp, string> = {
  shopping: 'Shopping + Marketplace', drive: 'Drive', wallet: 'Wallet', food: 'Food', grocery: 'Grocery',
  logistics: 'Logistics', business: 'Business', analytics: 'Bazaara Analytics', operations: 'Operations',
  admin: 'Admin', bazsend: 'BSend', bazcut: 'BazCut', 'business-premium-analytics': 'Business Premium Analytics',
};

const aliases: Record<string, string> = {
  pay: 'wallet', bsend: 'bazsend', 'bazaara analytics': 'analytics',
  'business premium analytics': 'business-premium-analytics', 'shopping + marketplace': 'shopping',
};
export function canonicalConnectionApp(value: string): string {
  const id = value.trim().toLowerCase();
  return aliases[id] ?? id;
}

/** Admin resolves against the current catalogue, so new applications are included. */
export function appConnections(appId: string, catalogueIds: readonly string[]): string[] {
  const id = canonicalConnectionApp(appId);
  if (!Object.hasOwn(BAZAARA_APP_CONNECTIONS, id)) return [];
  const configured = BAZAARA_APP_CONNECTIONS[id as ConnectedBazaaraApp];
  if (configured !== 'ALL') return [...configured];
  return [...new Set([...catalogueIds.map(canonicalConnectionApp), ...Object.keys(BAZAARA_APP_CONNECTIONS)])]
    .filter(target => target !== id);
}

export function auditAppConnections(appId: string, current: readonly string[], catalogueIds: readonly string[]) {
  const expected = appConnections(appId, catalogueIds);
  const actual = new Set(current.map(canonicalConnectionApp));
  return {
    missing: expected.filter(id => !actual.has(id)),
    extra: [...actual].filter(id => !expected.includes(id)),
  };
}
