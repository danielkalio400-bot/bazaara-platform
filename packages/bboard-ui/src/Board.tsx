'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Palette,
  Globe2,
  Smile,
  Clipboard,
  Languages,
  Mic,
  Settings2,
  ShieldCheck,
  Plus,
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronDown,
  Search,
  Trash2,
  Copy,
  Undo2,
  Redo2,
  Delete,
  Info,
  Cloud,
  Sun,
  Moon,
  Sparkles,
  WandSparkles,
  FileText,
  Move,
  Minimize2,
  CheckCircle2,
  X,
} from 'lucide-react';
import './board.css';
import {readBoard,boardPrefs,boardImport,boardExport,editText} from './model.mjs';
import FloatingKeyboard from './FloatingKeyboard';
import useModalFocus from './useModalFocus';
import './upgrade.css';
import WritingAssist from './WritingAssist';

type Mode = 'abc' | 'sym' | 'emoji' | 'stickers' | 'clipboard' | 'translate';
type Theme = 'midnight' | 'daylight' | 'lavender' | 'ocean' | 'rose' | 'neon';
type Lang =
  | 'English'
  | 'French'
  | 'Spanish'
  | 'Portuguese'
  | 'Yoruba'
  | 'Hausa'
  | 'Igbo';
type Prefs = {
  theme: Theme;
  lang: Lang;
  numberRow: boolean;
  suggestions: boolean;
  autocorrect: boolean;
  keyBorders: boolean;
  haptics: boolean;
  onehand: boolean;
  floating: boolean;
  privateMode: boolean;
};
type Clip = { id: number; text: string; pinned: boolean };
const defaultPrefs: Prefs = {
  theme: 'midnight',
  lang: 'English',
  numberRow: true,
  suggestions: true,
  autocorrect: true,
  keyBorders: true,
  haptics: false,
  onehand: false,
  floating: false,
  privateMode: false,
};
const langs: Lang[] = [
  'English',
  'French',
  'Spanish',
  'Portuguese',
  'Yoruba',
  'Hausa',
  'Igbo',
];
const swatches: [Theme, string, string][] = [
  ['midnight', 'Midnight', 'linear-gradient(145deg,#202d45,#546080)'],
  ['daylight', 'Daylight', 'linear-gradient(145deg,#e7eefb,#bbcfe5)'],
  ['lavender', 'Lavender', 'linear-gradient(145deg,#68559d,#bb8fcf)'],
  ['ocean', 'Ocean', 'linear-gradient(145deg,#156174,#66b0bd)'],
  ['rose', 'Rose', 'linear-gradient(145deg,#5b365d,#c47c9e)'],
  ['neon', 'Neon', 'linear-gradient(145deg,#11152f,#6342a9)'],
];
const layouts: Partial<Record<Lang, string[]>> = {
  French: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'],
  Spanish: ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm'],
  Portuguese: ['qwertyuiop', 'asdfghjklç', 'zxcvbnm'],
  Yoruba: ['qwertyuiop', 'asdfghjklẹ', 'zxcvbnmọṣ'],
  Hausa: ['qwertyuiop', 'asdfghjkl', 'zxcvbnmɓɗ'],
  Igbo: ['qwertyuiop', 'asdfghjkl', 'zxcvbnmịọ'],
};
const emoji =
  '😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 😉 😍 🥰 😘 😎 🤩 🥳 😋 🤔 🫡 🤗 😴 😭 😢 😡 😱 🤯 👍 👎 👏 🙌 🙏 ✌️ 🤞 🫶 💪 ❤️ 💜 💙 💚 💛 🧡 🤍 🖤 💖 💯 ✨ 🔥 🌟 ⭐ 🌞 🌙 🌸 🌹 🌈 🎉 🎮 🎵 🎧 🏆 🚀 🌍 💻 ⌨️ 📱 📸 ✈️ 🍕 🥭 🧋'.split(
    ' '
  );
const stickers: [string, string][] = [
  ['😎', 'COOL'],
  ['🥳', 'LET’S GO'],
  ['🔥', 'ON FIRE'],
  ['🙌', 'YES!'],
  ['🤔', 'HMM…'],
  ['💜', 'LOVE IT'],
  ['💯', '100%'],
  ['🌈', 'VIBES'],
  ['😴', 'Zzz'],
  ['🎉', 'PARTY'],
  ['👑', 'LEGEND'],
  ['✨', 'MAGIC'],
];
const words =
  'about after again amazing and are bazaara beautiful because best better board browser build can chat check city code come create design development everything features find first for from game good great have hello help home how internet keyboard language learn like love make message mobile more music need new next nice now one open please project quick right save search send settings share smart sound start style support system text thanks that the their there these this time today tomorrow type update upgrade use want was weather web what when where which will with work world write you your'.split(
    ' '
  );
