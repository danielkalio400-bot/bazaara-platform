import { NextRequest } from 'next/server';
import { savedScanProxy } from './_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest) { return savedScanProxy(request); }
export function POST(request: NextRequest) { return savedScanProxy(request); }
