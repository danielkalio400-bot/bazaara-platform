import {productNames} from '../../../packages/management-console/src/areas.ts';
import { appConnections } from '../../../packages/contracts/src/app-connections';
import { products } from '../../workspace-web/lib/products.ts';
import inventory from './source-inventory.json' with { type: 'json' };

export type OperationApp = {
  id: string; name: string; description: string; category: string; icon: string;
  color: string; stage: 'available' | 'preview' | 'planned'; href?: string;
  manifest: string | null; packageName: string | null; workspaceRoute: string | null;
  controlRoute?: string; aliases: string[]; launch: boolean; availability: 'available' | 'coming-soon';
  connections: string[];
};
const controls: Record<string, string> = {
  one:'/one', business:'/businesses', operations:'/', shopping:'/commerce', grocery:'/grocery',
  food:'/food', pharmacy:'/pharmacy', drive:'/drive', logistics:'/logistics', wallet:'/pay', support:'/support',
};
export const launchIds = new Set(['workspace','bazid','bmail','bchat','drive','shopping','wallet','grocery','food','logistics','analytics','admin','business','operations','bazsend','bazcut']);
export const launchEditions = [{ id:'business-premium-analytics',name:'Business Premium Analytics',parentId:'analytics' }] as const;
export const availabilityLabels = { available:'Available', 'coming-soon':'Coming soon' } as const;
export const registry: OperationApp[] = products.map(product => {
  const evidence = inventory.apps.find(app => app.id === product.id);
  const { status, ...details } = product;
  return { ...details, name:product.id==='drive'?'E-Drive':productNames[product.id]||product.name, stage:status, manifest:evidence?.manifest ?? null,
    packageName:evidence?.packageName ?? null, workspaceRoute:evidence?.workspaceRoute ?? null,
    connections:appConnections(product.id, products.map(app=>app.id)),
    controlRoute:controls[product.id], aliases:product.id==='analytics'?['Bazaara Analytics','Business Premium Analytics']:[], launch:launchIds.has(product.id), availability:launchIds.has(product.id)?'available':'coming-soon' };
});
export const families = [...new Set(registry.map(app => app.category))];
export const inspectedAt = inventory.inspectedAt;
export const stageLabels = { available:'App route', preview:'Preview', planned:'Planned' } as const;
export function filterApps(query:string, family='All', stage='All'):OperationApp[] {
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return registry.filter(app => (family==='All'||app.category===family) && (stage==='All'||app.availability===stage)
    && terms.every(term => `${app.id} ${app.name} ${app.description} ${app.category} ${app.packageName ?? ''} ${app.aliases.join(' ')}`.toLowerCase().includes(term)));
}
export function validURL(raw:unknown):string {
  if(typeof raw!=='string'||raw.length>2048)return '';
  try {const url=new URL(raw);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}
}
export function productURL(app:OperationApp, config:unknown, location?:{hostname:string;protocol:string}):string {
  const urls=config&&typeof config==='object'&&!Array.isArray(config)?config as Record<string,unknown>:{};
  if(!app.launch)return '';
  const configured=validURL(urls[app.id]);
  if(configured)return configured;
  if(!location||!app.href)return '';
  const hostname=location.hostname.replace(/^\[|\]$/g,'');
  const local=['localhost','127.0.0.1','::1'].includes(hostname)||/^10\.\d+\.\d+\.\d+$/.test(hostname)||/^192\.168\.\d+\.\d+$/.test(hostname)||/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname);
  if(!local)return '';
  const origin=`${location.protocol}//${hostname.includes(':')?'['+hostname+']':hostname}:3021/`;
  const url=new URL(app.href,origin);url.hostname=hostname.includes(':')?'['+hostname+']':hostname;url.protocol=location.protocol;
  return url.href;
}
export function appConfiguration():unknown {try{return JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}');}catch{return {};}}
