import {NextRequest} from 'next/server';
import {relay} from '../../../../_proxy';
export async function POST(req:NextRequest,ctx:{params:Promise<{id:string;action:string}>}){const {id,action}=await ctx.params;if(!['send','cancel'].includes(action))return Response.json({error:'Not found.'},{status:404});return relay(req,'/api/v1/items/'+encodeURIComponent(id)+'/'+action);}
