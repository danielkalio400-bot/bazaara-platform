import {forwardSpecialist} from '../../../../lib/specialist-gateway';
export const dynamic='force-dynamic';
async function handler(request:Request,{params}:{params:Promise<{path:string[]}>}){return forwardSpecialist(request,(await params).path);}
export {handler as GET,handler as POST,handler as PATCH,handler as PUT,handler as DELETE};
