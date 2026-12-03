import { NextRequest } from 'next/server';
import { meetingProxy } from '../../../lib/meeting-proxy';
// Kept for the older planning views. The same verified identity boundary applies.
export function GET(req:NextRequest){return meetingProxy(req,'/api/v1/items');}
export function POST(req:NextRequest){return meetingProxy(req,'/api/v1/items');}
