import {contentApiOrigin} from '../components/PublishedContent';
export type PublicCampaign={id:string;market:'NG'|'GH';title:string;body:string;startsAt:string;endsAt:string;state:string;terms?:string};
export type CampaignRead<T>={status:'READY';data:T}|{status:'MISSING'|'UNAVAILABLE';data:null};
function valid(row:unknown,market:'NG'|'GH',terms=false):row is PublicCampaign{
 if(!row||typeof row!=='object')return false;const value=row as PublicCampaign;
 return typeof value.id==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(value.id)&&value.market===market&&typeof value.title==='string'&&value.title.length>0&&value.title.length<=120&&typeof value.body==='string'&&value.body.length<=500&&['APPROVED','PAUSED','WITHDRAWN'].includes(value.state)&&typeof value.startsAt==='string'&&typeof value.endsAt==='string'&&Number.isFinite(Date.parse(value.startsAt))&&Number.isFinite(Date.parse(value.endsAt))&&Date.parse(value.endsAt)>Date.parse(value.startsAt)&&(!terms||typeof value.terms==='string'&&value.terms.length<=5000);
}
async function read(path:string,market:'NG'|'GH'){
 const origin=contentApiOrigin();if(!origin)return{status:503,body:null};
 try{const url=new URL(path,origin);url.searchParams.set('market',market);const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(2500)});return{status:response.status,body:response.ok?await response.json():null};}catch{return{status:503,body:null};}
}
export async function publicCampaigns(market:'NG'|'GH'):Promise<CampaignRead<PublicCampaign[]>>{
 const result=await read('/v1/drive/public-campaigns',market),body=result.body;
 if(result.status!==200||body?.market!==market||body.acceptsNewBookings!==false||!Array.isArray(body.campaigns)||body.campaigns.length>50||body.campaigns.some((row:unknown)=>!valid(row,market)))return{status:'UNAVAILABLE',data:null};
 const now=Date.now();return{status:'READY',data:body.campaigns.filter((row:PublicCampaign)=>row.state==='APPROVED'&&Date.parse(row.startsAt)<=now&&Date.parse(row.endsAt)>now)};
}
export async function publicCampaign(id:string,market:'NG'|'GH'):Promise<CampaignRead<PublicCampaign>>{
 if(!/^[a-zA-Z0-9_-]{1,120}$/.test(id))return{status:'MISSING',data:null};
 const result=await read('/v1/drive/campaigns/'+id+'/terms',market);if(result.status===404)return{status:'MISSING',data:null};
 if(result.status!==200||result.body?.acceptsNewBookings!==false||!valid(result.body?.campaign,market,true)||result.body.campaign.id!==id)return{status:'UNAVAILABLE',data:null};return{status:'READY',data:result.body.campaign};
}
export function campaignDate(value:string,market:'NG'|'GH'){return new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeStyle:'short',timeZone:market==='GH'?'Africa/Accra':'Africa/Lagos'}).format(new Date(value));}
