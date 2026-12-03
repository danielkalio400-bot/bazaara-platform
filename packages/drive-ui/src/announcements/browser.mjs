import { CATALOG, normalizePreferences } from './catalog.mjs';
import {createRecordingCache} from './recording-cache.mjs';
import {seasonalRecordingBlob} from './seasonal.mjs';

const legacyTripStart='Your trip has started. Enjoy your ride with Bazaara.';
export function legacyLillySupplement(id,text){return id==='rider.trip_started'&&text===legacyTripStart&&CATALOG[id].text.startsWith(text+' ')?CATALOG[id].text.slice(text.length).trim():'';}
const abortError = () => new DOMException('Audio stopped.', 'AbortError');
export function validateManifest(value) {
  const clips = {};
  if (value?.version !== 1 || !value.clips || typeof value.clips !== 'object') return clips;
  for (const [id, clip] of Object.entries(value.clips)) {
    if (Object.hasOwn(CATALOG,id) && clip?.provider==='elevenlabs' && /^[A-Za-z0-9_-]{10,80}$/.test(clip.voiceId??'') && clip?.approved === true && (clip.text === CATALOG[id].text || Boolean(legacyLillySupplement(id,clip.text))) &&
        /^[a-z0-9._-]+\.wav$/.test(clip.file) && !clip.file.includes('..') && /^[a-f0-9]{64}$/.test(clip.sha256)) clips[id] = clip;
  }
  return clips;
}

