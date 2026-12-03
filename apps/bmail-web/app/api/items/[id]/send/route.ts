import {NextRequest} from 'next/server';
import {relay} from '../../../_proxy';
async function handler(req:NextRequest,ctx:{params:Promise<{id:string}>}){const {id}=await ctx.params;return relay(req,"/api/v1/items/"+encodeURIComponent(id)+'/send');}
export {handler as GET,handler as POST,handler as PUT,handler as DELETE};

