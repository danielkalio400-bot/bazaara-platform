export function seasonalWavDuration(bytes: Uint8Array): number {
 const b=Buffer.from(bytes);
 if(b.length<44||b.length>2097152||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE'||b.readUInt32LE(4)+8!==b.length)throw Error('Upload a complete PCM WAV up to 2 MB.');
 let rate=0,data=0,format=false;
 for(let offset=12;offset+8<=b.length;){
  const kind=b.toString('ascii',offset,offset+4),size=b.readUInt32LE(offset+4),start=offset+8;
  if(start+size>b.length)throw Error('Truncated WAV chunk.');
  if(kind==='fmt '){
   if(format||size<16)throw Error('Invalid WAV format.');
   const channels=b.readUInt16LE(start+2),samples=b.readUInt32LE(start+4);rate=b.readUInt32LE(start+8);
   if(b.readUInt16LE(start)!==1||![1,2].includes(channels)||samples<8000||samples>48000||b.readUInt16LE(start+14)!==16||rate!==samples*channels*2||b.readUInt16LE(start+12)!==channels*2)throw Error('Use 16-bit PCM WAV, mono/stereo, 8–48 kHz.');
   format=true;
  }
  if(kind==='data'){if(data||!size)throw Error('Invalid WAV data.');data=size;}
  offset=start+size+(size%2);
 }
 const duration=data/rate;
 if(!format||!data||!Number.isFinite(duration)||duration<.2||duration>15)throw Error('Recordings must be 0.2–15 seconds.');
 return duration;
}

export type SeasonalPlaybackPolicy={usage:'GREETING'|'NOTIFICATION'|'PREVIEW'|'OPENING'|'GAME';scary:boolean;nightOnly:boolean;startHour?:number;endHour?:number};
export function validateAudioPlaybackPolicy(policy:SeasonalPlaybackPolicy,event:string,kind:string){
 if(kind==='GREETING'&&policy.usage!=='GREETING')throw Error('Spoken greetings must use the greeting context.');
 if(kind==='EFFECT'&&policy.usage==='GREETING')throw Error('Effects cannot be classified as spoken greetings.');
 if(policy.scary&&(event!=='halloween'||kind!=='EFFECT'||policy.usage!=='PREVIEW'||!policy.nightOnly))throw Error('Startling effects are Halloween night previews only, never automatic notifications.');
 const {startHour:start,endHour:end}=policy;
 if(policy.nightOnly&&(!Number.isInteger(start)||!Number.isInteger(end)||start! < 0||start! > 23||end! < 0||end! > 23||start===end))throw Error('Explicitly approve two different local night-window hours.');
 if(!policy.nightOnly&&(start!==undefined||end!==undefined))throw Error('Night hours require a night-only policy.');return policy;
}
export function withinAudioWindow(policy:SeasonalPlaybackPolicy|null|undefined,hour:number){
 if(!Number.isInteger(hour)||hour<0||hour>23)return false;if(!policy?.nightOnly)return true;
 const {startHour:start,endHour:end}=policy;if(!Number.isInteger(start)||!Number.isInteger(end)||start===end)return false;
 return start! < end! ? hour>=start!&&hour<end! : hour>=start!||hour<end!;
}
