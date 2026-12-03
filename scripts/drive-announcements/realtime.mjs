import {pcmToWav} from './wav.mjs';
export const DEFAULT_MODEL='gpt-realtime-2.1-mini';
export function normalizeTranscript(value){
 return String(value).normalize('NFKC').toLowerCase().replace(/\b5\b/g,'five').replace(/\b7\b/g,'seven').replace(/[^\p{L}\p{N}\s]/gu,'').replace(/\s+/g,' ').trim();
}
export function transcriptMatches(expected,actual){return Boolean(actual)&&normalizeTranscript(expected)===normalizeTranscript(actual);}
export function sessionConfiguration({voice='marin',model=DEFAULT_MODEL}={}){
 return {type:'session.update',session:{type:'realtime',model,output_modalities:['audio'],audio:{input:{turn_detection:null},output:{format:{type:'audio/pcm',rate:24000},voice}},instructions:'Read the provided announcement exactly. Speak in a warm, calm, clear, professional English voice at a natural pace. Never add commentary or change the wording.'}};
}
export function announcementRequest(text,{pronunciation='bah-ZAA-rah'}={}){
 return {type:'response.create',response:{conversation:'none',output_modalities:['audio'],input:[],instructions:`Read this announcement verbatim, with no introduction or extra words. Pronounce Bazaara as ${pronunciation}.\n\n${text}`}};
}
export function generateRecording({WebSocket,key,text,voice='marin',model=DEFAULT_MODEL,pronunciation='bah-ZAA-rah',timeoutMs=60000}){
 return new Promise((resolve,reject)=>{
  const chunks=[];let length=0,transcript='',finished=false,requested=false;
  const socket=new WebSocket('wss://api.openai.com/v1/realtime?model='+encodeURIComponent(model),{headers:{Authorization:'Bearer '+key}});
  const timer=setTimeout(()=>finish(new Error('OpenAI voice generation timed out. No recording was published.')),timeoutMs);
  function finish(error,result){if(finished)return;finished=true;clearTimeout(timer);try{socket.close();}catch{}error?reject(error):resolve(result);}
  socket.on('open',()=>socket.send(JSON.stringify(sessionConfiguration({voice,model}))));
  socket.on('error',()=>finish(new Error('Could not connect to OpenAI voice generation. Check the API key, network access and account billing.')));
  socket.on('close',()=>{if(!finished)finish(new Error('OpenAI closed the connection before completing the announcement.'));});
  socket.on('message',data=>{
   if(finished)return;
   let event;try{event=JSON.parse(String(data));}catch{return finish(new Error('Invalid response from the voice provider.'));}
   if(event.type==='error')return finish(new Error('OpenAI rejected voice generation. Check model access, API key and billing.'));
   if(event.type==='session.updated'&&!requested){requested=true;socket.send(JSON.stringify(announcementRequest(text,{pronunciation})));}
   if(event.type==='response.output_audio.delta'){
    const chunk=Buffer.from(event.delta||'','base64');length+=chunk.length;if(length>8*1024*1024)return finish(new Error('Generated audio exceeded the announcement size limit.'));chunks.push(chunk);
   }
   if(event.type==='response.output_audio_transcript.delta')transcript+=event.delta||'';
   if(event.type==='response.output_audio_transcript.done'&&event.transcript)transcript=event.transcript;
   if(event.type==='response.done'){
    if(event.response?.status!=='completed'||!length)return finish(new Error('The provider did not complete an audio recording.'));
    if(!transcript)transcript=(event.response.output??[]).flatMap(item=>item.content??[]).map(content=>content.transcript??'').join(' ').trim();
    try{finish(null,{wav:pcmToWav(Buffer.concat(chunks)),transcript,matches:transcriptMatches(text,transcript)});}catch(error){finish(error);}
   }
  });
 });
}
