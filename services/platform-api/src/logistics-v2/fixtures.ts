import { emptyState } from './memory.js';
import type { Actor, Doc } from './engine.js';
export const actors = {
  operations: {
    id: 'demo-operations',
    roles: ['OPERATIONS', 'REFUND_ADMIN'],
    merchants: [],
    zones: [],
  },
  customer: { id: 'demo-customer', roles: [], merchants: [], zones: [] },
  merchant: { id: 'demo-merchant-user', roles: [], merchants: ['demo-merchant'], zones: [] },
  courier: { id: 'demo-courier', roles: [], merchants: [], zones: [] },
  external: { id: 'demo-partner', roles: [], merchants: [], zones: [] },
  packer: { id: 'demo-packer', roles: ['PACKER'], merchants: [], zones: ['demo-lagos'] },
  inspector: { id: 'demo-inspector', roles: ['INSPECTOR'], merchants: [], zones: ['demo-lagos'] },
} satisfies Record<string, Actor>;
export const testPhoto =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=';
export function fixtures(at = Date.now()) {
  const state = emptyState(),
    put = (k: string, d: Doc) => {
      state.docs[k + ':' + d.id] = d;
    };
  put('zone', {
    id: 'demo-lagos',
    version: 1,
    name: 'Lagos sample zone',
    active: true,
    readiness: {
      wallet: 'DEMO-wallet',
      insurance: 'DEMO-insurer',
      packaging: 'DEMO-center',
      support: 'DEMO-support',
      legal: 'DEMO-legal',
      couriers: 'DEMO-registry',
    },
    rates: { BIKE: { base: 100000, minimum: 100000, perKm: 9000, perKg: 20000, capacity: 20000 } },
    insuranceBps: 100,
    insuredLimit: 10000000,
    offerSeconds: 1800,
    codeMinutes: 1440,
    staleSeconds: 120,
    etaMinutes: { FOOD: 45, GROCERY: 90, SHOPPING: 180 },
  });
  const c = {
    id: actors.courier.id,
    name: 'Chinedu sample courier',
    kind: 'INTERNAL',
    approved: true,
    identityVerified: true,
    available: true,
    partnerApproval: null,
    zones: ['demo-lagos'],
    vehicle: 'BIKE',
    capacity: 20000,
    documentsUntil: new Date(at + 60 * 86400000).toISOString(),
    inspectionDue: new Date(at + 30 * 86400000).toISOString(),
    workStarted: null,
    restUntil: null,
  };
  put('courier', c);
  put('courier', {
    ...c,
    id: actors.external.id,
    name: 'Amina sample partner',
    kind: 'EXTERNAL',
    partnerApproval: 'DEMO-partner-approval',
  });
  for (const origin of ['SHOPPING', 'GROCERY', 'FOOD'])
    put('source', {
      id: origin + ':demo-' + origin.toLowerCase(),
      origin,
      originId: 'demo-' + origin.toLowerCase(),
      customerId: actors.customer.id,
      merchantId: 'demo-merchant',
      value: origin === 'SHOPPING' ? 8400000 : origin === 'GROCERY' ? 3200000 : 1850000,
      verifiedBy: actors.operations.id,
      verificationReference: 'DEMO-value-verification',
      zoneId: 'demo-lagos',
      pickup: { label: 'Yaba sample pickup', latitude: 6.515, longitude: 3.37 },
      dropoff: { label: 'Lekki sample recipient', latitude: 6.447, longitude: 3.47 },
      distance: 12000,
      weight: 2000,
      perishable: origin !== 'SHOPPING',
      foodSafety:
        origin === 'SHOPPING'
          ? null
          : {
              reference: 'DEMO-SOP-not-live-approval',
              safeUntil: new Date(at + 86400000).toISOString(),
            },
      premium: false,
      deliveryAlreadyPaid: false,
    });
  state.balances['user:' + actors.customer.id] = 100000000;
  return state;
}
