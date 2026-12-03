// This controller does not load expo-speech during route/module initialization.
export type SpeechAPI={
 stop:()=>Promise<unknown>;
 speak:(text:string,options:{language:string;rate:number;volume:number;onDone:()=>void;onStopped:()=>void;onError:()=>void})=>void;
};
export type SpeechControllerOptions={hasNativeSpeech:()=>boolean;loadSpeech:()=>SpeechAPI;getAppState:()=>string|null;timeoutMs?:number};
export class SpeechBuildRequiredError extends Error{
 readonly code='DRIVE_SPEECH_REBUILD_REQUIRED';
 constructor(){super('Voice announcements require a rebuilt Drive development app. ExpoSpeech is not available in the installed app.');this.name='SpeechBuildRequiredError';}
}
export function createOptionalSpeechController(options:SpeechControllerOptions){
 let loaded:SpeechAPI|null=null,finishActive:(()=>void)|null=null;
 function resolveSpeech(){
  try{
   if(!options.hasNativeSpeech()){loaded=null;return null;}
   if(!loaded)loaded=options.loadSpeech();
   if(typeof loaded?.stop!=='function'||typeof loaded?.speak!=='function'){loaded=null;return null;}
   return loaded;
  }catch{loaded=null;return null;}
 }
 async function stop(){
  const speech=resolveSpeech();
  try{if(speech)await speech.stop();}finally{finishActive?.();}
 }
 async function speak(text:string,volume:number){
  if(options.getAppState()!=='active')throw Error('Voice announcements are paused while Drive is in the background.');
  if(typeof text!=='string'||!text.trim()||text.length>350||!Number.isFinite(volume)||volume<0||volume>1)throw Error('Invalid Drive voice announcement.');
  const speech=resolveSpeech();if(!speech)throw new SpeechBuildRequiredError();
  await stop();
  if(options.getAppState()!=='active')throw Error('Voice announcements are paused while Drive is in the background.');
  return new Promise<void>((resolve,reject)=>{
   let finished=false;
   const finish=(error?:Error)=>{if(finished)return;finished=true;clearTimeout(timer);if(finishActive===stopped)finishActive=null;error?reject(error):resolve();};
   const stopped=()=>finish();
   const timer=setTimeout(()=>{void Promise.resolve().then(()=>speech.stop()).catch(()=>undefined);finish(Error('Announcement speech timed out.'));},options.timeoutMs??24000);
   finishActive=stopped;
   try{speech.speak(text,{language:'en-NG',rate:0.98,volume,onDone:()=>finish(),onStopped:stopped,onError:()=>finish(Error('Device speech was unavailable.'))});}catch(error){finish(error instanceof Error?error:Error('Device speech was unavailable.'));}
  });
 }
 return{stop,speak,isAvailable:()=>{try{return options.hasNativeSpeech();}catch{return false;}}};
}
