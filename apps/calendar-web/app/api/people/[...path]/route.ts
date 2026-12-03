import {NextRequest} from 'next/server';
import {relay} from '../../_proxy';
async function handler(req:NextRequest,ctx:{params:Promise<{path:string[]}>}){const {path}=await ctx.params;if(path.length!==1||!["items","actions","workspace","occurrences","freebusy","rsvp","invitations","export"].includes(path[0]))return Response.json({message:'Not found.'},{status:404});return relay(req,'/v1/'+path.map(encodeURIComponent).join('/'));}
export {handler as GET,handler as POST,handler as PUT,handler as DELETE};

