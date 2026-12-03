import {notFound} from 'next/navigation';
import {PRODUCTS} from '../../../../../../packages/internet-ui/src/expanded/core.mjs';
import ToolsPage from '../../../../components/ToolsPage';
/* BAZAARA_PLATFORM_SYNC_SERVER_V1 */
import ServerSync from "../../../../../../packages/platform-sync/src/ServerSync";

export function generateStaticParams(){return [...PRODUCTS,'files'].map(product=>({product}));}
export default async function Page({params}:{params:Promise<{product:string}>}){const {product}=await params;if(![...PRODUCTS,'files'].includes(product))notFound();return <><ServerSync topics={["account","access"]}/>{<ToolsPage product={product}/>}</>;}
