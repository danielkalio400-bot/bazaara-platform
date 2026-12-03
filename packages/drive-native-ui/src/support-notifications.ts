export type SupportNotice={caseId:string;notificationId?:string};
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(value);
export function supportNotice(data:unknown):SupportNotice|null{
 if(!data||typeof data!=='object'||Array.isArray(data))return null;
 const value=data as Record<string,unknown>;
 if(value.resourceType!=='SupportCase'||!validId(value.resourceId)||value.notificationId!==undefined&&!validId(value.notificationId))return null;
 return{caseId:value.resourceId,...(typeof value.notificationId==='string'?{notificationId:value.notificationId}:{})};
}
// Hold tap targets until the authenticated web UI is ready. Only identifiers
// cross this boundary; notification URLs and message bodies are never executed.
export function createSupportNotificationQueue(){
 const pending=new Map<string,SupportNotice>(),seen=new Set<string>();let user:string|null=null,ready=false,lastKey='',lastTime=0;
 return{
  accept(data:unknown,requestId:string,initial=false,now=Date.now()){
   const target=supportNotice(data);if(!target||typeof requestId!=='string'||!requestId||requestId.length>200)return null;
   const key=requestId+':'+target.caseId;
   if(initial&&seen.has(key)||lastKey===key&&now-lastTime<1500)return null;
   lastKey=key;lastTime=now;seen.add(key);if(seen.size>64)seen.delete(seen.values().next().value!);
   pending.delete(target.caseId);pending.set(target.caseId,target);if(pending.size>8)pending.delete(pending.keys().next().value!);
   return{target,ready};
  },
  ready(accountId:string){if(!validId(accountId))throw Error('Invalid Drive account.');if(user&&user!==accountId)pending.clear();user=accountId;ready=true;return[...pending.values()];},
  opened(caseId:unknown){if(!validId(caseId))throw Error('Invalid case reference.');pending.delete(caseId);},
  pause(){ready=false;},
  reset(){ready=false;user=null;pending.clear();seen.clear();lastKey='';lastTime=0;},
 };
}
