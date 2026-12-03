'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type RecognitionResult = { readonly 0?: { transcript?: string }; readonly isFinal?: boolean };
type RecognitionEvent = { readonly results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechBrowser = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
type RecognitionSession = {
  recognition: Recognition;
  transcript: string;
  error: boolean;
  stopping: boolean;
  corrected: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};
type SpeechOptions = {
  language: string;
  onSubmit: (transcript: string) => void;
  onNotice?: (message: string) => void;
  /** Browser speech playback rate, if the caller provides a setting. */
  rate?: number;
};
type MicrophonePermission = PermissionState | 'unknown';

const DEFAULT_LOCALES: Record<string, string> = {
  en: 'en-US', fr: 'fr-FR', es: 'es-ES', de: 'de-DE', pt: 'pt-BR', ar: 'ar-SA',
  hi: 'hi-IN', yo: 'yo-NG', ig: 'ig-NG', ha: 'ha-NG',
};

/** Prefer the user's regional browser locale when selecting a base language. */
export function resolveSpeechLanguage(preference: string, browserLanguages: readonly string[] = []): string {
  const canonical = (tag: string) => {
    try { return Intl.getCanonicalLocales(tag)[0] || ''; } catch { return ''; }
  };
  const browser = browserLanguages.map(canonical).filter(Boolean);
  const selected = preference === 'auto' ? (browser[0] || 'en-US') : canonical(preference);
  if (!selected) return browser[0] || 'en-US';
  if (selected.includes('-')) return selected;
  return browser.find(tag => tag.toLowerCase().startsWith(`${selected.toLowerCase()}-`))
    || DEFAULT_LOCALES[selected] || selected;
}

function browserLanguages(): string[] {
  if (typeof navigator === 'undefined') return [];
  return Array.from(navigator.languages || []).concat(navigator.language || '').filter(Boolean);
}

function recognitionError(code?: string): string {
  switch (code) {
    case 'not-allowed': return 'Microphone access was denied. Allow microphone access for this site in your browser, then try again.';
    case 'service-not-allowed': return 'This browser or device has disabled speech recognition. Check its speech settings or type your search.';
    case 'no-speech': return 'No speech was detected. Check your microphone, move closer and try again.';
    case 'audio-capture': return 'Your microphone is unavailable. Check that it is connected and another app is not using it.';
    case 'network': return 'The browser could not reach its speech recognition service. Check your connection and try again.';
    case 'language-not-supported': return 'The browser does not support this speech language. Choose another voice input language in Settings.';
    case 'aborted': return 'Voice search was interrupted. Choose Listen again to retry.';
    default: return 'Speech recognition stopped unexpectedly. Try again or type your search.';
  }
}

function detachRecognition(session: RecognitionSession) {
  if (session.timer) clearTimeout(session.timer);
  session.timer = null;
  session.recognition.onstart = null;
  session.recognition.onresult = null;
  session.recognition.onerror = null;
  session.recognition.onend = null;
}

export default function useSearchSpeech(options: SpeechOptions) {
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [language, setLanguage] = useState(() => resolveSpeechLanguage(options.language));
  const [recognitionSupported, setRecognitionSupported] = useState(false);
  const [synthesisSupported, setSynthesisSupported] = useState(false);
  const [microphonePermission, setMicrophonePermission] = useState<MicrophonePermission>('unknown');
  const [speaking, setSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState('');
  const latest = useRef(options);
  latest.current = options;
  const mounted = useRef(false);
  const recognition = useRef<RecognitionSession | null>(null);
  const transcript = useRef('');
  const permission = useRef<MicrophonePermission>('unknown');
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const voices = useRef<SpeechSynthesisVoice[]>([]);

  const disposeRecognition = useCallback(() => {
    const session = recognition.current;
    recognition.current = null;
    if (!session) return;
    detachRecognition(session);
    try { session.recognition.abort(); } catch { /* It may already have ended. */ }
  }, []);

  const finishRecognition = useCallback((session: RecognitionSession, error?: string) => {
    if (!mounted.current || recognition.current !== session) return;
    detachRecognition(session);
    recognition.current = null;
    setVoiceStarting(false);
    setVoiceListening(false);
    if (error) setVoiceError(error);
    else if (!session.error && !session.transcript) setVoiceError(recognitionError('no-speech'));
  }, []);

  const stopSpeaking = useCallback(() => {
    const current = utterance.current;
    utterance.current = null;
    if (current) {
      current.onstart = null;
      current.onend = null;
      current.onerror = null;
      try { window.speechSynthesis.cancel(); } catch { /* Browser playback may be gone. */ }
    }
    if (mounted.current) setSpeaking(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    const browser = window as SpeechBrowser;
    setRecognitionSupported(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    const hasSynthesis = 'speechSynthesis' in browser && typeof SpeechSynthesisUtterance !== 'undefined';
    setSynthesisSupported(hasSynthesis);
    const loadVoices = () => {
      try { voices.current = browser.speechSynthesis.getVoices(); } catch { voices.current = []; }
    };
    if (hasSynthesis) {
      loadVoices();
      browser.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    }
    let active = true;
    let microphone: PermissionStatus | null = null;
    const permissionChange = () => {
      if (!active || !microphone) return;
      permission.current = microphone.state;
      setMicrophonePermission(microphone.state);
      if (microphone.state === 'denied' && recognition.current) {
        disposeRecognition();
        setVoiceListening(false);
        setVoiceStarting(false);
        setVoiceError(recognitionError('not-allowed'));
      }
    };
    // This reads permission state; only startVoice(), called by a click, requests the microphone.
    if (navigator.permissions?.query) {
      try {
        void navigator.permissions.query({ name: 'microphone' as PermissionName }).then(status => {
          if (!active) return;
          microphone = status;
          permissionChange();
          status.addEventListener('change', permissionChange);
        }).catch(() => { /* Some browsers do not expose microphone permission queries. */ });
      } catch { /* Others reject the microphone descriptor synchronously. */ }
    }
    return () => {
      active = false;
      mounted.current = false;
      microphone?.removeEventListener('change', permissionChange);
      if (hasSynthesis) browser.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      disposeRecognition();
      stopSpeaking();
    };
  }, [disposeRecognition, stopSpeaking]);

  useEffect(() => {
    setLanguage(resolveSpeechLanguage(options.language, browserLanguages()));
  }, [options.language]);

  const stopVoice = useCallback(() => {
    const session = recognition.current;
    if (!session || session.stopping) return;
    session.stopping = true;
    if (session.timer) clearTimeout(session.timer);
    setVoiceStarting(false);
    setVoiceListening(false);
    // Keep the result listener until the browser returns its final transcript.
    session.timer = setTimeout(() => {
      if (recognition.current !== session) return;
      finishRecognition(session);
      try { session.recognition.abort(); } catch { /* Already stopped. */ }
    }, 4000);
    try { session.recognition.stop(); } catch {
      finishRecognition(session);
      try { session.recognition.abort(); } catch { /* Already stopped. */ }
    }
  }, [finishRecognition]);

  const closeVoice = useCallback(() => {
    disposeRecognition();
    setVoiceStarting(false);
    setVoiceListening(false);
    setVoiceOpen(false);
  }, [disposeRecognition]);

  const startVoice = useCallback(() => {
    if (recognition.current) return; // Repeated taps cannot create competing recognizers.
    setVoiceOpen(true);
    setVoiceError('');
    setVoiceTranscript('');
    transcript.current = '';
    const browser = window as SpeechBrowser;
    if (browser.isSecureContext === false) {
      setVoiceError('Voice search needs a secure connection. Open this site with HTTPS or use localhost.');
      return;
    }
    const RecognitionConstructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!RecognitionConstructor) {
      setVoiceError('Voice search is unavailable in this browser. Try a browser with speech recognition support or type your search.');
      return;
    }
    if (permission.current === 'denied') {
      setVoiceError(recognitionError('not-allowed'));
      return;
    }
    stopSpeaking();
    const selectedLanguage = resolveSpeechLanguage(latest.current.language, browserLanguages());
    setLanguage(selectedLanguage);
    try {
      const engine = new RecognitionConstructor();
      const current: RecognitionSession = { recognition: engine, transcript: '', error: false, stopping: false, corrected: false, timer: null };
      recognition.current = current;
      engine.lang = selectedLanguage;
      engine.continuous = false;
      engine.interimResults = true;
      engine.maxAlternatives = 1;
      engine.onstart = () => {
        if (!mounted.current || recognition.current !== current || current.stopping) return;
        if (current.timer) clearTimeout(current.timer);
        current.timer = setTimeout(stopVoice, 45000);
        setVoiceStarting(false);
        setVoiceListening(true);
      };
      engine.onresult = event => {
        if (!mounted.current || recognition.current !== current || current.corrected) return;
        let text = '';
        let final = false;
        for (let index = 0; index < event.results.length; index++) {
          const result = event.results[index];
          text += `${result?.[0]?.transcript || ''} `;
          final = final || result?.isFinal === true;
        }
        current.transcript = text.trim().replace(/\s+/g, ' ').slice(0, 200);
        transcript.current = current.transcript;
        setVoiceTranscript(current.transcript);
        if (final) stopVoice();
      };
      engine.onerror = event => {
        if (!mounted.current || recognition.current !== current) return;
        current.error = true;
        // Explicit stop may generate an aborted event; closing has already detached listeners.
        const error = event.error === 'aborted' && current.stopping ? undefined : recognitionError(event.error);
        finishRecognition(current, error);
        try { engine.abort(); } catch { /* Already ended. */ }
      };
      engine.onend = () => finishRecognition(current);
      setVoiceStarting(true);
      current.timer = setTimeout(() => {
        if (recognition.current !== current) return;
        finishRecognition(current, 'The microphone did not start. Check this site’s microphone permission and try again.');
        try { engine.abort(); } catch { /* Already ended. */ }
      }, 12000);
      engine.start();
    } catch (error) {
      disposeRecognition();
      setVoiceStarting(false);
      setVoiceListening(false);
      setVoiceError(error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
        ? recognitionError('not-allowed') : 'Could not start speech recognition. Check your microphone and try again.');
    }
  }, [disposeRecognition, finishRecognition, stopSpeaking, stopVoice]);

  const updateVoiceTranscript = useCallback((text: string) => {
    const corrected = text.slice(0, 200);
    transcript.current = corrected;
    if (recognition.current) {
      recognition.current.transcript = corrected;
      recognition.current.corrected = true;
    }
    setVoiceTranscript(corrected);
  }, []);

  const submitVoice = useCallback(() => {
    const text = transcript.current.trim();
    if (!text) return;
    closeVoice();
    latest.current.onSubmit(text);
  }, [closeVoice]);

  const speakExcerpt = useCallback((text: string) => {
    const report = (message: string) => {
      if (!mounted.current) return;
      setSpeechError(message);
      latest.current.onNotice?.(message);
    };
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      report('Spoken excerpts are unavailable in this browser.');
      return;
    }
    const excerpt = text.trim().slice(0, 1200);
    if (!excerpt) { report('There is no text to read aloud.'); return; }
    stopSpeaking();
    try {
      const engine = window.speechSynthesis;
      const selectedLanguage = resolveSpeechLanguage(latest.current.language, browserLanguages());
      const available = engine.getVoices();
      if (available.length) voices.current = available;
      const ordered = [...voices.current].sort((a, b) => Number(b.localService) - Number(a.localService));
      const selectedVoice = ordered.find(voice => voice.lang.toLowerCase() === selectedLanguage.toLowerCase())
        || ordered.find(voice => voice.lang.toLowerCase().split('-')[0] === selectedLanguage.toLowerCase().split('-')[0]);
      const item = new SpeechSynthesisUtterance(excerpt);
      item.lang = selectedLanguage;
      if (selectedVoice) item.voice = selectedVoice;
      const rate = latest.current.rate;
      item.rate = typeof rate === 'number' && Number.isFinite(rate) ? Math.max(0.5, Math.min(2, rate)) : 1;
      utterance.current = item;
      const complete = () => {
        if (!mounted.current || utterance.current !== item) return;
        item.onstart = null;
        item.onend = null;
        item.onerror = null;
        utterance.current = null;
        setSpeaking(false);
      };
      item.onstart = () => { if (mounted.current && utterance.current === item) setSpeaking(true); };
      item.onend = complete;
      item.onerror = event => {
        if (!mounted.current || utterance.current !== item) return;
        complete();
        if (event.error === 'canceled' || event.error === 'interrupted') return;
        report(event.error === 'not-allowed' ? 'Read aloud was blocked by your browser. Choose Listen again to allow playback.'
          : event.error === 'language-unavailable' || event.error === 'voice-unavailable'
            ? 'A voice for this language is unavailable. Choose another language in Settings.'
            : 'The browser could not read this excerpt aloud. Check your device’s speech settings and try again.');
      };
      setSpeechError('');
      setSpeaking(true);
      engine.speak(item);
    } catch {
      stopSpeaking();
      report('Could not start read aloud. Check your browser’s speech support and try again.');
    }
  }, [stopSpeaking]);

  return {
    voiceOpen, voiceListening, voiceStarting, voiceTranscript, voiceError, language,
    recognitionSupported, synthesisSupported, microphonePermission, speaking, speechError,
    startVoice, stopVoice, closeVoice, updateVoiceTranscript, submitVoice, speakExcerpt, stopSpeaking,
  };
}
