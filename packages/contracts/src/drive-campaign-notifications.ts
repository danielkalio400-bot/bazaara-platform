export type CampaignNotice={campaignId:string;notificationId:string;role:'RIDER'|'DRIVER'};
const id=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(value);
export function campaignNotice(data:unknown,role:'RIDER'|'DRIVER'):CampaignNotice|null{
 if(!data||typeof data!=='object'||Array.isArray(data))return null;
 const row=data as Record<string,unknown>;
 if(row.resourceType!=='DriveCampaign'||row.driveRole!==role||!id(row.resourceId)||!id(row.notificationId))return null;
 return{campaignId:row.resourceId,notificationId:row.notificationId,role};
}
// Only a user tap enters this queue. No URLs, scripts, message text or commands
// from a push payload are executed. Account ownership is checked again by API.
export function createCampaignNotificationQueue(role:'RIDER'|'DRIVER'){
 let target:CampaignNotice|null=null,user:string|null=null,isReady=false,last='',lastAt=0;
 const seen=new Set<string>();
 return{
  accept(data:unknown,requestId:string,initial=false,now=Date.now()){
   const parsed=campaignNotice(data,role);if(!parsed||typeof requestId!=='string'||!requestId||requestId.length>200)return null;
   const key=requestId+':'+parsed.notificationId;
   if(initial&&seen.has(key)||last===key&&now-lastAt<1500)return null;
   last=key;lastAt=now;seen.add(key);if(seen.size>64)seen.delete(seen.values().next().value!);
   target=parsed;return{target:parsed,ready:isReady};
  },
  ready(accountId:string){if(!id(accountId))throw Error('Invalid Drive account.');if(user&&user!==accountId)target=null;user=accountId;isReady=true;return target?[target]:[];},
  opened(notificationId:unknown){if(target?.notificationId===notificationId)target=null;},
  pause(){isReady=false;},
  reset(){target=null;user=null;isReady=false;last='';lastAt=0;seen.clear();},
 };
}