const typo: Record<string, string> = {
  teh: 'the',
  thw: 'the',
  hte: 'the',
  adn: 'and',
  whta: 'what',
  waht: 'what',
  becuase: 'because',
  yuor: 'your',
  yuo: 'you',
  thsi: 'this',
  keybaord: 'keyboard',
  langauge: 'language',
  helllo: 'hello',
  helo: 'hello',
  dont: "don't",
  cant: "can't",
};
const phrases: Record<string, Record<string, string>> = {
  hello: {
    French: 'Bonjour',
    Spanish: 'Hola',
    Portuguese: 'Olá',
    Yoruba: 'Ẹ n lẹ',
    Hausa: 'Sannu',
    Igbo: 'Ndewo',
  },
  'thank you': {
    French: 'Merci',
    Spanish: 'Gracias',
    Portuguese: 'Obrigado',
    Yoruba: 'Ẹ ṣé',
    Hausa: 'Na gode',
    Igbo: 'Daalụ',
  },
  'good morning': {
    French: 'Bonjour',
    Spanish: 'Buenos días',
    Portuguese: 'Bom dia',
    Yoruba: 'Ẹ káàárọ̀',
    Hausa: 'Barka da safiya',
    Igbo: 'Ụtụtụ ọma',
  },
  yes: {
    French: 'Oui',
    Spanish: 'Sí',
    Portuguese: 'Sim',
    Yoruba: 'Bẹ́ẹ̀ni',
    Hausa: 'Eh',
    Igbo: 'Ee',
  },
};
const locale: Record<Lang, string> = {
  English: 'en',
  French: 'fr',
  Spanish: 'es',
  Portuguese: 'pt',
  Yoruba: 'yo',
  Hausa: 'ha',
  Igbo: 'ig',
};
function saved<T>(name: string, fallback: T): T {
  try {
    const value = localStorage.getItem(name);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}
function Switch({
  label,
  help,
  value,
  change,
}: {
  label: string;
  help: string;
  value: boolean;
  change: (v: boolean) => void;
}) {
  return (
    <label className="switch">
      <span>
        <b>{label}</b>
        <small>{help}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={value}
        onChange={e => change(e.target.checked)}
      />
      <i />
    </label>
  );
}
export default function Board() {
  const [initial]=useState(()=>readBoard(localStorage));
  const broken=useRef(new Set(initial.broken));
  const [prefs,setPrefs]=useState<Prefs>(initial.data.prefs as Prefs);
  const [text,setText]=useState(initial.data.text);
  const [mode, setMode] = useState<Mode>('abc');
  const [uppercase, setUppercase] = useState(true);
  const [clips,setClips]=useState<Clip[]>(initial.data.clips);
  const [wordsOwn,setWordsOwn]=useState<string[]>(initial.data.words);
  const [importPreview,setImportPreview]=useState<ReturnType<typeof boardImport>|null>(null);
  const [storageIssue,setStorageIssue]=useState(initial.error);
  const [wordInput, setWordInput] = useState('');
  const [settings, setSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    'appearance' | 'typing' | 'languages' | 'privacy'
  >('appearance');
  const [toast, setToast] = useState('');
  const [dictating, setDictating] = useState(false);
  const [emojiQuery, setEmojiQuery] = useState('');
  const [translateText, setTranslateText] = useState('');
  const [translated, setTranslated] = useState('');
  const [target, setTarget] = useState<Lang>('French');
  const [translating, setTranslating] = useState(false);
  const [left, setLeft] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [about, setAbout] = useState(false);
  const [writingAssistOpen, setWritingAssistOpen] = useState(false);
  const [keyboardMoreOpen, setKeyboardMoreOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const speech = useRef<any>(null);
  const position = useRef({ start: 0, end: 0 });
  function persist(key:string,value:unknown){if(broken.current.has(key))return;try{localStorage.setItem(key,JSON.stringify(value));}catch{setStorageIssue('Storage is unavailable. Your changes remain in this session; export them before closing BBoard.');}}
  function removeStored(key:string){try{localStorage.removeItem(key);broken.current.delete(key);}catch{setStorageIssue('Saved content could not be cleared. Storage access is unavailable.');}}
  useEffect(()=>persist('bboard:prefs',prefs),[prefs]);
  useEffect(()=>{if(!prefs.privateMode)persist('bboard:text',text);},[text,prefs.privateMode]);
  useEffect(()=>{if(!prefs.privateMode)persist('bboard:clips',clips);},[clips,prefs.privateMode]);
  useEffect(()=>persist('bboard:words',wordsOwn),[wordsOwn]);
  const settingsFocus=useModalFocus(settings,()=>setSettings(false)),aboutFocus=useModalFocus(about,()=>setAbout(false));
  function exportData(){try{const url=URL.createObjectURL(new Blob([boardExport({prefs,text,clips,words:wordsOwn})],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='bazaara-bboard-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setToast((e as Error).message);}}
  async function importData(file:File|undefined){if(!file)return;try{if(file.size>600000)throw Error('Choose a BBoard export smaller than 600 KB.');setImportPreview(boardImport(JSON.parse(await file.text())));}catch(e){setToast((e as Error).message);}}
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => () => speech.current?.stop?.(), []);
  function change(patch: Partial<Prefs>) {
    setPrefs(old => boardPrefs({ ...old, ...patch }) as Prefs);
  }
  function settingsOpen(tab: typeof settingsTab) {
    setSettingsTab(tab);
    setSettings(true);
  }
  function privateSwitch(v: boolean) {
    change({ privateMode: v });
    if (v) {
      setText('');
      setHistory([]);setFuture([]);
      setClips([]);
      removeStored('bboard:text');
      removeStored('bboard:clips');
      setToast('Private mode: local draft and clips cleared');
    }
  }
  function selection() {
    if (field.current)
      position.current = {
        start: field.current.selectionStart,
        end: field.current.selectionEnd,
      };
  }
  function apply(value: string, caret: number) {
    if(value.length>50000){setToast('The draft limit is 50,000 characters.');return;}
    setHistory(h => [...h.slice(-49), text]);
    setFuture([]);
    setText(value);
    requestAnimationFrame(() => {
      const editor=field.current;
      // Preserve the cursor of a newer edit if an earlier assist result is awaiting a frame.
      if(!editor||editor.value!==value)return;
      editor.focus();
      editor.setSelectionRange(caret, caret);
      position.current = { start: caret, end: caret };
    });
  }
  function insert(value: string) {
    if (prefs.haptics) navigator.vibrate?.(8);
    const sel = field.current
      ? { start: field.current.selectionStart, end: field.current.selectionEnd }
      : position.current;
    let start = Math.min(sel.start, text.length),
      end = Math.min(sel.end, text.length);
    let input = value;
    if (value === ' ' && prefs.autocorrect && prefs.lang==='English' && start === end) {
      const word = text.slice(0, start).match(/[A-Za-zÀ-ž]+$/)?.[0];
      if (word && typo[word.toLowerCase()]) {
        start -= word.length;
        input = typo[word.toLowerCase()] + ' ';
        setToast('Corrected ' + word);
      }
    }
    apply(text.slice(0, start) + input + text.slice(end), start + input.length);
    if (/[A-Za-zÀ-ž]/.test(value)) setUppercase(false);
    if (/[.!?]/.test(value)) setUppercase(true);
  }
  function backspace() {
    const sel = field.current
      ? { start: field.current.selectionStart, end: field.current.selectionEnd }
      : position.current;
    const next=editText(text,sel.start,sel.end,'backspace');
    apply(next.value,next.start);
  }
  function key(k: string) {
    if (k === 'SHIFT') {
      setUppercase(v => !v);
      return;
    }
    if (k === 'BACK') {
      backspace();
      return;
    }
    if (k === 'SPACE') {
      insert(' ');
      return;
    }
    if (k === 'ENTER') {
      insert('\n');
      return;
    }
    if (k === 'NUM') {
      setMode('sym');
      return;
    }
    if (k === 'ABC') {
      setMode('abc');
      return;
    }
    if (k === 'EMOJI') {
      setMode('emoji');
      return;
    }
    if (k === 'GLOBE') {
      const lang = langs[(langs.indexOf(prefs.lang) + 1) % langs.length];
      change({ lang });
      setToast('Layout: ' + lang);
      return;
    }
    insert(uppercase ? k.toLocaleUpperCase() : k);
  }
  function undo() {
    if (!history.length) {
      setToast('Nothing to undo');
      return;
    }
    setFuture(f => [...f, text]);
    setText(history[history.length - 1]);
    setHistory(h => h.slice(0, -1));
  }
  function redo() {
    if (!future.length) return;
    setHistory(h => [...h, text]);
    setText(future[future.length - 1]);
    setFuture(f => f.slice(0, -1));
  }
  function keepClip(value: string) {
    if (!prefs.privateMode && value.trim())
      setClips(list =>
        [
          { id: Date.now(), text: value.slice(0,4000), pinned: false },
          ...list.filter(c => c.text !== value),
        ].slice(0, 30)
      );
  }
  async function copy() {
    const sel = field.current;
    const selected =
      sel && sel.selectionStart !== sel.selectionEnd
        ? text.slice(sel.selectionStart, sel.selectionEnd)
        : text;
    if (!selected) {
      setToast('Nothing to copy');
      return;
    }
    keepClip(selected);
    try {
      await navigator.clipboard.writeText(selected);
      setToast('Copied to clipboard');
    } catch {
      setToast('Saved to local clipboard');
    }
  }
  async function paste() {
    try {
      const c = await navigator.clipboard.readText();
      if (c) {
        insert(c);
        return;
      }
    } catch {
      /* permission */
    }
    if (clips[0]) insert(clips[0].text);
    else setToast('Clipboard access not available');
  }
  function suggestions() {
    const found = text
      .slice(0, field.current?.selectionStart ?? text.length)
      .match(/[A-Za-zÀ-ž]+$/)?.[0]
      ?.toLowerCase();
    if (!found) return ['Hello', 'Thanks', 'Bazaara'];
    const options = [typo[found], ...wordsOwn, ...words].filter(
      (w): w is string => !!w && w.startsWith(found) && w !== found
    );
    return options.length
      ? Array.from(new Set(options)).slice(0, 3)
      : [found, 'Hello', 'Thanks'];
  }
  function chooseWord(value: string) {
    const caret = field.current?.selectionStart ?? text.length;
    const word = text.slice(0, caret).match(/[A-Za-zÀ-ž]+$/)?.[0] || '';
    apply(
      text.slice(0, caret - word.length) + value + ' ' + text.slice(caret),
      caret - word.length + value.length + 1
    );
  }
  function dictation() {
    if (dictating) {
      speech.current?.stop?.();
      setDictating(false);
      return;
    }
    const W = window as any;
    const Rec = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!Rec) {
      setToast('Browser does not support speech recognition');
      return;
    }
    try {
      const r = new Rec();
      r.lang = locale[prefs.lang];
      r.onresult = (e: any) => {
        const s = e?.results?.[0]?.[0]?.transcript;
        if (s) insert(String(s) + ' ');
      };
      r.onerror = () => {
        setDictating(false);
        setToast('Microphone access denied or unavailable');
      };
      r.onend = () => setDictating(false);
      speech.current = r;
      r.start();
      setDictating(true);
    } catch {
      setToast('Voice typing unavailable');
    }
  }
  async function translate() {
    if (!translateText.trim()) return;
    if (translateText.length > 450) {
      setToast('Maximum 450 characters');
      return;
    }
    if (target === 'English') {
      setTranslated(translateText);
      return;
    }
    const sample = phrases[translateText.trim().toLowerCase()]?.[target];
    if (sample) {
      setTranslated(sample);
      return;
    }
    if(prefs.privateMode){setToast('External translation is paused in Private mode. Built-in phrases remain available.');return;}
    if(!window.confirm('Send this English text to the public MyMemory translation service?'))return;
    setTranslating(true);
    try {
      const params = new URLSearchParams({
        q: translateText,
        langpair: 'en|' + locale[target],
      });
      const res = await fetch(
        'https://api.mymemory.translated.net/get?' + params, {signal:AbortSignal.timeout(10000),credentials:'omit',referrerPolicy:'no-referrer'}
      );
      const j = await res.json();
      if (!res.ok||j.responseStatus!==200||typeof j.responseData?.translatedText!=='string'||j.responseData.translatedText.length>12000) throw Error();
      setTranslated(j.responseData.translatedText);
    } catch {
      setTranslated('Translation unavailable. Try a common phrase.');
    } finally {
      setTranslating(false);
    }
  }
  const keyboardRows = layouts[prefs.lang] || [
    'qwertyuiop',
    'asdfghjkl',
    'zxcvbnm',
  ];
  function Key({
    value,
    wide = false,
    primary = false,
  }: {
    value: string;
    wide?: boolean;
    primary?: boolean;
  }) {
    const special = value.length > 1;
    const display =
      value === 'SHIFT'
        ? '⇧'
        : value === 'BACK'
          ? '⌫'
          : value === 'SPACE'
            ? (prefs.lang === 'English' ? 'English (US)' : prefs.lang)
            : value === 'ENTER'
              ? '↵'
              : value === 'GLOBE'
                ? '🌐'
                : value === 'EMOJI'
                  ? '☻'
                  : value === 'NUM'
                    ? '!#1'
                    : value;
    return (
      <button
        type="button"
        aria-label={'Key ' + value}
        onMouseDown={e => e.preventDefault()}
        className={
          'key' +
          (wide ? ' wide' : '') +
          (special ? ' special' : '') +
          (primary ? ' primary' : '') +
          (value === 'SHIFT' ? ' shift-key' : '') +
          (!prefs.keyBorders ? ' borderless' : '')
        }
        onClick={() => key(value)}
      >
        {!special && uppercase ? display.toLocaleUpperCase() : display}
      </button>
    );
  }
  function letterKeys() {
    return (
      <>
        {prefs.numberRow && (
          <div className="key-row">
            {'1234567890'.split('').map((x, i) => (
              <Key key={i} value={x} />
            ))}
          </div>
        )}
        {keyboardRows.map((row, i) => (
          <div className={'key-row row-' + i} key={i}>
            {i === 2 && <Key value="SHIFT" wide />}
            {row.split('').map((x, j) => (
              <Key key={j} value={x} />
            ))}
            {i === 2 && <Key value="BACK" wide />}
          </div>
        ))}
        <div className="key-row last-row">
          <Key value="NUM" wide />
          <Key value="," />
          <Key value="SPACE" wide />
          <Key value="." />
          <Key value="ENTER" wide primary />
        </div>
      </>
    );
  }
  function symbolKeys() {
    return (
      <>
        {['1234567890', '@#$%&-+()/', '*"!?:;\''].map((row, i) => (
          <div className="key-row" key={i}>
            {row.split('').map((x, j) => (
              <Key key={j} value={x} />
            ))}
          </div>
        ))}
        <div className="key-row last-row">
          <Key value="ABC" wide />
          <Key value="EMOJI" />
          <Key value="," />
          <Key value="SPACE" wide />
          <Key value="." />
          <Key value="BACK" wide />
          <Key value="ENTER" wide primary />
        </div>
      </>
    );
  }
  function panel() {
    if (mode === 'emoji')
      return (
        <div className="key-panel">
          <label className="emoji-search">
            <Search size={16} />
            <input
              value={emojiQuery}
              onChange={e => setEmojiQuery(e.target.value)}
              aria-label="Emoji search"
              placeholder="Search: heart, happy, laugh, fire"
            />
          </label>
          <div className="emoji-grid">
            {emoji
              .filter(
                e =>
                  !emojiQuery ||
                  (
                    {
                      heart: '❤️ 💜 💙 💚 💛 🧡 🤍 🖤 💖',
                      happy: '😀 😃 😄 😊 🥳',
                      laugh: '😂 🤣 😆',
                      fire: '🔥',
                    }[emojiQuery.toLowerCase()] || ''
                  ).includes(e)
              )
              .map((e, i) => (
                <button key={i} onClick={() => insert(e)}>
                  {e}
                </button>
              ))}
          </div>
        </div>
      );
    if (mode === 'stickers')
      return (
        <div className="key-panel">
          <p className="panel-hint">
            Text stickers insert an emoji and caption into your draft. Animated
            sticker services are not connected.
          </p>
          <div className="sticker-grid">
            {stickers.map(([e, n], i) => (
              <button key={i} onClick={() => insert(e + ' ' + n)}>
                <span>{e}</span>
                <b>{n}</b>
              </button>
            ))}
          </div>
        </div>
      );
    if (mode === 'clipboard')
      return (
        <div className="key-panel">
          <div className="panel-title">
            <b>Clipboard snippets</b>
            <button onClick={() => void paste()}>
              Paste <Clipboard size={15} />
            </button>
          </div>
          <p className="panel-hint">
            Clips are stored locally. Tap to insert, pin or delete.
          </p>
          {clips.length ? (
            <div className="clips">
              {clips
                .slice().sort((a, b) => Number(b.pinned) - Number(a.pinned))
                .map(c => (
                  <div key={c.id}>
                    <button onClick={() => insert(c.text)}>{c.text}</button>
                    <button
                      onClick={() =>
                        setClips(v =>
                          v.map(x =>
                            x.id === c.id ? { ...x, pinned: !x.pinned } : x
                          )
                        )
                      }
                    >
                      {c.pinned ? '✓' : '+'}
                    </button>
                    <button
                      onClick={() =>
                        setClips(v => v.filter(x => x.id !== c.id))
                      }
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
            </div>
          ) : (
            <div className="empty">
              <Clipboard size={29} />
              <b>No snippets yet</b>
              <small>Copy some text from your draft.</small>
            </div>
          )}
        </div>
      );
    return (
      <div className="key-panel translate">
        <p className="panel-hint">
          Basic phrases translate locally; other text is sent to the MyMemory
          translation service only when you tap Translate. Do not enter private
          information.
        </p>
        <textarea
          aria-label="Source text for translation"
          placeholder="English text…"
          maxLength={450}
          value={translateText}
          onChange={e => setTranslateText(e.target.value)}
        />
        <div>
          <select
            aria-label="Translation language"
            value={target}
            onChange={e => setTarget(e.target.value as Lang)}
          >
            {langs.map(l => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <button onClick={() => void translate()} disabled={translating}>
            {translating ? 'Working…' : 'Translate'} <ArrowRight size={15} />
          </button>
        </div>
        <div className="translated">
          {translated || 'Translation appears here'}
        </div>
        <button
          disabled={!translated || translated.includes('unavailable')}
          onClick={() => insert(translated)}
        >
          Insert translation <Plus size={15} />
        </button>
      </div>
    );
  }
  const settingsBody = (
    <div className="settings-body">
      {settingsTab === 'appearance' ? (
        <>
          <h3>Keyboard themes</h3>
          <p>Choose an original BBoard style.</p>
          <div className="swatches">
            {swatches.map(([id, name, gradient]) => (
              <button
                key={id}
                className={prefs.theme === id ? 'selected' : ''}
                onClick={() => change({ theme: id })}
              >
                <span style={{ background: gradient }} />
                <b>{name}</b>
                {prefs.theme === id && <Check size={15} />}
              </button>
            ))}
          </div>
          <h3>Keyboard layout</h3>
          <Switch
            label="Number row"
            help="Keep 0–9 above your letters"
            value={prefs.numberRow}
            change={v => change({ numberRow: v })}
          />
          <Switch
            label="Key borders"
            help="More defined keycaps"
            value={prefs.keyBorders}
            change={v => change({ keyBorders: v })}
          />
          <Switch
            label="One-handed mode"
            help="Narrower keyboard for one-thumb typing"
            value={prefs.onehand}
            change={v => change({ onehand: v })}
          />
          <Switch
            label="Floating mode"
            help="Move and resize the keyboard over your app"
            value={prefs.floating}
            change={v => change({ floating: v })}
          />
        </>
      ) : settingsTab === 'typing' ? (
        <>
          <h3>Typing assistance</h3>
          <p>
            Suggestions and corrections are based on a small offline English
            dictionary.
          </p>
          <Switch
            label="Auto-correction"
            help="Fix common typing errors after space"
            value={prefs.autocorrect}
            change={v => change({ autocorrect: v })}
          />
          <Switch
            label="Suggestion strip"
            help="Suggest possible word completions"
            value={prefs.suggestions}
            change={v => change({ suggestions: v })}
          />
          <Switch
            label="Haptic feedback"
            help="Vibrate briefly when supported"
            value={prefs.haptics}
            change={v => change({ haptics: v })}
          />
          <h3>Personal dictionary</h3>
          <div className="add-word">
            <input
              aria-label="Personal dictionary word"
              placeholder="Add a word"
              value={wordInput}
              onChange={e => setWordInput(e.target.value)}
            />
            <button
              onClick={() => {
                if(!/^\p{L}[\p{L}\p{M}'’-]{0,39}$/u.test(wordInput.trim())||wordsOwn.length>=200){setToast('Use a word of up to 40 letters. Save up to 200 personal words.');return;}
                setWordsOwn(w =>
                  Array.from(new Set([...w, wordInput.trim().toLowerCase()]))
                );
                setWordInput('');
              }}
            >
              Add
            </button>
          </div>
          <div className="personal-words">
            {wordsOwn.map(w => (
              <span key={w}>
                {w}
                <button
                  aria-label={'Remove ' + w}
                  onClick={() => setWordsOwn(list => list.filter(x => x !== w))}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
        </>
      ) : settingsTab === 'languages' ? (
        <>
          <h3>Language layouts</h3>
          <p>
            Letter layouts and regional character previews, not complete local
            dictionaries or transliteration.
          </p>
          {langs.map(l => (
            <button
              key={l}
              onClick={() => change({ lang: l })}
              className={'language' + (prefs.lang === l ? ' current' : '')}
            >
              <Globe2 size={18} />
              <span>
                {l}
                <small>
                  {['Yoruba', 'Hausa', 'Igbo'].includes(l)
                    ? 'Regional letters'
                    : 'Latin alphabet'}
                </small>
              </span>
              {prefs.lang === l && <Check size={19} />}
            </button>
          ))}
        </>
      ) : (
        <>
          <h3>Export & import</h3><p><a href="/internet/keyboard/notes">Earlier Workspace keyboard records ↗</a></p><div className="bb-data-actions"><button onClick={exportData}>Export BBoard data</button><label>Import settings<input aria-label="Import BBoard settings" type="file" accept="application/json,.json" onChange={e=>{void importData(e.target.files?.[0]);e.target.value='';}}/></label></div>{importPreview&&<section className="bb-import" aria-label="Review BBoard import"><p>{importPreview.prefs.lang} · {importPreview.clips.length} snippets · {importPreview.words.length} personal words. Applying replaces this device’s BBoard data.</p><button onClick={()=>{broken.current.clear();setPrefs(importPreview.prefs as Prefs);setText(importPreview.text);setClips(importPreview.clips);setWordsOwn(importPreview.words);setImportPreview(null);setStorageIssue('');setToast('Reviewed BBoard data applied.');}}>Apply reviewed import</button><button onClick={()=>setImportPreview(null)}>Cancel import</button></section>}
          <h3>Your privacy</h3>
          <div className="privacy-note">
            <ShieldCheck size={22} />
            <p>
              Typing stays local to this preview. Voice recognition and
              translation require deliberate activation.
            </p>
          </div>
          <Switch
            label="Private typing mode"
            help="Clear draft and clips and stop saving drafts"
            value={prefs.privateMode}
            change={privateSwitch}
          />
          <button
            className="danger"
            onClick={() => {
              if (!confirm('Clear saved draft, personal words and clips?'))
                return;
              setText('');
              setClips([]);
              setWordsOwn([]);
              ['bboard:text', 'bboard:clips', 'bboard:words'].forEach(k =>
                removeStored(k)
              );
            }}
          >
            Clear saved content <Trash2 size={17} />
          </button>
          <h3>Your Bazaara input layer</h3>
          <p>
            BBoard is shared with your Bazaara Auto app. This build connects to text fields inside those apps. System-wide input on your own OS can use the same editing model through an OS input adapter; that adapter is not included in this web package.
          </p>
        </>
      )}
    </div>
  );
  return (
    <div className={'bboard theme-' + prefs.theme}>
      <div className="app-shell">
        <aside className="sidebar">
          <button className="brand" onClick={() => setMode('abc')}>
            <span>
              <Keyboard size={24} />
            </span>
            <b>
              BBoard<i>.</i>
              <small>BY BAZAARA</small>
            </b>
          </button>
          <div className="side-label">WORKSPACE</div>
          <nav>
            <button className="selected" onClick={() => setMode('abc')}>
              <Keyboard size={18} /> Keyboard Studio
            </button>
            <button onClick={() => setMode('emoji')}>
              <Smile size={18} /> Emoji & Expressions
            </button>
            <button onClick={() => setMode('stickers')}>
              <Sparkles size={18} /> Stickers
            </button>
            <button onClick={() => setMode('clipboard')}>
              <Clipboard size={18} /> Clipboard
            </button>
            <button onClick={() => setMode('translate')}>
              <Languages size={18} /> Translate
            </button>
            <button onClick={() => settingsOpen('appearance')}>
              <Palette size={18} /> Themes & Layout
            </button>
            <button onClick={() => settingsOpen('typing')}>
              <WandSparkles size={18} /> Text Correction
            </button>
            <button onClick={() => settingsOpen('languages')}>
              <Globe2 size={18} /> Languages
            </button>
            <button onClick={() => settingsOpen('privacy')}>
              <ShieldCheck size={18} /> Privacy
            </button>
          </nav>
          <div className="side-note">
            <Sparkles size={23} />
            <b>Ideas start here.</b>
            <p>An original typing environment built for expression.</p>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <div>
              <span>BAZAARA</span>
              <ChevronDown size={14} />
              <b>Keyboard Studio</b>
            </div>
            <div>
              <span className="status">
                <i /> BAZAARA OS · WEB INTERFACE
              </span>
              <button onClick={() => settingsOpen('appearance')}>
                <Palette size={18} /> Themes
              </button>
              <button
                aria-label="Settings"
                onClick={() => settingsOpen('typing')}
              >
                <Settings2 size={19} />
              </button>
            </div>
          </header>
          <main className="content">
            <div className="intro">
              <div>
                <span className="eyebrow">
                  <Sparkles size={15} /> ORIGINAL BAZAARA EXPERIENCE
                </span>
                <h1>
                  Every thought starts <em>here.</em>
                </h1>
                <p>
                  A smarter way to type, express and create. Experience BBoard
                  with live text editing, customizable layouts and expression
                  apps.
                </p>
              </div>
              <a className="bb-return" href="/">All apps ↗</a><button className="about-btn" onClick={() => setAbout(true)}>
                <Info size={16} /> About BBoard
              </button>
            </div>
            <div className="ribbon">
              <span>
                <ShieldCheck size={16} /> Local-first typing
              </span>
              <span>
                <Globe2 size={16} /> Seven layouts
              </span>
              <span>
                <Smile size={16} /> Emoji & stickers
              </span>
              <span>
                <WandSparkles size={16} /> Correction tools
              </span>
            </div>
            <div className="columns">
              <div className="demo-col">
                <div className="column-label">
                  <b>LIVE KEYBOARD PLAYGROUND</b>
                  <span>
                    <i /> Ready for input
                  </span>
                </div>
                {storageIssue&&<p className="bb-storage-note" role="status">{storageIssue}</p>}
                <div className="phone">
                  <div className="phone-status">
                    <span>9:41</span>
                    <i />
                    <span>◕ ▰</span>
                  </div>
                  <div className="chat-head">
                    <ArrowLeft size={19} />
                    <div className="chat-avatar">
                      <FileText size={19} />
                    </div>
                    <span>
                      <b>My Notes</b>
                      <small>Personal typing space</small>
                    </span>
                    <button onClick={() => settingsOpen('typing')}>
                      <Settings2 size={20} />
                    </button>
                  </div>
                  <div className="editor">
                    <div className="editor-tag">
                      <Sparkles size={14} /> YOUR SPACE TO CREATE
                    </div>
                    <div className="hello-bubble">
                      <b>Welcome to BBoard</b>
                      <small>Try typing something below.</small>
                    </div>
                    <div className="draft">
                      <header>
                        <b>Draft</b>
                        <div>
                          <button aria-label="Undo" onClick={undo}>
                            <Undo2 size={16} />
                          </button>
                          <button aria-label="Redo" onClick={redo}>
                            <Redo2 size={16} />
                          </button>
                          <button aria-label="Copy" onClick={() => void copy()}>
                            <Copy size={16} />
                          </button>
                        </div>
                      </header>
                      <textarea
                        ref={field}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        onSelect={selection}
                        aria-label="BBoard typing editor"
                        placeholder="Type something amazing…"
                        rows={6}
                        maxLength={50000}
                      />
                      <footer>
                        <span>
                          {text.trim() ? text.trim().split(/\s+/).length : 0}{' '}
                          words · {text.length} characters
                        </span>
                        <button onClick={() => setText('')}>
                          <Trash2 size={13} /> Clear
                        </button>
                      </footer>
                    </div>
                  </div>
                  <div
                    className={
                      'keyboard samsung-look '+(prefs.floating?' is-detached ':'')+
                      (prefs.onehand
                        ? 'onehand ' + (left ? 'left' : 'right')
                        : '') +
                      (prefs.floating ? ' floating' : '')
                    }
                  >
                    <div className="samsung-toolbar" aria-label="BBoard keyboard toolbar">
                      <button className="ai-entry" title="BBoard Writing Assist" aria-label="Writing Assist" onClick={() => setWritingAssistOpen(true)}><Sparkles size={23} /></button>
                      <button title="Emoji" aria-label="Emoji" onClick={() => setMode('emoji')}><Smile size={22} /></button>
                      <button title="Translation" aria-label="Translation" onClick={() => setMode('translate')}><Languages size={22} /></button>
                      <button title="Clipboard" aria-label="Clipboard" onClick={() => setMode('clipboard')}><Clipboard size={22} /></button>
                      <button title="Keyboard settings" aria-label="Keyboard settings" onClick={() => settingsOpen('typing')}><Settings2 size={22} /></button>
                      <button title="More keyboard options" aria-label="More keyboard options" onClick={() => setKeyboardMoreOpen(value => !value)}><span style={{fontSize:23,lineHeight:1}}>···</span></button>
                    </div>
                    {keyboardMoreOpen && <div className="samsung-more">
                      <button onClick={() => setMode('stickers')}><Sparkles size={15} /> Stickers</button>
                      <button onClick={() => void copy()}><Copy size={15} /> Copy</button>
                      <button onClick={() => void paste()}><FileText size={15} /> Paste</button>
                      <button onClick={() => key('GLOBE')}><Globe2 size={15} /> Language</button>
                      <button onClick={dictation}><Mic size={15} /> Voice</button>
                      <button onClick={() => change({onehand: !prefs.onehand})}><Minimize2 size={15} /> One hand</button>
                    </div>}
                    <div className="suggestions">
                      {mode === 'abc' ? (
                        <>
                          <button
                            aria-label="Open settings"
                            onClick={() => settingsOpen('typing')}
                          >
                            <Settings2 size={18} />
                          </button>
                          <div className="suggest-items">
                            {prefs.suggestions ? (
                              suggestions().map((w, i) => (
                                <button
                                  key={i}
                                  onMouseDown={e => e.preventDefault()}
                                  onClick={() => chooseWord(w)}
                                >
                                  {w}
                                </button>
                              ))
                            ) : (
                              <span>BBoard</span>
                            )}
                          </div>
                          <button
                            aria-label="Voice typing"
                            className={dictating ? 'listening' : ''}
                            onClick={dictation}
                          >
                            <Mic size={18} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => setMode('abc')}>
                            <ArrowLeft size={18} />
                          </button>
                          <b>
                            {mode === 'sym'
                              ? 'Symbols'
                              : mode === 'emoji'
                                ? 'Emoji'
                                : mode === 'stickers'
                                  ? 'Stickers'
                                  : mode === 'clipboard'
                                    ? 'Clipboard'
                                    : 'Translate'}
                          </b>
                          <button onClick={() => setMode('abc')}>
                            <X size={17} />
                          </button>
                        </>
                      )}
                    </div>
                    <div className="quick-actions">
                      {(
                        [
                          'emoji',
                          'stickers',
                          'clipboard',
                          'translate',
                        ] as Mode[]
                      ).map(k => (
                        <button
                          className={mode === k ? 'on' : ''}
                          title={k}
                          aria-label={'Open ' + k}
                          key={k}
                          onClick={() => setMode(k)}
                        >
                          {k === 'emoji' ? (
                            <Smile size={17} />
                          ) : k === 'stickers' ? (
                            <Sparkles size={17} />
                          ) : k === 'clipboard' ? (
                            <Clipboard size={17} />
                          ) : (
                            <Languages size={17} />
                          )}
                        </button>
                      ))}
                      <button title="Copy" onClick={() => void copy()}>
                        <Copy size={17} />
                      </button>
                      <button title="Paste" onClick={() => void paste()}>
                        <FileText size={17} />
                      </button>
                      <button
                        title="Change language"
                        onClick={() => key('GLOBE')}
                      >
                        <Globe2 size={17} />
                      </button>
                    </div>
                    {mode === 'abc'
                      ? letterKeys()
                      : mode === 'sym'
                        ? symbolKeys()
                        : panel()}
                    {!['abc', 'sym'].includes(mode) && (
                      <div className="panel-footer">
                        <button onClick={() => setMode('abc')}>ABC</button>
                        <button onClick={() => setMode('sym')}>?123</button>
                        <button onClick={() => insert(' ')}>space</button>
                        <button onClick={backspace}>
                          <Delete size={17} />
                        </button>
                        <button onClick={() => insert('\n')}>↵</button>
                      </div>
                    )}
                  </div>
                  <div className="home-bar">
                    <i />
                  </div>
                </div>
                <div className="modes">
                  <button onClick={() => change({ floating: !prefs.floating })}>
                    <Move size={16} />
                    {prefs.floating ? 'Dock' : 'Float'}
                  </button>
                  <button onClick={() => change({ onehand: !prefs.onehand })}>
                    <Minimize2 size={16} />
                    {prefs.onehand ? 'Full width' : 'One hand'}
                  </button>
                  {prefs.onehand && (
                    <button onClick={() => setLeft(!left)}>Switch side</button>
                  )}
                  <button onClick={() => settingsOpen('appearance')}>
                    <Palette size={16} /> Customize
                  </button>
                </div>
              </div>
              <aside className="cards">
                <div className="card-title-row">
                  <b>PERSONALIZE YOUR EXPERIENCE</b>
                  <button onClick={() => settingsOpen('appearance')}>
                    All settings <ArrowRight size={14} />
                  </button>
                </div>
                <section className="card">
                  <div className="card-heading">
                    <span className="icon violet">
                      <Palette size={20} />
                    </span>
                    <div>
                      <b>Beautiful keyboard themes</b>
                      <small>Choose your own look.</small>
                    </div>
                  </div>
                  <div className="theme-quick">
                    {swatches.map(([id, name, gradient]) => (
                      <button
                        key={id}
                        className={prefs.theme === id ? 'selected' : ''}
                        title={name}
                        aria-label={'Choose ' + name}
                        onClick={() => change({ theme: id })}
                        style={{ background: gradient }}
                      >
                        {prefs.theme === id && <Check size={17} />}
                      </button>
                    ))}
                  </div>
                  <div className="card-foot">
                    <span>ACTIVE THEME</span>
                    <b>{swatches.find(s => s[0] === prefs.theme)?.[1]}</b>
                  </div>
                </section>
                <section className="card">
                  <div className="card-heading">
                    <span className="icon blue">
                      <Globe2 size={20} />
                    </span>
                    <div>
                      <b>Type in your language</b>
                      <small>Layouts for more expression.</small>
                    </div>
                  </div>
                  <div className="language-tags">
                    {langs.slice(0, 5).map(l => (
                      <button
                        className={prefs.lang === l ? 'selected' : ''}
                        key={l}
                        onClick={() => change({ lang: l })}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <button
                    className="card-link"
                    onClick={() => settingsOpen('languages')}
                  >
                    See all languages <ArrowRight size={16} />
                  </button>
                </section>
                <section className="card">
                  <div className="card-heading">
                    <span className="icon peach">
                      <WandSparkles size={20} />
                    </span>
                    <div>
                      <b>Better typing, your way</b>
                      <small>Simple, useful controls.</small>
                    </div>
                  </div>
                  <Switch
                    label="Auto-correction"
                    help="Fix common errors"
                    value={prefs.autocorrect}
                    change={v => change({ autocorrect: v })}
                  />
                  <Switch
                    label="Word suggestions"
                    help="Discover completions"
                    value={prefs.suggestions}
                    change={v => change({ suggestions: v })}
                  />
                  <Switch
                    label="Number row"
                    help="Numbers above keys"
                    value={prefs.numberRow}
                    change={v => change({ numberRow: v })}
                  />
                </section>
                <div className="privacy-card">
                  <ShieldCheck size={24} />
                  <div>
                    <b>Your words stay yours.</b>
                    <p>
                      Editor text and preferences stay in this browser. Private
                      mode removes stored drafts.
                    </p>
                    <button onClick={() => settingsOpen('privacy')}>
                      Explore privacy <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </aside>
            </div>
            <footer className="app-footer">
              <span>BBoard · Bazaara Keyboard</span>
              <span>Bazaara input · Studio & Auto</span>
            </footer>
          </main>
        </div>
      </div>
      {settings && (
        <div
          className="overlay"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setSettings(false);
          }}
        >
          <aside
            ref={settingsFocus as React.RefObject<HTMLElement>}
            className="settings-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard settings"
          >
            <header>
              <div>
                <small>KEYBOARD PREFERENCES</small>
                <h2>Make it yours.</h2>
              </div>
              <button
                aria-label="Close settings"
                onClick={() => setSettings(false)}
              >
                <X size={22} />
              </button>
            </header>
            <nav>
              {(['appearance', 'typing', 'languages', 'privacy'] as const).map(
                tab => (
                  <button
                    key={tab}
                    className={settingsTab === tab ? 'active' : ''}
                    onClick={() => setSettingsTab(tab)}
                  >
                    {tab[0].toUpperCase() + tab.slice(1)}
                  </button>
                )
              )}
            </nav>
            {settingsBody}
          </aside>
        </div>
      )}
      {about && (
        <div
          className="overlay"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setAbout(false);
          }}
        >
          <div ref={aboutFocus as React.RefObject<HTMLDivElement>} className="about-modal" role="dialog" aria-modal="true" aria-label="About BBoard">
            <button aria-label="Close" onClick={() => setAbout(false)}>
              <X size={20} />
            </button>
            <Keyboard size={44} />
            <h2>BBoard by Bazaara</h2>
            <p>
              Your Bazaara keyboard interface, with functional
              typing, emoji, text stickers, clipboard, language layouts, basic
              suggestions, correction, voice input where supported, and theme
              controls.
            </p>
            <p>
              BBoard connects to text fields in the integrated Bazaara apps. System-wide input needs your OS input adapter.
            </p>
            <button onClick={() => setAbout(false)}>
              Continue typing <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
      <FloatingKeyboard scope=".bboard .draft" open={prefs.floating} onOpenChange={v=>change({floating:v})} hideLauncher initialPrefs={prefs}/>
      {writingAssistOpen && <WritingAssist value={text} onInsert={insert} onReplace={result => apply(result, result.length)} onClose={() => setWritingAssistOpen(false)} />}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}
