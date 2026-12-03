import { notFound } from 'next/navigation';
import { operationsAppsById } from '../../../lib/operations-directory';
import { registry } from '../../../lib/app-registry';
import { OpsShell } from '../../components/OpsShell';
import AppProfile from '../../components/AppProfile';
export function generateStaticParams(){return [...new Set([...registry.map(app=>app.id),...operationsAppsById.keys()])].map(appId=>({appId}));}
export const dynamicParams=false;
export default async function AppPage({params}:{params:Promise<{appId:string}>}) {
  const {appId}=await params;const app=operationsAppsById.get(appId)??registry.find(item=>item.id===appId);if(!app)notFound();
  return <OpsShell active="/apps"><AppProfile app={app}/></OpsShell>;
}
