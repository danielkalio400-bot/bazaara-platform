export type FocusMode='none'|'duck'|'interrupt';
export function createAudioFocus():{readonly mode:FocusMode;acquire:(id:string,reason:'guidance'|'assistant'|'message'|'call'|'safety')=>()=>void;subscribe:(listener:(mode:FocusMode)=>void)=>()=>void;clear:()=>void};
