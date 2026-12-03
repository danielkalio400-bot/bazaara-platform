export type Change={id:string;transactionId:string|bigint;topic:string;audience:string;subject:string};
export type Batch={cursor:string;kind:string;events:Change[]};
export class SyncHub{constructor(source:{floor?:()=>Promise<string|bigint>;snapshot?:()=>Promise<{upper:string;pending:string[]}>;read:(q:{floor:string|null;upper?:string|null;waiting?:string[];cutoff?:string;after:{transactionId:string;id:string}|null;limit:number})=>Promise<Change[]>},options?:{interval?:number;ringLimit?:number;seenLimit?:number});cursor:string;listeners:Set<(batch:Batch)=>void>;subscribe(listener:(batch:Batch)=>void):Promise<()=>void>;replay(after:string):Batch[]|null;poke():void;close():void;tick():Promise<void>;}
export function topicMatches(want:string[],topic:string):boolean;
export function allowedEvent(event:Change,scope:{userId:string|null;permissions?:string[];organizations?:{id:string;permissions:string[]}[]}):boolean;
