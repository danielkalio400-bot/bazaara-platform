export function driverRegistrationUrl(currentDriveUrl:string,configured?:string){
 const current=new URL(currentDriveUrl);
 let base:URL;
 if(configured)base=new URL(configured);
 else{
  if(!['localhost','127.0.0.1','10.0.2.2','[::1]'].includes(current.hostname))throw Error('The Drive Driver link has not been configured.');
  base=new URL(current.origin);base.port='3057';
 }
 if(!['https:','http:'].includes(base.protocol)||base.username||base.password)throw Error('Invalid Drive Driver link.');
 return new URL('/',base).href;
}
export function accountShareText(value:unknown){
 if(typeof value!=='string'||!value.trim()||value.length>120000)throw Error('Ride records could not be shared. Try a smaller month selection.');
 return value;
}
export function decodeDriveMessage(raw:string):Record<string,unknown>|null{
 if(raw.length>6*1024*1024)return null;
 try{
  const message:unknown=JSON.parse(raw);if(!message||typeof message!=='object'||Array.isArray(message))return null;
  const value=message as Record<string,unknown>;
  // Only this authenticated, size-limited image endpoint can cross the bridge
  // with a large body. The existing 32 KB limit remains for other API calls.
  const evidence=value.action==='api'&&value.method==='POST'&&['/v1/drive/support/attachments','/v1/drive/profile/photo','/v1/drive/driver/verification/evidence'].includes(String(value.path));
  if(raw.length>250000&&!evidence)return null;
  if(raw.length>32768&&value.action!=='accountShareText'&&!evidence)return null;
  return value;
 }catch{return null;}
}

export function logisticsRegistrationUrl(currentDriveUrl:string,configured?:string){const current=new URL(currentDriveUrl);let base:URL;if(configured)base=new URL(configured);else{if(!['localhost','127.0.0.1','10.0.2.2','[::1]'].includes(current.hostname))throw Error('The Logistics courier link has not been configured.');base=new URL(current.origin);base.port='3007';}if(!['https:','http:'].includes(base.protocol)||base.username||base.password)throw Error('Invalid Logistics courier link.');return new URL('/',base).href;}
