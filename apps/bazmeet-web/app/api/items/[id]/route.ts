import { NextRequest } from 'next/server';
import { meetingProxy } from '../../../../lib/meeting-proxy';
type Context={params:Promise<{id:string}>};
async function relay(req:NextRequest,ctx:Context){const {id}=await ctx.params;return meetingProxy(req,'/api/v1/items/'+encodeURIComponent(id));}
export function GET(req:NextRequest,ctx:Context){return relay(req,ctx);}
export function PUT(req:NextRequest,ctx:Context){return relay(req,ctx);}
export function DELETE(req:NextRequest,ctx:Context){return relay(req,ctx);}
