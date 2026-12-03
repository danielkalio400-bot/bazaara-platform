import {fileStreamProxy} from '../../../../../../packages/platform-sync/src/next-gateway';
export const dynamic='force-dynamic';export const runtime='nodejs';
export function GET(req:Request){return fileStreamProxy(req,process.env.PRODUCT_API_ORIGIN||'http://127.0.0.1:4044',process.env.PRODUCT_INTERNAL_SECRET||'');}
