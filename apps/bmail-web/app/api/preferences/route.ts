import {NextRequest} from 'next/server';
import {relay} from '../_proxy';
async function handler(req:NextRequest){return relay(req,"/api/v1/preferences");}
export {handler as GET,handler as POST,handler as PUT,handler as DELETE};

