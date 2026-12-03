import { NextRequest } from "next/server";
import { meetingProxy } from "../../../lib/meeting-proxy";
export function GET(req:NextRequest){return meetingProxy(req,"/api/v1/meetings");}
export function POST(req:NextRequest){return meetingProxy(req,"/api/v1/meetings");}
