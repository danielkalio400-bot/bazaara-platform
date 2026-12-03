import {connectionProxy} from '../../../../../../packages/media-bridge/connection-proxy.mjs';
export const runtime='nodejs';
export const GET=(request:Request)=>connectionProxy(request,'btune');
export const POST=GET;
export const PUT=GET;
