import { areas } from '../../../packages/management-console/src/areas';
import { registry } from './app-registry';
import { appConnections, BAZAARA_CONNECTION_NAMES } from '../../../packages/contracts/src/app-connections';

const approvedApps = [
  ['shopping', 'Shopping + Marketplace', 'Retail listings, stores, individual sellers and classifieds'],
  ['drive', 'Drive', 'Rides, dispatch and driver compliance'],
  ['wallet', 'Wallet', 'Payments, disputes and settlements'],
  ['food', 'Food', 'Restaurant orders and delivery'],
  ['grocery', 'Grocery', 'Stores, orders and fulfilment'],
  ['logistics', 'Logistics', 'Courier dispatch and deliveries'],
  ['business', 'Business', 'Merchant tools and seller administration'],
  ['analytics', 'Bazaara Analytics', 'Reporting, dashboards and insights'],
  ['operations', 'Operations', 'Work queues and operational oversight'],
  ['admin', 'Admin', 'Access control, governance and audit'],
  ['bazsend', 'BSend', 'File transfers and sharing'],
  ['bazcut', 'BazCut', 'Media editing and processing'],
  ['business-premium-analytics', 'Business Premium Analytics', 'Business reporting and performance insights'],
] as const;

export const operationsDirectory = approvedApps.map(([id, name, description]) => {
  const app = registry.find(entry => entry.id === id) ??
    (id === 'business-premium-analytics' ? {
      ...registry.find(entry => entry.id === 'analytics')!,
      id, name: BAZAARA_CONNECTION_NAMES[id], href: undefined, controlRoute: undefined,
      workspaceRoute: null, manifest: null, packageName: null,
      connections: appConnections(id, registry.map(entry => entry.id)),
    } : undefined);
  if (!app) throw new Error(`Operations application missing from the catalogue: ${id}`);
  return { ...app, name, description };
});

export const operationsAppsById = new Map(operationsDirectory.map(app => [app.id, app]));

export const directoryAreas = [
  ...areas.map(area => ({ ...area, apps: area.apps.filter(id => operationsAppsById.has(id)) }))
    .filter(area => area.apps.length),
  { id: 'governance', name: 'Reporting and governance', apps: ['analytics', 'operations', 'admin', 'business-premium-analytics'],
    responsibilities: 'Service reporting, operational oversight, employee access and audit' },
];
