export const DEFAULT_VOICE_ID='pFZP5JQG7iQjIQuC4Bku'; // Existing approved Drive Lilly recordings.
export const DEFAULT_MODEL='eleven_multilingual_v2';
export const VOICE_SETTINGS=Object.freeze({stability:0.65,similarity_boost:0.75,style:0,speed:0.96,use_speaker_boost:true});
const ORIGIN='https://api.elevenlabs.io';
export function validateSelection(voiceId,model=DEFAULT_MODEL){
 if(!/^[a-zA-Z0-9_-]{10,80}$/.test(voiceId||''))throw Error('Choose a valid ElevenLabs voice ID.');
 if(!['eleven_multilingual_v2','eleven_flash_v2_5'].includes(model))throw Error('Use eleven_multilingual_v2 or eleven_flash_v2_5.');
}
function headers(key){
 if(typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))throw Error('ELEVENLABS_API_KEY is missing or invalid. No generation request was sent.');
 return{'xi-api-key':key.trim()};
}
class ElevenLabsRequestError extends Error {
 constructor(message,{status,code,operation}){super(message);this.name='ElevenLabsRequestError';this.httpStatus=status;this.providerCode=code;this.operation=operation;}
}
function safeErrorText(value,key){
 if(typeof value!=='string')return '';
 let text=value;
 for(const secret of [key,key?.trim(),key?encodeURIComponent(key.trim()):''])if(secret)text=text.split(secret).join('[redacted]');
 return text.replace(/\bsk_[A-Za-z0-9_-]+/g,'[redacted]')
  .replace(/\b[0-9a-f]{32,}\b/gi,'[redacted]')
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[email]')
  .replace(/https?:\/\/[^\s<>]+/gi,'[url]')
  .replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ')
  .replace(/\s+/g,' ').trim().slice(0,360);
}
const HINTS=Object.freeze({
 invalid_api_key:'Copy the complete API key again from ElevenLabs API Keys.',
 missing_api_key:'Supply your ElevenLabs API key through the local prompt.',
 invalid_authorization_header:'Check the API key copied into the local prompt.',
 voice_not_found:'Choose a voice accessible in your ElevenLabs account. Use -ListVoices to list accessible IDs.',
 voice_access_denied:'This account cannot access the selected voice. Use -ListVoices to choose an accessible voice.',
 insufficient_permissions:'Enable Text to Speech and Voices read access for this API key.',
 forbidden:'Check the API-key permissions and voice access in your ElevenLabs account.',
 quota_exceeded:'Check your ElevenLabs account credits before another generation request.',
 insufficient_credits:'Check your ElevenLabs account credits before another generation request.',
 subscription_required:'The selected feature requires an eligible ElevenLabs subscription.',
 feature_not_available:'The selected feature is not available to this ElevenLabs account.',
 model_access_denied:'Check which speech models your ElevenLabs account can use.',
 model_not_found:'Choose a speech model available to your ElevenLabs account.',
 max_character_limit_exceeded:'Check the per-request character limit reported for your account.',
});
async function responseError(response,{key,operation}){
 let body;try{body=JSON.parse((await boundedBytes(response,8192)).toString('utf8'));}catch{/* Non-JSON and oversized error bodies are not printed. */}
 const raw=body?.detail??body?.error??body;
 const detail=Array.isArray(raw)?raw[0]:raw;
 const candidate=detail&&typeof detail==='object'?(detail.code??detail.status??detail.type):undefined;
 const code=typeof candidate==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(candidate)&&!candidate.startsWith('sk_')&&safeErrorText(candidate,key)===candidate?candidate:'unknown';
 const reason=safeErrorText(typeof detail==='string'?detail:detail?.message??detail?.msg,key);
 const status=response.status;
 const hint=HINTS[code]||(status===401?'Check the complete API key in your ElevenLabs account.':status===403?'Check API-key permissions and voice access.':status===402||status===429?'Check available credits and account limits.':status===404?'Check access to the selected voice and model.':'The provider rejected this request; use the reported code and message to identify the cause.');
 return new ElevenLabsRequestError('ElevenLabs HTTP '+status+' ['+operation+'; '+code+']'+(reason?': '+reason:'.')+' '+hint+' No automatic retry was made.',{status,code,operation});
}
async function request(route,{key,fetchImpl=fetch,timeoutMs=60000,...options}={}){
 const auth=headers(key);
 const operation=route.startsWith('/v1/voices/')?'voice lookup':route.startsWith('/v2/voices?')?'voice listing':route.startsWith('/v1/text-to-speech/')?'speech generation':'API request';
 try{
  const response=await fetchImpl(ORIGIN+route,{...options,redirect:'error',headers:{...auth,...options.headers},signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok)throw await responseError(response,{key,operation});
  return response;
 }catch(error){
  if(error instanceof ElevenLabsRequestError)throw error;
  throw Error('ElevenLabs request did not finish. Check your connection and account history before retrying; this tool does not automatically retry paid requests.');
 }
}
async function boundedBytes(response,limit){
 if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel?.().catch(()=>{});throw Error('ElevenLabs returned more audio or metadata than expected.');}
 if(!response.body?.getReader)throw Error('ElevenLabs returned an empty response.');
 const reader=response.body.getReader(),chunks=[];let count=0,overLimit=false;
 try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>limit){overLimit=true;await reader.cancel();throw Error('Response too large.');}chunks.push(Buffer.from(value));}}
 catch{throw Error(overLimit?'ElevenLabs returned more audio or metadata than expected.':'ElevenLabs response was interrupted. No automatic retry was made.');}
 finally{reader.releaseLock();}
 return Buffer.concat(chunks,count);
}
async function jsonResponse(response){try{return JSON.parse((await boundedBytes(response,2*1024*1024)).toString('utf8'));}catch{throw Error('ElevenLabs returned invalid voice metadata.');}}
const safeLabel=value=>String(value||'').replace(/[\x00-\x1f\x7f]/g,'').slice(0,160);
export async function getVoice({voiceId=DEFAULT_VOICE_ID,...options}={}){
 validateSelection(voiceId);
 const data=await jsonResponse(await request('/v1/voices/'+encodeURIComponent(voiceId),{...options,method:'GET'}));
 if(data.voice_id!==voiceId)throw Error('ElevenLabs returned different voice metadata.');
 return{voiceId,name:safeLabel(data.name)||voiceId};
}
export async function diagnoseVoice({voiceId=DEFAULT_VOICE_ID,model=DEFAULT_MODEL,...options}={}){
 validateSelection(voiceId,model);
 const voice=await getVoice({voiceId,...options});
 return{...voice,model,voiceLookup:'passed',speechGenerationTested:false,paidGenerationRequests:0,message:'Voice metadata was returned for this request. Speech authentication, model entitlement, audio settings and credit sufficiency have not been tested.'};
}
export async function listVoices(options={}){
 const voices=[],tokens=new Set();let token;
 for(let page=0;page<5;page++){
  const query=new URLSearchParams({page_size:'100',sort:'name',sort_direction:'asc'});if(token)query.set('next_page_token',token);
  const data=await jsonResponse(await request('/v2/voices?'+query,{...options,method:'GET'}));
  if(!Array.isArray(data.voices))throw Error('ElevenLabs returned invalid voice metadata.');
  for(const value of data.voices)if(/^[a-zA-Z0-9_-]{10,80}$/.test(value.voice_id))voices.push({voiceId:value.voice_id,name:safeLabel(value.name),accent:safeLabel(value.labels?.accent)});
  if(!data.has_more)return voices;
  if(typeof data.next_page_token!=='string'||tokens.has(data.next_page_token))throw Error('ElevenLabs voice pagination did not advance.');
  token=data.next_page_token;tokens.add(token);
 }
 return voices;
}
export function validatePCM(pcm){
 if(pcm.length%2||pcm.length<9600||pcm.length>888000)throw Error('ElevenLabs audio must be 0.2 to 18.5 seconds of 24 kHz, mono, 16-bit PCM.');
 if(['RIFF','OggS'].includes(pcm.toString('ascii',0,4))||pcm.toString('ascii',0,3)==='ID3')throw Error('ElevenLabs returned an unexpected audio encoding.');
 let peak=0,energy=0;
 for(let i=0;i<pcm.length;i+=2){const sample=pcm.readInt16LE(i);peak=Math.max(peak,Math.abs(sample));energy+=sample*sample;}
 if(peak<64||Math.sqrt(energy/(pcm.length/2))<32)throw Error('ElevenLabs returned silent or nearly silent audio.');
 return pcm.length/48000;
}
export async function generatePCM({key,voiceId=DEFAULT_VOICE_ID,model=DEFAULT_MODEL,text,fetchImpl=fetch,timeoutMs=60000}={}){
 validateSelection(voiceId,model);
 if(typeof text!=='string'||!text.trim()||text.length>350||/[\x00-\x08\x0b-\x1f]/.test(text))throw Error('Choose an approved Drive announcement of 1 to 350 characters.');
 const response=await request('/v1/text-to-speech/'+encodeURIComponent(voiceId)+'?output_format=pcm_24000',{key,fetchImpl,timeoutMs,method:'POST',headers:{'content-type':'application/json',accept:'audio/pcm'},body:JSON.stringify({text,model_id:model,voice_settings:VOICE_SETTINGS})});
 const type=(response.headers.get('content-type')||'').toLowerCase().split(';')[0];
 if(!['audio/pcm','audio/x-pcm','audio/raw','application/octet-stream'].includes(type))throw Error('ElevenLabs returned an unexpected audio encoding.');
 const pcm=await boundedBytes(response,888000);validatePCM(pcm);return pcm;
}
