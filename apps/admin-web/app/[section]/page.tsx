import {notFound} from 'next/navigation';
import {sections} from '../../../../packages/management-console/src/areas';
export const dynamicParams=false;
export function generateStaticParams(){return sections.filter(([id])=>id).map(([section])=>({section}));}
export default async function Page({params}:{params:Promise<{section:string}>}){const {section}=await params;if(!sections.some(([id])=>id===section))notFound();return null;}
