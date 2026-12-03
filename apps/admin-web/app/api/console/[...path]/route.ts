import {forwardConsole} from '../../../../../../packages/management-console/src/proxy';
export const dynamic='force-dynamic';
async function handler(request:Request,{params}:{params:Promise<{path:string[]}>}){return forwardConsole(request,(await params).path);}
export {handler as GET,handler as POST,handler as PUT,handler as PATCH,handler as DELETE};
