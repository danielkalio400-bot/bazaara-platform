export const MEDIA_CHANNEL:string;
export type MediaState={id:string;title:string;artist:string;playing:boolean;elapsed:number;duration:number;volume:number;shuffle?:boolean;repeat?:'off'|'all'|'one'};
export type MediaAction='play'|'pause'|'next'|'previous'|'seek'|'volume'|'state'|'disconnect'|'shuffle'|'repeat'|'focus';
export type MediaValue=number|boolean|'off'|'all'|'one'|'none'|'duck'|'interrupt';
export function validNonce(value:unknown):boolean;
export function mediaOrigin(value:unknown):string;
export function validCommand(value:unknown):boolean;
export function mediaState(value:unknown):MediaState|null;
