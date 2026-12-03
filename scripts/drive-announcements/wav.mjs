export function pcmToWav(pcm,{sampleRate=24000,channels=1}={}){
 const data=Buffer.from(pcm);if(data.length%2)throw Error('PCM must contain complete 16-bit samples.');
 const header=Buffer.alloc(44);header.write('RIFF',0);header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(channels,22);header.writeUInt32LE(sampleRate,24);header.writeUInt32LE(sampleRate*channels*2,28);header.writeUInt16LE(channels*2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40);return Buffer.concat([header,data]);
}
export function synthesizeCue(notes,{sampleRate=24000,volume=.24}={}){
 const step=.115,tail=.33,length=Math.ceil((Math.max(0,notes.length-1)*step+tail)*sampleRate),pcm=Buffer.alloc(length*2);
 for(let sample=0;sample<length;sample++){
  const t=sample/sampleRate;let value=0;
  for(let i=0;i<notes.length;i++){
   const dt=t-i*step;if(dt<0||dt>tail)continue;
   const envelope=Math.min(1,dt/.012)*Math.exp(-dt*14)*Math.min(1,(tail-dt)/.035);
   value+=Math.sin(2*Math.PI*notes[i]*dt)*envelope*volume;
  }
  pcm.writeInt16LE(Math.round(Math.max(-1,Math.min(1,value))*.92*32767),sample*2);
 }
 return pcmToWav(pcm,{sampleRate});
}
export function validateWav(bytes){
 if(bytes.length<46||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE'||bytes.toString('ascii',12,16)!=='fmt '||bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(22)!==1||bytes.readUInt32LE(24)!==24000||bytes.readUInt16LE(34)!==16||bytes.toString('ascii',36,40)!=='data'||bytes.readUInt32LE(40)!==bytes.length-44)throw Error('Expected a 24 kHz mono 16-bit PCM WAV recording.');
 return (bytes.length-44)/(24000*2);
}
