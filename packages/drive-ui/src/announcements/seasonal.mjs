export function normalizeSeasonalAudio(raw){return {voice:raw?.voice===true,effects:raw?.effects===true,scary:raw?.effects===true&&raw?.scary===true};}
export function seasonalPublicationFresh(value,now=Date.now()){const checked=Date.parse(value?.checkedAt??'');return Number.isFinite(checked)&&now-checked<=15000&&checked<=now+5000;}
export function seasonalRecordingAllowed(recording,p,hour){
 if(!Number.isInteger(hour)||hour<0||hour>23)return false;const policy=recording?.playbackPolicy;
 if(policy){if(policy.scary||!['GREETING','NOTIFICATION'].includes(policy.usage))return false;if(policy.nightOnly){const start=policy.startHour,end=policy.endHour;if(!Number.isInteger(start)||!Number.isInteger(end)||start===end||start<0||start>23||end<0||end>23)return false;if(!(start<end?hour>=start&&hour<end:hour>=start||hour<end))return false;}}
 if(recording?.kind==='GREETING')return p.voice===true&&(!policy||policy.usage==='GREETING');if(recording?.kind!=='EFFECT'||!p.effects)return false;
 return recording.event!=='halloween'||Boolean(policy&&policy.usage==='NOTIFICATION'&&!policy.scary);
}
export async function seasonalRecordingBlob(recording){
 if(!recording||typeof recording.data!=='string'||recording.data.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(recording.data)||recording.data.length%4||!/^[a-f0-9]{64}$/.test(recording.sha256))throw Error('Invalid seasonal recording.');
 const bytes=Uint8Array.from(atob(recording.data),c=>c.charCodeAt(0));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(digest!==recording.sha256)throw Error('Seasonal recording integrity check failed.');
 if(bytes.length<44||String.fromCharCode(...bytes.slice(0,4))!=='RIFF'||String.fromCharCode(...bytes.slice(8,12))!=='WAVE')throw Error('Invalid seasonal recording format.');
 return new Blob([bytes],{type:'audio/wav'});
}
