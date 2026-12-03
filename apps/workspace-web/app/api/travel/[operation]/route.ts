import {NextRequest} from 'next/server';import {travelProxy} from '../../../../../../packages/travel-ui/src/proxy';
export const runtime='nodejs';export const dynamic='force-dynamic';
async function handle(req:NextRequest,ctx:{params:Promise<{operation:string}>}){return travelProxy(req,(await ctx.params).operation);}
export const GET=handle,POST=handle,DELETE=handle;
