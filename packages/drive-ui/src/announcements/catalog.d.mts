export type Script = {text:string;title:string;cue:string;priority:number;category:string};
export type AudioPreferences = {voice:boolean;sounds:boolean;volume:number};
export const CATALOG: Readonly<Record<string,Script>>;
export const DEFAULT_PREFERENCES: Readonly<AudioPreferences>;
export function normalizePreferences(raw:unknown):AudioPreferences;
export const CUE_NOTES: Readonly<Record<string,number[]>>;
