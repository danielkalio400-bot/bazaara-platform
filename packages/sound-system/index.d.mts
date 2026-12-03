export type SoundPreferences={mode:'default'|'custom'|'vibrate'|'silent';volume:number;quiet:boolean;schedule:{start:string;end:string}|null;apps:Record<string,boolean>;categories:Record<string,boolean>;chats:Record<string,boolean>;custom:Record<string,string>};
export type SoundOptions={chatId?:string;now?:Date;backgroundSync?:boolean;preferences?:Partial<SoundPreferences>};
export const CUES:Readonly<Record<string,Record<string,number[]>>>;
export function normalizePreferences(raw?:Partial<SoundPreferences>):SoundPreferences;
export function getSoundPreferences():SoundPreferences;
export function setSoundPreferences(value:Partial<SoundPreferences>):SoundPreferences;
export function cueAllowed(app:string,category:string,prefs:SoundPreferences,options?:SoundOptions):boolean;
export function enableSound():Promise<boolean>;
export function playCue(app:string,category:string,options?:SoundOptions):Promise<boolean>;

// Product identifiers are open strings in the sound runtime.
export type SoundApp=string;
