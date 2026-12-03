import {driveSeasonalPresentation,type DriveSeasonalRelease} from '../../../../../packages/contracts/src/drive-seasonal';
export const dynamic='force-dynamic';
const standard=()=>Response.json({release:null},{headers:{'Cache-Control':'no-store'}});
/** Optional public branding only. Never forwards cookies, credentials or security data. */
export async function GET(){
 try{
  const configured=process.env.API_BASE_URL??process.env.NEXT_PUBLIC_API_BASE_URL??(process.env.NODE_ENV==='development'?'http://127.0.0.1:4000':'');
  if(!configured)return standard();
  const origin=new URL(configured),local=['localhost','127.0.0.1','[::1]'].includes(origin.hostname);
  if(origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||!(origin.protocol==='https:'||origin.protocol==='http:'&&local))return standard();
  const response=await fetch(new URL('/v1/drive/seasonal',origin),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!response.ok)return standard();
  const {release}=await response.json() as {release:DriveSeasonalRelease|null};
  return Response.json({release:driveSeasonalPresentation(release)?release:null},{headers:{'Cache-Control':'no-store'}});
 }catch{return standard();}
}
