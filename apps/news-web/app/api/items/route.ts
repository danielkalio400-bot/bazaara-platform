import {NextRequest} from 'next/server';
import {providerBFF} from '../../../lib/provider-bff';
export async function GET(req:NextRequest){return providerBFF(req,'/api/v1/items');}
export async function POST(req:NextRequest){return providerBFF(req,'/api/v1/items');}
