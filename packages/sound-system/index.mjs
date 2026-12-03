// Original synthesized Bazaara cues: no third-party samples or recognizable
// device/app notification recordings are shipped.
export const CUES = Object.freeze({
  bchat: { message: [440, 554], sent: [440], group: [392, 494], mention: [494, 622], reaction: [523], call: [440, 554, 659], game: [392, 523] },
  bicord: { message: [523, 659], mention: [659, 784], join: [392, 523], leave: [523, 392], mute: [330], stream: [392, 494, 659], stage: [494, 622] },
  bmail: { message: [494, 587], priority: [494, 587, 740], sent: [440, 554], failure: [440, 330] },
  bmeet: { join: [440, 554], leave: [554, 440], waiting: [440, 440], mute: [349], recording: [523, 659, 523] },
  calendar: { event: [523], imminent: [523, 659], start: [523, 659, 784], task: [440], birthday: [523, 659, 784, 659] },
  contacts: { save: [494], merge: [494, 587], scan: [587], import: [440, 554] }
});
const STORAGE = 'bazaara-sound-controls-v1';
const DEFAULT = Object.freeze({ mode: 'default', volume: .25, quiet: false, schedule: null, apps: {}, categories: {}, chats: {}, custom: {} });
let audio;
export function normalizePreferences(raw = {}) {
  const mode = ['default','custom','vibrate','silent'].includes(raw.mode) ? raw.mode : 'default';
  const volume = typeof raw.volume === 'number' && Number.isFinite(raw.volume) ? Math.max(0, Math.min(1, raw.volume)) : .25;
  const flags = value => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(([k,v]) => k.length <= 150 && typeof v === 'boolean').slice(0,200)) : {};
  const schedule = raw.schedule && /^\d\d:\d\d$/.test(raw.schedule.start) && /^\d\d:\d\d$/.test(raw.schedule.end) ? { start: raw.schedule.start, end: raw.schedule.end } : null;
  const custom = raw.custom && typeof raw.custom === 'object' ? Object.fromEntries(Object.entries(raw.custom).filter(([k,v]) => k.length <= 150 && typeof v === 'string' && /^data:audio\/(?:wav|mpeg|ogg);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 400000).slice(0,10)) : {};
  return { mode, volume, quiet: raw.quiet === true, schedule, apps: flags(raw.apps), categories: flags(raw.categories), chats: flags(raw.chats), custom };
}
export function getSoundPreferences() {
  try { return normalizePreferences(JSON.parse(localStorage.getItem(STORAGE) || '{}')); } catch { return normalizePreferences(DEFAULT); }
}
export function setSoundPreferences(value) {
  const next = normalizePreferences(value);
  try { localStorage.setItem(STORAGE, JSON.stringify(next)); window.dispatchEvent(new Event('bazaara-sound-preferences')); } catch {}
  return next;
}
export function cueAllowed(app, category, prefs, { chatId, now = new Date(), backgroundSync = false } = {}) {
  if (backgroundSync || !CUES[app]?.[category] || prefs.mode === 'silent' || prefs.quiet || prefs.apps[app] === false || prefs.categories[`${app}:${category}`] === false || chatId && prefs.chats[chatId] === false) return false;
  if (prefs.schedule) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const parse = text => Number(text.slice(0,2)) * 60 + Number(text.slice(3));
    const start = parse(prefs.schedule.start), end = parse(prefs.schedule.end);
    if (start <= 1439 && end <= 1439 && (start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end)) return false;
  }
  return true;
}
export async function enableSound() {
  if (typeof window === 'undefined') return false;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return false;
  audio ||= new Audio();
  if (audio.state === 'suspended') await audio.resume();
  return audio.state === 'running';
}
export async function playCue(app, category, options = {}) {
  const prefs = options.preferences ? normalizePreferences(options.preferences) : getSoundPreferences();
  if (!cueAllowed(app, category, prefs, options)) return false;
  if (prefs.mode === 'vibrate') return typeof navigator !== 'undefined' && navigator.vibrate ? navigator.vibrate(70) : false;
  const custom = prefs.custom[options.chatId ? `chat:${options.chatId}` : `${app}:${category}`];
  if (prefs.mode === 'custom' && custom && typeof window !== 'undefined') {
    const player = new window.Audio(custom); player.volume = prefs.volume;
    try { await player.play(); return true; } catch { return false; }
  }
  // Do not start audio in a background callback. A deliberate click enables it.
  if (!audio || audio.state !== 'running') return false;
  const notes = CUES[app][category], base = audio.currentTime;
  const incoming = category === 'sent' ? .35 : 1;
  for (let index = 0; index < notes.length; index++) {
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    const start = base + index * .115;
    oscillator.type = 'sine'; oscillator.frequency.value = notes[index];
    gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(prefs.volume * .13 * incoming, start + .025); gain.gain.exponentialRampToValueAtTime(.0001, start + .42);
    oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(start); oscillator.stop(start + .44);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
  return true;
}
