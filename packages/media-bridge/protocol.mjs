/** Only playback metadata and bounded controls cross the Auto/BTune boundary. */
export const MEDIA_CHANNEL='bazaara-auto-btune-v1';
export const validNonce=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
export function mediaOrigin(value){
 try{const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))return '';return u.origin;}catch{return '';}
}
export function validCommand(value){
 if(!value||!['play','pause','next','previous','seek','volume','state','disconnect','shuffle','repeat','focus'].includes(value.action))return false;
 if(value.action==='shuffle')return typeof value.value==='boolean';
 if(value.action==='repeat')return ['off','all','one'].includes(value.value);
 if(value.action==='focus')return ['none','duck','interrupt'].includes(value.value);
 if(value.action==='seek')return Number.isFinite(value.value)&&value.value>=0&&value.value<=86400;
 if(value.action==='volume')return Number.isFinite(value.value)&&value.value>=0&&value.value<=1;
 return value.value===undefined;
}
export function mediaState(value){
 if(!value||typeof value.id!=='string'||value.id.length>160||typeof value.title!=='string'||value.title.length>300||typeof value.artist!=='string'||value.artist.length>300||typeof value.playing!=='boolean'||!Number.isFinite(value.elapsed)||value.elapsed<0||!Number.isFinite(value.duration)||value.duration<0||value.duration>86400||value.elapsed>value.duration||!Number.isFinite(value.volume)||value.volume<0||value.volume>1)return null;
 return {id:value.id,title:value.title,artist:value.artist,playing:value.playing,elapsed:value.elapsed,duration:value.duration,volume:value.volume,shuffle:value.shuffle===true,repeat:['off','all','one'].includes(value.repeat)?value.repeat:'off'};
}
