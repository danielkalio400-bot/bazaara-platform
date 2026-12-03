export type DriveAssistanceContact={id:string;label:string;kind:'EMERGENCY'|'SUPPORT';number:string;availability:string};
export type DriveAssistanceDirectory={policyId:string;version:number;market:'NG'|'GH';startsAt:string;expiresAt:string;contacts:DriveAssistanceContact[]};
export function driveDialURL(number:unknown):string|null{return typeof number==='string'&&/^\+?[1-9][0-9]{1,14}$/.test(number)?'tel:'+number:null;}
export function parseDriveAssistance(input:unknown):DriveAssistanceDirectory|null {
 if(!input||typeof input!=='object'||Array.isArray(input))return null;const v=input as Record<string,unknown>;
 if(typeof v.policyId!=='string'||v.policyId.length>160||!v.policyId||!Number.isInteger(v.version)||Number(v.version)<1||!['NG','GH'].includes(String(v.market))||typeof v.startsAt!=='string'||typeof v.expiresAt!=='string'||!Number.isFinite(Date.parse(v.startsAt))||!Number.isFinite(Date.parse(v.expiresAt))||Date.parse(v.startsAt)>=Date.parse(v.expiresAt)||!Array.isArray(v.contacts)||!v.contacts.length||v.contacts.length>5)return null;
 const contacts:DriveAssistanceContact[]=[];
 for(const raw of v.contacts){if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;const c=raw as Record<string,unknown>;if(typeof c.id!=='string'||!c.id||c.id.length>160||typeof c.label!=='string'||!c.label.trim()||c.label.length>80||!['EMERGENCY','SUPPORT'].includes(String(c.kind))||!driveDialURL(c.number)||typeof c.availability!=='string'||!c.availability.trim()||c.availability.length>160||contacts.some(x=>x.id===c.id))return null;contacts.push({id:c.id,label:c.label,kind:c.kind as DriveAssistanceContact['kind'],number:c.number as string,availability:c.availability});}
 return {policyId:v.policyId,version:Number(v.version),market:v.market as 'NG'|'GH',startsAt:v.startsAt,expiresAt:v.expiresAt,contacts};
}