// A single, reused media element also works in the trusted mobile WebView.
export function createBrowserPlayer({ nativeSpeak, nativeStop, getPreferences, onStatus = () => {} } = {}) {
  const audio = typeof Audio !== 'undefined' ? new Audio() : null;
  if (audio) { audio.preload = 'auto'; audio.setAttribute('playsinline', ''); }
  let currentSpeech = null, disposed = false;
  const recordings=createRecordingCache();let accepted={},manifestPending=null,manifestLoadedAt=0;
  async function manifest(){
   if(manifestLoadedAt&&Date.now()-manifestLoadedAt<300000)return accepted;if(manifestPending)return manifestPending;
   manifestPending=fetch('/drive-audio/manifest.json',{cache:'no-cache',signal:AbortSignal.timeout(2500)}).then(async r=>{if(!r.ok)throw Error('Audio manifest unavailable');accepted=validateManifest(await r.json());manifestLoadedAt=Date.now();return accepted;}).catch(()=>accepted).finally(()=>{manifestPending=null;});return manifestPending;
  }
  void manifest();

  function stop() {
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    if (currentSpeech && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    if (currentSpeech && nativeStop) void nativeStop().catch(() => {});
    currentSpeech = null;
  }
  function audioFile(src, volume, signal) {
    return new Promise((resolve, reject) => {
      if (!audio || disposed) return reject(new Error('Audio playback is unavailable.'));
      if (signal.aborted) return reject(abortError());
      let settled = false;
      const finish = error => {
        if (settled) return; settled = true; clearTimeout(timeout);
        audio.onended = null; audio.onerror = null; signal.removeEventListener('abort', cancel);
        if (error) { audio.pause(); reject(error); } else resolve(true);
      };
      const cancel = () => finish(abortError());
      const timeout = setTimeout(() => finish(new Error('Audio playback timed out.')), 20000);
      audio.onended = () => finish(); audio.onerror = () => finish(new Error('Recording unavailable.'));
      signal.addEventListener('abort', cancel, { once: true });
      audio.volume = volume; audio.src = src;
      try { Promise.resolve(audio.play()).catch(finish); } catch (error) { finish(error); }
    });
  }
  function deviceSpeech(text, volume, signal) {
    if (signal.aborted) return Promise.reject(abortError());
    if (nativeSpeak) return new Promise((resolve, reject) => {
      let finished = false;
      const done = error => { if (finished) return; finished = true; clearTimeout(timeout); signal.removeEventListener('abort', cancel); currentSpeech = null; error ? reject(error) : resolve(true); };
      const cancel = () => { Promise.resolve(nativeStop?.()).catch(() => {}).finally(() => done(abortError())); };
      const timeout = setTimeout(() => { Promise.resolve(nativeStop?.()).catch(() => {}).finally(() => done(new Error('Phone speech timed out.'))); }, 25000);
      currentSpeech = text; signal.addEventListener('abort', cancel, { once: true });
      Promise.resolve(nativeSpeak(text, volume)).then(() => done(), done);
    });
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return Promise.reject(new Error('Speech is unavailable on this device.'));
    return new Promise((resolve, reject) => {
      let finished = false;
      const utterance = new SpeechSynthesisUtterance(text);
      const done = error => { if (finished) return; finished = true; clearTimeout(timeout); signal.removeEventListener('abort', cancel); currentSpeech = null; error ? reject(error) : resolve(true); };
      const cancel = () => { speechSynthesis.cancel(); done(abortError()); };
      const timeout = setTimeout(() => { speechSynthesis.cancel(); done(new Error('Speech playback timed out.')); }, 25000);
      utterance.lang = 'en-NG'; utterance.volume = volume; utterance.rate = 0.98;
      const voices = speechSynthesis.getVoices();
      utterance.voice = voices.find(v => v.lang.toLowerCase() === 'en-ng') ?? voices.find(v => v.lang.toLowerCase().startsWith('en')) ?? null;
      utterance.onend = () => done(); utterance.onerror = () => done(new Error('Speech playback was unavailable.'));
      currentSpeech = utterance; signal.addEventListener('abort', cancel, { once: true });
      try { speechSynthesis.speak(utterance); } catch (error) { done(error); }
    });
  }
  async function play(event, signal) {
    const prefs = normalizePreferences(getPreferences());
    if (disposed || signal.aborted || prefs.volume === 0 || !prefs.sounds && !prefs.voice) return false;
    if(event.recording){
      if(event.recording.kind==='GREETING'?!prefs.voice:!prefs.sounds)return false;
      const blob=await seasonalRecordingBlob(event.recording);
      if(disposed||signal.aborted||event.valid&&!event.valid())return false;
      const url=URL.createObjectURL(blob);
      try{return await audioFile(url,prefs.volume,signal);}finally{URL.revokeObjectURL(url);}
    }
    let played = false;
    if (prefs.sounds && event.cue && !event.navigation) {
      try { played = await audioFile(`/drive-audio/cues/${event.cue}.wav`, prefs.volume, signal); }
      catch (error) { if (signal.aborted) throw error; }
    }
    if (signal.aborted || event.valid && !event.valid()) return played;
    if (prefs.voice && event.text) {
      const clips = await manifest();
      if (signal.aborted || event.valid && !event.valid()) return played;
      const clip = clips[event.id];
      if (clip && !event.navigation) {
        try {const blob=await recordings.load(`/drive-audio/${clip.file}`,clip.sha256,signal);if(disposed||signal.aborted||event.valid&&!event.valid())return played;const url=URL.createObjectURL(blob);try{onStatus('');const spoken=await audioFile(url,prefs.volume,signal),supplement=legacyLillySupplement(event.id,clip.text);if(supplement&&!signal.aborted&&(!event.valid||event.valid())){onStatus('Lilly recording played. The seat-belt reminder uses your device voice until its Lilly recording is approved.');try{await deviceSpeech(supplement,prefs.volume,signal);}catch(error){if(signal.aborted)throw error;onStatus('Read the seat-belt reminder in the announcement. Its Lilly recording is awaiting approval.');}}return spoken;}finally{URL.revokeObjectURL(url);}}
        catch (error) { if (signal.aborted) throw error; }
      }
      onStatus('Lilly recording unavailable. Using your device voice.');
      await deviceSpeech(event.text, prefs.volume, signal); played = true;
    }
    return played;
  }
  async function unlock() {
    if (nativeSpeak) return true;
    if (!audio) return false;
    // Called directly from a tap/key event, before any awaited network activity.
    try { audio.src = '/drive-audio/cues/silence.wav'; audio.volume = 0; await audio.play(); audio.pause(); return true; }
    catch { return false; }
  }
  return { play, stop, unlock, dispose() { disposed = true; stop(); recordings.clear(); } };
}
