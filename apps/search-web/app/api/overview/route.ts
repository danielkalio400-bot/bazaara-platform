import { NextRequest } from 'next/server';
import { proxySearch } from '../search/_gateway';
export async function GET(req: NextRequest) { return proxySearch(req, '/v1/overview'); }
