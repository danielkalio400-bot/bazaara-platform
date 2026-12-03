import {NextRequest} from 'next/server';
import {providerBFF} from '../../../../lib/provider-bff';
export async function DELETE(req:NextRequest,ctx:{params:Promise<{id:string}>}){const {id}=await ctx.params;return providerBFF(req,'/api/v1/items/'+encodeURIComponent(id));}
