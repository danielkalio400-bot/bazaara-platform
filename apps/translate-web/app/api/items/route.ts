import {NextRequest} from 'next/server';
import {relay} from '../_proxy';
export async function GET(req: NextRequest) { return relay(req, '/api/v1/items'); }
export async function POST(req: NextRequest) { return relay(req, '/api/v1/items'); }
