import type {Announcement} from './core.mjs';
export type Clip = {file:string;text:string;sha256:string;approved:true;provider:'elevenlabs';voiceId:string};
export function validateManifest(value:unknown):Record<string,Clip>;
export function createBrowserPlayer(options:{nativeSpeak?:(text:string,volume:number)=>Promise<unknown>;nativeStop?:()=>Promise<unknown>;getPreferences:()=>unknown;onStatus?:(message:string)=>void}):{
 play(event:Announcement,signal:AbortSignal):Promise<boolean>;unlock():Promise<boolean>;stop():void;dispose():void;
};

export function legacyLillySupplement(id:string,text:string):string;
