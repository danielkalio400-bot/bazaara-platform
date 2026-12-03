import { Workspace } from '../components/Workspace';
import { getIdentity } from '../lib/identity';
/* BAZAARA_PLATFORM_SYNC_SERVER_V1 */
import ServerSync from "../../../packages/platform-sync/src/ServerSync";

export const dynamic = 'force-dynamic';
export default async function Home() { return <><ServerSync topics={["account","access"]}/>{<Workspace initialIdentity={await getIdentity()}/>}</>; }
