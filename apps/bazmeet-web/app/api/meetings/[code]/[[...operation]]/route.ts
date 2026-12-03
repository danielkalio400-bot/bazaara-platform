import { NextRequest,NextResponse } from "next/server";
import { meetingProxy } from "../../../../../lib/meeting-proxy";
type Context={params:Promise<{code:string;operation?:string[]}>};
async function relay(req:NextRequest,ctx:Context){const {code,operation=[]}=await ctx.params;if(!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code)||operation.length>1||operation.length&&!["preview","join","actions"].includes(operation[0]))return NextResponse.json({error:"Invalid meeting route."},{status:400});return meetingProxy(req,"/api/v1/meetings/"+code+(operation.length?"/"+operation[0]:""),true);}
export function GET(req:NextRequest,ctx:Context){return relay(req,ctx);}
export function POST(req:NextRequest,ctx:Context){return relay(req,ctx);}
