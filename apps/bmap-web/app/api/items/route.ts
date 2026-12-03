import { NextRequest } from 'next/server';
import { bridgeMap } from '../map/_bridge';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) { return bridgeMap(request, '/items'); }
export async function POST(request: NextRequest) { return bridgeMap(request, '/items'); }
