import {publicProviderStatus} from '../../../../../../packages/internet-ui/src/expanded/service.mjs';
export const dynamic='force-dynamic';
export async function GET(){return Response.json({services:publicProviderStatus(process.env)},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
