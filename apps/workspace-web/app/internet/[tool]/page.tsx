import { notFound } from 'next/navigation';
import { InternetTool } from '../../../components/InternetTool';
/* BAZAARA_PLATFORM_SYNC_SERVER_V1 */
import ServerSync from "../../../../../packages/platform-sync/src/ServerSync";


const tools = ['browser', 'places', 'transit', 'voice'] as const;

export function generateStaticParams() { return tools.map(tool => ({ tool })); }

export default async function Page({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (!tools.includes(tool as typeof tools[number])) notFound();
  return <><ServerSync topics={["account","access"]}/>{<InternetTool tool={tool as typeof tools[number]} />}</>;
}
