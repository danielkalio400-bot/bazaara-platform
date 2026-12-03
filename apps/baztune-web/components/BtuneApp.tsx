'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Search,
  Library,
  Compass,
  Headphones,
  BookOpen,
  Mic2,
  Music2,
  AudioLines,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Heart,
  Plus,
  Check,
  X,
  MoreHorizontal,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ListMusic,
  ListPlus,
  Clock3,
  Download,
  Share2,
  Settings2,
  UserRound,
  Moon,
  Sparkles,
  SlidersHorizontal,
  MonitorSpeaker,
  Users,
  Copy,
  Bookmark,
  CheckCircle2,
  Trash2,
  Pencil,
  FolderPlus,
  Folder,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Zap,
  Timer,
  ShieldCheck,
  Info,
  Smartphone,
  Laptop,
  Speaker,
  CloudOff,
  RotateCcw,
} from 'lucide-react';
import './btune.css';
import BtuneUpgrade from './BtuneUpgrade';
import useAutoConnection from './useAutoConnection';
import AutoPermission from './AutoPermission';
import {APPS,appHref,configuration} from '../../../packages/smart-ui/src/registry';
import './btune-connected.css';
type View =
  | 'home'
  | 'search'
  | 'library'
  | 'playlist'
  | 'artist'
  | 'album'
  | 'liked'
  | 'podcasts'
  | 'books'
  | 'history'
  | 'settings'
  | 'mixes';
type Song = {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  cover: string;
  bpm: number;
  root: number;
  duration: number;
  lyrics: string[];
};
type Playlist = {
  id: string;
  name: string;
  description: string;
  ids: string[];
  folder: string;
};
type LibraryState = {
  liked: string[];
  followed: string[];
  playlists: Playlist[];
  folders: string[];
  recent: string[];
  podcasts: string[];
  books: string[];
};
type Prefs = {
  dark: boolean;
  volume: number;
  bass: number;
  mid: number;
  treble: number;
  autoplay: boolean;
  filter: boolean;
  compact: boolean;
  crossfade: number;
};
const img = (id: string) =>
  '/btune-art/' + id + '.jpg';
const covers = [
  img('photo-1470225620780-dba8ba36b745'),
  img('photo-1500534623283-312aade485b7'),
  img('photo-1519608487953-e999c86e7455'),
  img('photo-1516280440614-37939bbacd81'),
  img('photo-1459749411175-04bf5292ceea'),
  img('photo-1464822759023-fed622ff2c3b'),
];
const catalog: Song[] = [
  {
    id: 't1',
    title: 'Afterglow Avenue',
    artist: 'Nova Meridian',
    album: 'City of Afterglow',
    genre: 'Electronic',
    cover: covers[0],
    bpm: 112,
    root: 0,
    duration: 52,
    lyrics: [
      'Streetlights echo in the rain',
      'We follow colours into night',
      'An open sky beneath our feet',
      'The city hums in waves of light',
    ],
  },
  {
    id: 't2',
    title: 'Electric Skyline',
    artist: 'Nova Meridian',
    album: 'City of Afterglow',
    genre: 'Electronic',
    cover: covers[0],
    bpm: 125,
    root: 4,
    duration: 48,
    lyrics: [
      'Blue towers in the distance',
      'A pulse beyond the midnight',
      'We draw a map in motion',
      'Electric colours on the skyline',
    ],
  },
  {
    id: 't3',
    title: 'Quiet Motion',
    artist: 'Nova Meridian',
    album: 'City of Afterglow',
    genre: 'Electronic',
    cover: covers[0],
    bpm: 102,
    root: 7,
    duration: 56,
    lyrics: [
      'Soft air carries the moment',
      'No hurry in the evening',
      'The daylight turns to silver',
      'And all the noise is leaving',
    ],
  },
  {
    id: 't4',
    title: 'Golden Hour',
    artist: 'Sora Vale',
    album: 'Sunlit Letters',
    genre: 'Chill',
    cover: covers[1],
    bpm: 86,
    root: 2,
    duration: 59,
    lyrics: [
      'A little sunlight on the wall',
      'The afternoon is standing still',
      'A quiet road beyond the hills',
      'Today is ours to hold',
    ],
  },
  {
    id: 't5',
    title: 'Soft Landing',
    artist: 'Sora Vale',
    album: 'Sunlit Letters',
    genre: 'Chill',
    cover: covers[1],
    bpm: 78,
    root: 5,
    duration: 63,
    lyrics: [
      'The clouds are moving slowly',
      'A softer place to be',
      'We let the world keep turning',
      'And land where we are free',
    ],
  },
  {
    id: 't6',
    title: 'Morning Drift',
    artist: 'Sora Vale',
    album: 'Sunlit Letters',
    genre: 'Chill',
    cover: covers[1],
    bpm: 94,
    root: 9,
    duration: 50,
    lyrics: [
      'Clear windows and warm coffee',
      'The first train rolls away',
      'Our worries seem much smaller',
      'At the beginning of the day',
    ],
  },
  {
    id: 't7',
    title: 'Midnight Signal',
    artist: 'Kairo Pulse',
    album: 'Frequency Zero',
    genre: 'Dance',
    cover: covers[2],
    bpm: 132,
    root: 3,
    duration: 45,
    lyrics: [
      'A signal through the city',
      'We rise above the noise',
      'A thousand lights in motion',
      'We find a brand new voice',
    ],
  },
  {
    id: 't8',
    title: 'Velocity',
    artist: 'Kairo Pulse',
    album: 'Frequency Zero',
    genre: 'Dance',
    cover: covers[2],
    bpm: 138,
    root: 6,
    duration: 47,
    lyrics: [
      'Forward into open space',
      'Catch the rhythm of the night',
      'Moving faster than a thought',
      'A flash of electric light',
    ],
  },
  {
    id: 't9',
    title: 'First Contact',
    artist: 'Kairo Pulse',
    album: 'Frequency Zero',
    genre: 'Dance',
    cover: covers[2],
    bpm: 126,
    root: 11,
    duration: 51,
    lyrics: [
      'A spark across the silence',
      'New horizons in our eyes',
      'A different kind of sunrise',
      'Across a silver sky',
    ],
  },
  {
    id: 't10',
    title: 'Ocean Letters',
    artist: 'Mira Sol',
    album: 'Coastal Notes',
    genre: 'Indie',
    cover: covers[3],
    bpm: 98,
    root: 1,
    duration: 61,
    lyrics: [
      'The waves return our letters',
      'To shore and back again',
      'The coastline holds our stories',
      'Like footprints in the sand',
    ],
  },
  {
    id: 't11',
    title: 'Blue Lantern',
    artist: 'Mira Sol',
    album: 'Coastal Notes',
    genre: 'Indie',
    cover: covers[3],
    bpm: 92,
    root: 8,
    duration: 55,
    lyrics: [
      'A lantern by the water',
      'A path beneath the stars',
      'I watch the evening settle',
      'And wonder where you are',
    ],
  },
  {
    id: 't12',
    title: 'Paper Skies',
    artist: 'Mira Sol',
    album: 'Coastal Notes',
    genre: 'Indie',
    cover: covers[3],
    bpm: 104,
    root: 10,
    duration: 54,
    lyrics: [
      'We fold the maps of yesterday',
      'And let the pages fly',
      'A hundred little daydreams',
      'Unfold across the sky',
    ],
  },
  {
    id: 't13',
    title: 'The Long Way Home',
    artist: 'Ayo Bloom',
    album: 'Rhythm & Roots',
    genre: 'Afrobeats',
    cover: covers[4],
    bpm: 108,
    root: 0,
    duration: 55,
    lyrics: [
      'The road sings with the evening',
      'The city lights are kind',
      'A rhythm in the footsteps',
      'A melody in mind',
    ],
  },
  {
    id: 't14',
    title: 'Palm Tree Breeze',
    artist: 'Ayo Bloom',
    album: 'Rhythm & Roots',
    genre: 'Afrobeats',
    cover: covers[4],
    bpm: 114,
    root: 5,
    duration: 48,
    lyrics: [
      'The warm breeze rolls through Lagos',
      'Bright laughter fills the air',
      'We dance beyond the daylight',
      'With music everywhere',
    ],
  },
  {
    id: 't15',
    title: 'Sunset Market',
    artist: 'Ayo Bloom',
    album: 'Rhythm & Roots',
    genre: 'Afrobeats',
    cover: covers[4],
    bpm: 106,
    root: 7,
    duration: 52,
    lyrics: [
      'The streets are full of colours',
      'As daylight fades to gold',
      'Every passing moment',
      'Becomes a story told',
    ],
  },
  {
    id: 't16',
    title: 'Starlight Library',
    artist: 'Echo Atlas',
    album: 'Quiet Constellations',
    genre: 'Focus',
    cover: covers[5],
    bpm: 72,
    root: 2,
    duration: 66,
    lyrics: [
      'A constellation on the ceiling',
      'A chapter left to write',
      'The universe is listening',
      'To echoes of the night',
    ],
  },
  {
    id: 't17',
    title: 'Cloud Architecture',
    artist: 'Echo Atlas',
    album: 'Quiet Constellations',
    genre: 'Focus',
    cover: covers[5],
    bpm: 76,
    root: 4,
    duration: 64,
    lyrics: [
      'Quiet thoughts like clouds',
      'Across a winter sky',
      'A little room for wonder',
      'As the hours drift by',
    ],
  },
  {
    id: 't18',
    title: 'Glass Horizons',
    artist: 'Echo Atlas',
    album: 'Quiet Constellations',
    genre: 'Focus',
    cover: covers[5],
    bpm: 81,
    root: 9,
    duration: 62,
    lyrics: [
      'I can see the horizon',
      'Through the glass and blue',
      'A world of little chances',
      'And everything anew',
    ],
  },
];
const artists = [...new Set(catalog.map(t => t.artist))];
const albums = [...new Set(catalog.map(t => t.album))];
const genres = [
  { name: 'Afrobeats', color: '#bf416c', cover: covers[4] },
  { name: 'Dance', color: '#7450bd', cover: covers[2] },
  { name: 'Chill', color: '#4674ac', cover: covers[1] },
  { name: 'Focus', color: '#456986', cover: covers[5] },
  { name: 'Indie', color: '#b47754', cover: covers[3] },
  { name: 'Electronic', color: '#914f94', cover: covers[0] },
];
const podcasts = [
  {
    id: 'e1',
    title: 'Building a Creative Routine',
    show: 'The Better Days Show',
    type: 'Lifestyle',
    cover: img('photo-1478737270239-2f02b77fc618'),
    text: 'Welcome to this original BTune sample. Creativity can grow from quiet moments. Start with a question, a blank page, or a walk around your neighbourhood. There is no single right routine. The aim is to remain curious.',
  },
  {
    id: 'e2',
    title: 'The Future of African Music',
    show: 'Sound & Stories',
    type: 'Culture',
    cover: img('photo-1590602847861-f357a9332bbc'),
    text: 'In this original audio sample, we explore the many musical traditions and new sounds developing across Africa. Music can connect ideas, people, and places.',
  },
  {
    id: 'e3',
    title: 'The Space Around Us',
    show: 'Curious Universe',
    type: 'Science',
    cover: img('photo-1446776811953-b23d57bd21aa'),
    text: 'Our solar system is a tiny corner of a remarkable galaxy. Every planet has a unique story. The distances between our neighbouring worlds are extraordinary.',
  },
  {
    id: 'e4',
    title: 'Learning How to Learn',
    show: 'Mind Matters',
    type: 'Education',
    cover: img('photo-1497633762265-9d179a990aa6'),
    text: 'Learning is more than repeating information. It means questioning, understanding, testing recall, and revisiting ideas. Small, focused sessions can make study more productive.',
  },
];
const books = [
  {
    id: 'b1',
    title: 'Atlas of Small Adventures',
    author: 'BTune Originals',
    cover: img('photo-1464822759023-fed622ff2c3b'),
    type: 'Travel fiction',
    text: 'In a town near a great valley, a traveler opened an old map. The roads were unfamiliar, but the morning light made them inviting. It was time to discover what lay beyond the hills.',
  },
  {
    id: 'b2',
    title: 'The Art of Curiosity',
    author: 'BTune Originals',
    cover: img('photo-1497633762265-9d179a990aa6'),
    type: 'Personal growth',
    text: 'Curiosity begins when we notice something ordinary and ask why. Every new question offers another way of understanding the world.',
  },
  {
    id: 'b3',
    title: 'Moonlight in Motion',
    author: 'BTune Originals',
    cover: img('photo-1519608487953-e999c86e7455'),
    type: 'Fiction',
    text: 'The last train crossed the river just as the lights came on. Through the window, Mara watched the buildings turn from grey to gold.',
  },
];
const defaults: LibraryState = {
  liked: ['t13', 't1', 't4', 't16'],
  followed: ['Ayo Bloom', 'Nova Meridian'],
  playlists: [
    {
      id: 'p1',
      name: 'Late Night Drive',
      description: 'For the city after dark',
      ids: ['t1', 't2', 't7', 't9'],
      folder: 'My mixes',
    },
    {
      id: 'p2',
      name: 'Soft Sunday',
      description: 'Slow down and breathe',
      ids: ['t4', 't5', 't6', 't16'],
      folder: 'My mixes',
    },
    {
      id: 'p3',
      name: 'Afro Energy',
      description: 'Bright and vibrant rhythms',
      ids: ['t13', 't14', 't15'],
      folder: '',
    },
  ],
  folders: ['My mixes'],
  recent: [],
  podcasts: [],
  books: [],
};
const prefDefaults: Prefs = {
  dark: true,
  volume: 0.48,
  bass: 0,
  mid: 0,
  treble: 0,
  autoplay: true,
  filter: true,
  compact: false,
  crossfade: 0,
};
const load = <T,>(key: string, fallback: T): T => {
  try {
    const val = localStorage.getItem(key);
    return val ? (JSON.parse(val) as T) : fallback;
  } catch {
    return fallback;
  }
};
const get = (id: string) => catalog.find(t => t.id === id) || catalog[0];
const formatTime = (n: number) =>
  Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
const semitones = [0, 2, 4, 5, 7, 9, 11];
const freq = (root: number, idx: number) =>
  110 *
  Math.pow(
    2,
    (root + semitones[((idx % 7) + 7) % 7] + Math.floor(idx / 7) * 12) / 12
  );
type Nodes = {
  ctx: AudioContext;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  volume: GainNode;
};
function synth(nodes: Nodes, song: Song, step: number) {
  const t = nodes.ctx.currentTime + 0.02;
  const patterns: Record<string, number[]> = {
    Electronic: [0, 4, 7, 4, 2, 5, 7, 5],
    Chill: [0, 2, 4, 2, 5, 4, 2, 0],
    Dance: [0, 4, 7, 9, 7, 4, 2, 5],
    Indie: [0, 2, 5, 4, 2, 0, 4, 5],
    Afrobeats: [0, 4, 2, 5, 7, 5, 4, 2],
    Focus: [0, 2, 4, 2, 0, 4, 5, 2],
  };
  const melody = patterns[song.genre] || patterns.Chill;
  const note = (
    f: number,
    length: number,
    amplitude: number,
    type: OscillatorType
  ) => {
    const osc = nodes.ctx.createOscillator(),
      env = nodes.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(amplitude, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env);
    env.connect(nodes.low);
    osc.start(t);
    osc.stop(t + length + 0.04);
  };
  if (step % 2 === 0)
    note(
      freq(song.root, melody[step % 8] + 7),
      0.24,
      0.075,
      song.genre === 'Focus' ? 'sine' : 'triangle'
    );
  if (step % 4 === 0) {
    note(
      freq(song.root, melody[Math.floor(step / 4) % 8] - 7),
      0.41,
      0.085,
      'sine'
    );
    note(57, 0.1, 0.11, 'sine');
  }
  if (step % 4 === 2) note(350, 0.05, 0.02, 'triangle');
}
function wavDemo(song: Song) {
  const sr = 16000,
    len = sr * 8,
    bytes = new ArrayBuffer(44 + len * 2),
    d = new DataView(bytes);
  const word = (pos: number, txt: string) => {
    for (let i = 0; i < txt.length; i++) d.setUint8(pos + i, txt.charCodeAt(i));
  };
  word(0, 'RIFF');
  d.setUint32(4, 36 + len * 2, true);
  word(8, 'WAVE');
  word(12, 'fmt ');
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, sr, true);
  d.setUint32(28, sr * 2, true);
  d.setUint16(32, 2, true);
  d.setUint16(34, 16, true);
  word(36, 'data');
  d.setUint32(40, len * 2, true);
  const steps = [0, 4, 7, 4, 2, 5, 7, 5],
    beat = 60 / song.bpm / 2;
  for (let i = 0; i < len; i++) {
    const t = i / sr,
      step = Math.floor(t / beat),
      part = t % beat,
      f = freq(song.root, steps[step % 8] + 7);
    const env = Math.min(1, part / 0.02) * Math.exp(-part * 5);
    const v =
      Math.sin(2 * Math.PI * f * t) * 0.2 * env +
      Math.sin(2 * Math.PI * freq(song.root, 0) * t) * 0.12;
    d.setInt16(
      44 + i * 2,
      Math.round(Math.max(-1, Math.min(1, v)) * 32767),
      true
    );
  }
  const u = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = 'BTune-' + song.id + '-original-demo.wav';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 7000);
}
export default function BtuneApp() {
  const [data, setData] = useState<LibraryState>(() =>
    load('btune:library', defaults)
  );
  const [prefs, setPrefs] = useState<Prefs>(() =>
    load('btune:settings', prefDefaults)
  );
  const [username, setUsername] = useState(() =>
    load('btune:username', 'Your Space')
  );
  const [page, setPage] = useState<View>('home');
  const [mobileSheet, setMobileSheet] = useState<'none' | 'premium' | 'create'>('none');
  const [selected, setSelected] = useState('t13');
  const [list, setList] = useState<string[]>(['t13', 't14', 't15', 't1', 't4']);
  const [activePlaylist, setActivePlaylist] = useState('p1');
  const [activeAlbum, setActiveAlbum] = useState('Rhythm & Roots');
  const [activeArtist, setActiveArtist] = useState('Ayo Bloom');
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [autoFocus,setAutoFocus]=useState<'none'|'duck'|'interrupt'>('none');
  const autoFocusRef=useRef<'none'|'duck'|'interrupt'>('none'),focusResume=useRef(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off');
  const [panel, setPanel] = useState<
    'none' | 'queue' | 'lyrics' | 'devices' | 'dj' | 'jam'
  >('none');
  const [dialog, setDialog] = useState<
    'none' | 'create' | 'edit' | 'folder' | 'add' | 'sleep' | 'share'
  >('none');
  const [playlistName, setPlaylistName] = useState('');
  const [playlistDescription, setPlaylistDescription] = useState('');
  const [folderName, setFolderName] = useState('');
  const [pendingSong, setPendingSong] = useState('t13');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [toast, setToast] = useState('');
  const [mobileFull, setMobileFull] = useState(false);
  const [narrating, setNarrating] = useState('');
  const [sleep, setSleep] = useState(0);
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const [jamCode, setJamCode] = useState('');
  const [djInput, setDjInput] = useState('');
  const [djMessage, setDjMessage] = useState(
    'Describe a mood to build a local, rule-based mix.'
  );
  const [libraryFilter, setLibraryFilter] = useState('All');
  const audio = useRef<Nodes | null>(null);
  const step = useRef(0),
    sec = useRef(0),
    playRef = useRef(false);
  const selectedRef = useRef(selected),
    listRef = useRef(list),
    shuffleRef = useRef(shuffle),
    repeatRef = useRef(repeat),
    prefsRef = useRef(prefs),
    nextRef = useRef<() => void>(() => {});
  const current = get(selected);
  const playlist = data.playlists.find(p => p.id === activePlaylist);
  useEffect(() => {
    localStorage.setItem('btune:library', JSON.stringify(data));
  }, [data]);
  useEffect(() => {
    localStorage.setItem('btune:settings', JSON.stringify(prefs));
    prefsRef.current = prefs;
  }, [prefs]);
  useEffect(() => {
    localStorage.setItem('btune:username', JSON.stringify(username));
  }, [username]);
  useEffect(() => {
    selectedRef.current = selected;
    step.current = 0;
    sec.current = 0;
    setElapsed(0);
  }, [selected]);
  useEffect(() => {
    listRef.current = list;
  }, [list]);
  useEffect(() => {
    shuffleRef.current = shuffle;
    repeatRef.current = repeat;
  }, [shuffle, repeat]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const n = audio.current;
    if (!n) return;
    n.volume.gain.setTargetAtTime(
      playing ? prefs.volume * (autoFocus==='duck'?.22:1) : 0,
      n.ctx.currentTime,
      0.025
    );
    n.low.gain.value = prefs.bass;
    n.mid.gain.value = prefs.mid;
    n.high.gain.value = prefs.treble;
  }, [prefs, playing,autoFocus]);
  useEffect(() => {
    if (!playing || !audio.current) return;
    const interval = 60000 / current.bpm / 2;
    const timer = setInterval(() => {
      if (!playRef.current || !audio.current) return;
      synth(audio.current, get(selectedRef.current), step.current++);
      sec.current += interval / 1000;
      const c = get(selectedRef.current);
      if (sec.current >= c.duration) {
        if (repeatRef.current === 'one') {
          sec.current = 0;
          step.current = 0;
          setElapsed(0);
        } else nextRef.current();
      } else setElapsed(sec.current);
    }, interval);
    return () => clearInterval(timer);
  }, [playing, selected, current.bpm]);
  useEffect(() => {
    if (!sleepAt) return;
    const timer = setInterval(() => {
      if (Date.now() >= sleepAt) {
        pause();
        setSleepAt(null);
        setSleep(0);
        setToast('Sleep timer finished');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepAt]);
  useEffect(
    () => () => {
      void audio.current?.ctx.close();
      window.speechSynthesis?.cancel();
    },
    []
  );
  function prepareAudio() {
    try {
      if (!audio.current) {
        const ctx = new AudioContext(),
          low = ctx.createBiquadFilter(),
          mid = ctx.createBiquadFilter(),
          high = ctx.createBiquadFilter(),
          volume = ctx.createGain();
        low.type = 'lowshelf';
        low.frequency.value = 280;
        mid.type = 'peaking';
        mid.frequency.value = 1200;
        high.type = 'highshelf';
        high.frequency.value = 3700;
        low.connect(mid);
        mid.connect(high);
        high.connect(volume);
        volume.connect(ctx.destination);
        audio.current = { ctx, low, mid, high, volume };
      }
      void audio.current.ctx.resume();
      return true;
    } catch {
      setToast('Your browser does not support Web Audio playback.');
      return false;
    }
  }
  function pause() {
    focusResume.current=false;
    playRef.current = false;
    setPlaying(false);
    if (audio.current)
      audio.current.volume.gain.setTargetAtTime(
        0,
        audio.current.ctx.currentTime,
        0.025
      );
  }
  function resume() {
    if(autoFocusRef.current==='interrupt'){focusResume.current=false;setToast('Playback is paused for Auto audio.');return;}
    if (!prepareAudio()) return;
    playRef.current = true;
    setPlaying(true);
    if (audio.current)
      audio.current.volume.gain.setTargetAtTime(
        prefs.volume * (autoFocusRef.current==='duck'?.22:1),
        audio.current.ctx.currentTime,
        0.025
      );
  }
  function toggle() {
    playRef.current ? pause() : resume();
  }
  function play(id: string, source?: string[]) {
    if (source?.length) {
      setList(source);
      listRef.current = source;
    } else if (!listRef.current.includes(id)) {
      setList(q => [...q, id]);
      listRef.current = [...listRef.current, id];
    }
    if (id !== selectedRef.current) {
      selectedRef.current = id;
      setSelected(id);
    } else {
      step.current = 0;
      sec.current = 0;
      setElapsed(0);
    }
    if (Number(localStorage.getItem('btune:private-until') || '0') <= Date.now()) {
      setData(s => ({
        ...s,
        recent: [id, ...s.recent.filter(x => x !== id)].slice(0, 30),
      }));
    }
    resume();
  }
  function next() {
    const q = listRef.current,
      index = q.indexOf(selectedRef.current);
    let id: string | undefined;
    if (shuffleRef.current && q.length > 1) {
      const remaining = q.filter(x => x !== selectedRef.current);
      id = remaining[Math.floor(Math.random() * remaining.length)];
    } else if (index < q.length - 1) id = q[index + 1];
    else if (repeatRef.current === 'all') id = q[0];
    else if (prefsRef.current.autoplay)
      id =
        catalog[
          (catalog.findIndex(t => t.id === selectedRef.current) + 1) %
            catalog.length
        ].id;
    if (id) {
      selectedRef.current = id;
      setSelected(id);
      if (Number(localStorage.getItem('btune:private-until') || '0') <= Date.now()) {
        setData(s => ({
          ...s,
          recent: [id, ...s.recent.filter(x => x !== id)].slice(0, 30),
        }));
      }
    } else pause();
  }
  nextRef.current = next;
  function prev() {
    if (sec.current > 3) {
      seek(0);
      return;
    }
    play(list[Math.max(0, list.indexOf(selected) - 1)] || 't1');
  }
  function seek(n: number) {
    sec.current = Math.max(0, Math.min(n, current.duration));
    setElapsed(sec.current);
    step.current = Math.floor(sec.current / (60 / current.bpm / 2));
  }
  function like(id: string) {
    setData(s => ({
      ...s,
      liked: s.liked.includes(id)
        ? s.liked.filter(x => x !== id)
        : [...s.liked, id],
    }));
  }
  function follow(name: string) {
    setData(s => ({
      ...s,
      followed: s.followed.includes(name)
        ? s.followed.filter(x => x !== name)
        : [...s.followed, name],
    }));
  }
  function to(v: View) {
    setPage(v);
    setPanel('none');
    setMobileFull(false);
    document
      .getElementById('scroll-area')
      ?.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function albumPage(name: string) {
    setActiveAlbum(name);
    to('album');
  }
  function artistPage(name: string) {
    setActiveArtist(name);
    to('artist');
  }
  function playlistPage(id: string) {
    setActivePlaylist(id);
    to('playlist');
  }
  function create() {
    if (!playlistName.trim()) {
      setToast('Enter a playlist name.');
      return;
    }
    const id = 'p' + Date.now();
    setData(s => ({
      ...s,
      playlists: [
        ...s.playlists,
        {
          id,
          name: playlistName.trim(),
          description: playlistDescription.trim(),
          ids: [],
          folder: '',
        },
      ],
    }));
    setDialog('none');
    playlistPage(id);
    setToast('Playlist created');
  }
  function edit() {
    if (!playlistName.trim()) return;
    setData(s => ({
      ...s,
      playlists: s.playlists.map(p =>
        p.id === activePlaylist
          ? {
              ...p,
              name: playlistName.trim(),
              description: playlistDescription.trim(),
            }
          : p
      ),
    }));
    setDialog('none');
  }
  function add(id: string, pid: string) {
    setData(s => ({
      ...s,
      playlists: s.playlists.map(p =>
        p.id === pid
          ? { ...p, ids: p.ids.includes(id) ? p.ids : [...p.ids, id] }
          : p
      ),
    }));
    setDialog('none');
    setToast('Added to playlist');
  }
  function rm(id: string) {
    setData(s => ({
      ...s,
      playlists: s.playlists.map(p =>
        p.id === activePlaylist ? { ...p, ids: p.ids.filter(x => x !== id) } : p
      ),
    }));
  }
  function move(id: string, delta: number) {
    setData(s => ({
      ...s,
      playlists: s.playlists.map(p => {
        if (p.id !== activePlaylist) return p;
        const arr = [...p.ids],
          i = arr.indexOf(id),
          j = i + delta;
        if (i >= 0 && j >= 0 && j < arr.length)
          [arr[i], arr[j]] = [arr[j], arr[i]];
        return { ...p, ids: arr };
      }),
    }));
  }
  function newFolder() {
    if (!folderName.trim()) return;
    setData(s => ({
      ...s,
      folders: s.folders.includes(folderName.trim())
        ? s.folders
        : [...s.folders, folderName.trim()],
    }));
    setDialog('none');
    setFolderName('');
    setToast('Folder created');
  }
  function narrate(text: string, id: string) {
    if (!('speechSynthesis' in window)) {
      setToast('Text-to-speech is not available in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    if (narrating === id) {
      setNarrating('');
      return;
    }
    pause();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.96;
    u.onend = () => setNarrating('');
    u.onerror = () => setNarrating('');
    setNarrating(id);
    window.speechSynthesis.speak(u);
  }
  function dj() {
    const q = djInput.toLowerCase();
    const genre =
      genres.find(g => q.includes(g.name.toLowerCase()))?.name ||
      (q.includes('study') ? 'Focus' : q.includes('party') ? 'Dance' : 'Chill');
    const ids = catalog.filter(t => t.genre === genre).map(t => t.id);
    setDjMessage(
      'A ' +
        genre +
        ' mix of ' +
        ids.length +
        ' original tracks is ready. This is a rules-based preview, not a connected AI assistant.'
    );
    if (ids.length) play(ids[0], ids);
    setDjInput('');
  }
  const recommended = [...catalog]
    .sort(
      (a, b) =>
        data.liked.filter(id => get(id).genre === b.genre).length -
        data.liked.filter(id => get(id).genre === a.genre).length
    )
    .slice(0, 8);
  const results = catalog.filter(t =>
    (t.title + ' ' + t.artist + ' ' + t.album + ' ' + t.genre)
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  const resultsArtists = artists.filter(a =>
    a.toLowerCase().includes(query.toLowerCase())
  );
  const resultsPodcasts = podcasts.filter(e =>
    (e.title + ' ' + e.show + ' ' + e.type)
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  const resultsBooks = books.filter(e =>
    (e.title + ' ' + e.type).toLowerCase().includes(query.toLowerCase())
  );
  const selectedList =
    page === 'liked'
      ? catalog.filter(t => data.liked.includes(t.id))
      : page === 'playlist'
        ? playlist?.ids.map(get) || []
        : page === 'artist'
          ? catalog.filter(t => t.artist === activeArtist)
          : page === 'album'
            ? catalog.filter(t => t.album === activeAlbum)
            : [];
  const selectedTitle =
    page === 'liked'
      ? 'Liked Songs'
      : page === 'playlist'
        ? playlist?.name || 'Playlist'
        : page === 'artist'
          ? activeArtist
          : activeAlbum;
  const selectedDesc =
    page === 'liked'
      ? 'Your favourites'
      : page === 'playlist'
        ? playlist?.description || 'Your playlist'
        : page === 'artist'
          ? 'Original demo artist'
          : 'Original BTune album';
  const selectedCover = selectedList[0]?.cover || covers[2];
  const time = new Date().getHours();
  const dayGenre = time < 11 ? 'Chill' : time < 18 ? 'Afrobeats' : 'Focus';
  function Row({
    song,
    index,
    editable = false,
  }: {
    song: Song;
    index: number;
    editable?: boolean;
  }) {
    return (
      <div
        className={
          'song-row' + (selected === song.id && playing ? ' current-song' : '')
        }
        key={song.id}
      >
        <button
          className="row-number"
          aria-label={'Play ' + song.title}
          onClick={() => play(song.id)}
        >
          {selected === song.id && playing ? (
            <AudioLines size={16} />
          ) : (
            index + 1
          )}
        </button>
        <button className="row-name" onClick={() => play(song.id)}>
          <img src={song.cover} alt="" />
          <span>
            <b>{song.title}</b>
            <small>{song.artist}</small>
          </span>
        </button>
        <button className="row-album" onClick={() => albumPage(song.album)}>
          {song.album}
        </button>
        <small className="duration">{formatTime(song.duration)}</small>
        <div className="song-actions">
          <button
            aria-label={'Like ' + song.title}
            className={data.liked.includes(song.id) ? 'active' : ''}
            onClick={() => like(song.id)}
          >
            <Heart
              size={17}
              fill={data.liked.includes(song.id) ? 'currentColor' : 'none'}
            />
          </button>
          {editable && (
            <>
              <button aria-label="Move up" onClick={() => move(song.id, -1)}>
                <ArrowUp size={15} />
              </button>
              <button aria-label="Move down" onClick={() => move(song.id, 1)}>
                <ArrowDown size={15} />
              </button>
              <button aria-label="Remove song" onClick={() => rm(song.id)}>
                <Trash2 size={15} />
              </button>
            </>
          )}
          <button
            aria-label={'Add ' + song.title + ' to playlist'}
            onClick={() => {
              setPendingSong(song.id);
              setDialog('add');
            }}
          >
            <ListPlus size={18} />
          </button>
          <button
            aria-label={'Add ' + song.title + ' to queue'}
            onClick={() => {
              setList(q => [...q, song.id]);
              setToast('Added to queue');
            }}
          >
            <Plus size={17} />
          </button>
        </div>
      </div>
    );
  }
  function Art({ name }: { name: string }) {
    const artist = catalog.find(t => t.album === name) || catalog[0];
    return (
      <button className="art-card" onClick={() => albumPage(name)}>
        <span>
          <img src={artist.cover} alt={name} />
          <i
            onClick={e => {
              e.stopPropagation();
              const ids = catalog.filter(t => t.album === name).map(t => t.id);
              play(ids[0], ids);
            }}
          >
            <Play size={22} fill="currentColor" />
          </i>
        </span>
        <b>{name}</b>
        <small>{artist.artist} · Album</small>
      </button>
    );
  }
  function heading(title: string, subtitle?: string, action?: () => void) {
    return (
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action && (
          <button onClick={action}>
            Show all <ChevronRight size={16} />
          </button>
        )}
      </div>
    );
  }
  function cardGroup(names: string[]) {
    return (
      <div className="art-grid">
        {names.map(name => (
          <Art name={name} key={name} />
        ))}
      </div>
    );
  }
  function changeAutoFocus(mode:'none'|'duck'|'interrupt'){const previous=autoFocusRef.current;autoFocusRef.current=mode;setAutoFocus(mode);if(mode==='interrupt'&&previous!=='interrupt'){const wasPlaying=playRef.current;pause();focusResume.current=wasPlaying;}else if(mode!=='interrupt'&&previous==='interrupt'&&focusResume.current){focusResume.current=false;resume();}}
  const autoConnection=useAutoConnection({id:current.id,title:current.title,artist:current.artist,playing,elapsed:Math.min(elapsed,current.duration),duration:current.duration,volume:prefs.volume,shuffle,repeat},{play:resume,pause,next,previous:prev,seek,volume:value=>setPrefs(s=>({...s,volume:value})),shuffle:value=>setShuffle(value),repeat:value=>setRepeat(value),focus:changeAutoFocus,unlock:prepareAudio});
  const autoApp=APPS.find(a=>a.slug==='auto')!;
  const autoURL=typeof window!=='undefined'?appHref(autoApp,configuration(),window.location):'';
  const workspaceURL=typeof window!=='undefined'?appHref(APPS.find(a=>a.slug==='workspace')!,configuration(),window.location):'';
  return (
    <div
      className={
        'btune page-'+page +
        (prefs.dark ? ' dark' : '') +
        (prefs.compact ? ' compact' : '')
      }
    >
      {autoConnection.request&&<AutoPermission notice={autoConnection.notice} origin={autoConnection.request.origin} onApprove={autoConnection.approve} onDecline={autoConnection.disconnect}/>}
      <header className="mobile-head">
        <span className="mobile-brand">
          <AudioLines size={24} /> BTune<span>.</span>
        </span>
        <button aria-label="Settings" onClick={() => to('settings')}>
          <Settings2 size={21} />
        </button>
      </header>
      <div className="layout">
        <aside className="sidebar">
          <button className="wordmark" onClick={() => to('home')}>
            <span className="brand-mark">
              <AudioLines size={26} />
            </span>
            <span>
              BTune<span className="dot">.</span>
              <small>BY BAZAARA</small>
            </span>
          </button>
          <div className="nav-label">DISCOVER</div>
          <nav>
            {(
              [
                { id: 'home', label: 'Home', icon: Home },
                { id: 'search', label: 'Search', icon: Search },
                { id: 'mixes', label: 'Made for you', icon: Sparkles },
                { id: 'podcasts', label: 'Podcasts', icon: Mic2 },
                { id: 'books', label: 'Audiobooks', icon: BookOpen },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                className={page === id ? 'selected' : ''}
                key={id}
                onClick={() => to(id)}
              >
                <Icon size={20} /> {label}
              </button>
            ))}
          </nav>
          <div className="sidebar-line" />
          <div className="nav-label library-label">
            YOUR LIBRARY{' '}
            <button
              title="Create playlist"
              aria-label="Create playlist"
              onClick={() => {
                setPlaylistName('');
                setPlaylistDescription('');
                setDialog('create');
              }}
            >
              <Plus size={18} />
            </button>
          </div>
          <nav>
            <button
              className={page === 'library' ? 'selected' : ''}
              onClick={() => to('library')}
            >
              <Library size={20} /> Your Library
            </button>
            <button
              className={page === 'liked' ? 'selected' : ''}
              onClick={() => to('liked')}
            >
              <Heart size={20} /> Liked Songs
            </button>
            <button
              className={page === 'history' ? 'selected' : ''}
              onClick={() => to('history')}
            >
              <Clock3 size={20} /> Recently Played
            </button>
          </nav>
          <div className="mini-library">
            {data.playlists.map(p => (
              <button key={p.id} onClick={() => playlistPage(p.id)}>
                <img src={get(p.ids[0] || 't1').cover} alt="" />
                <span>
                  <b>{p.name}</b>
                  <small>{p.ids.length} tracks · Playlist</small>
                </span>
              </button>
            ))}
          </div>
          <div className="sidebar-foot">
            <a className="bt-account-library" href="/account-library"><CloudOff size={17}/>Account library <ArrowRight size={15}/></a>
            <button onClick={() => to('settings')}>
              <Settings2 size={18} /> Settings
            </button>
            <span>
              <ShieldCheck size={14} /> Original demo catalog
            </span>
          </div>
        </aside>
        <main id="scroll-area" className="main">
          <BtuneUpgrade
            page={page}
            name={username}
            onName={setUsername}
            prefs={prefs}
            onPrefs={patch => setPrefs(s => ({...s,...patch}))}
            recent={data.recent.map(songId => get(songId))}
            likes={data.liked.length}
            playlistCount={data.playlists.length}
            onNavigate={to}
            onPlay={play}
            onNewPlaylist={() => {
              setPlaylistName('');
              setPlaylistDescription('');
              setDialog('create');
            }}
            onNewFolder={() => {
              setFolderName('');
              setDialog('folder');
            }}
            autoConnected={autoConnection.connected}
            onDisconnectAuto={autoConnection.disconnect}
            autoURL={autoURL}
            workspaceURL={workspaceURL}
            requestedSheet={mobileSheet}
            onRequestedSheet={setMobileSheet}
          />
          <div className="main-top">
            <div className="history-arrows">
              <button aria-label="Home" onClick={() => to('home')}>
                <ChevronLeft size={20} />
              </button>
              <button aria-label="Search" onClick={() => to('search')}>
                <ChevronRight size={20} />
              </button>
            </div>
            <button className="bt-header-search" onClick={()=>to('search')}><Search size={17}/><span>What do you want to listen to?</span><small>SEARCH</small></button>
            <div className="top-chip">
              <Sparkles size={13} /> BTUNE LAB
            </div>
            <div className="top-tools">{workspaceURL&&<a className="bt-all-apps" href={workspaceURL}>All apps <ArrowRight size={14}/></a>}
              <button title="BTune DJ" onClick={() => setPanel('dj')}>
                <Zap size={18} />
              </button>
              <button title="History" onClick={() => to('history')}>
                <Clock3 size={18} />
              </button>
              <button className="user" onClick={() => to('settings')}>
                <UserRound size={16} /> {username} <ChevronDown size={14} />
              </button>
            </div>
          </div>
          {autoConnection.connected&&<div className="bt-auto-connected" role="status"><CarFrontIcon/><span><strong>Auto linked</strong><small>Approval saved with BazID when signed in. Playback stays in BTune.</small></span><button onClick={autoConnection.disconnect}>Disconnect</button></div>}
          <div className="content">
            {page === 'home' && (
              <>
                <div className="hero">
                  <div className="hero-text">
                    <span className="eyebrow">
                      <Sparkles size={14} /> FEEL EVERYTHING
                    </span>
                    <h1>
                      {time < 12
                        ? 'Good morning'
                        : time < 18
                          ? 'Good afternoon'
                          : 'Good evening'}
                      <br />
                      <em>Find your sound.</em>
                    </h1>
                    <p>
                      Listen to new rhythms, explore beautiful moods and
                      discover original BTune sounds built for your moment.
                    </p>
                    <div className="hero-buttons">
                      <button
                        onClick={() =>
                          play(
                            't13',
                            catalog.map(t => t.id)
                          )
                        }
                      >
                        <Play size={17} fill="currentColor" /> Start listening
                      </button>
                      <button onClick={() => to('mixes')}>
                        Explore mixes <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                  <img
                    className="hero-image"
                    src={covers[4]}
                    alt="Colourful music atmosphere"
                  />
                </div>
                <div className="bt-road-card"><div className="bt-road-icon"><CarFrontIcon/></div><div><small>BTUNE × AUTO</small><strong>Your next drive. Your favourite sound.</strong><p>{autoConnection.connected?'Auto is connected to this tab. Pick a track and enjoy the journey.':'Connect once from Auto. BazID remembers your approval across reloads and sign-ins.'}</p></div>{autoURL&&<a href={autoURL} target="bazaara-auto-dashboard">{autoConnection.connected?'Open Auto':'Take it for a drive'}<ArrowRight size={17}/></a>}</div>
                <div className="quick-grid">
                  {data.playlists.slice(0, 3).map(p => (
                    <button key={p.id} onClick={() => playlistPage(p.id)}>
                      <img src={get(p.ids[0] || 't1').cover} alt="" />
                      <b>{p.name}</b>
                      <Play size={16} fill="currentColor" />
                    </button>
                  ))}
                  <button onClick={() => to('liked')}>
                    <img src={covers[2]} alt="" />
                    <b>Liked Songs</b>
                    <Heart size={16} />
                  </button>
                  <button onClick={() => to('mixes')}>
                    <img src={covers[5]} alt="" />
                    <b>Your daylist</b>
                    <Play size={16} />
                  </button>
                </div>
                <section className="section">
                  {heading(
                    'Made for your ears',
                    'Albums to set the tone.',
                    () => to('mixes')
                  )}
                  {cardGroup(albums.slice(0, 5))}
                </section>
                <section className="section">
                  {heading(
                    'Fresh on BTune',
                    'Original tracks created as playable synth demos.'
                  )}
                  <div className="songs">
                    {recommended.slice(0, 5).map((s, i) => (
                      <Row key={s.id} song={s} index={i} />
                    ))}
                  </div>
                </section>
                <section className="section">
                  {heading('Pick your mood')}
                  <div className="genres">
                    {genres.map(g => (
                      <button
                        style={{ background: g.color }}
                        key={g.name}
                        onClick={() => {
                          setQuery(g.name);
                          to('search');
                        }}
                      >
                        <b>{g.name}</b>
                        <img src={g.cover} alt="" />
                      </button>
                    ))}
                  </div>
                </section>
                <section className="section">
                  {heading('Artists worth discovering')}
                  <div className="art-grid">
                    {artists.slice(0, 5).map(name => (
                      <button
                        className="art-card round"
                        key={name}
                        onClick={() => artistPage(name)}
                      >
                        <span>
                          <img
                            src={catalog.find(t => t.artist === name)?.cover}
                            alt={name}
                          />
                        </span>
                        <b>{name}</b>
                        <small>Original BTune artist</small>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="feature-grid">
                  <button onClick={() => to('podcasts')}>
                    <Mic2 size={24} />
                    <b>Podcasts & stories</b>
                    <small>Hear original voice excerpts</small>
                    <ArrowRight size={18} />
                  </button>
                  <button onClick={() => to('books')}>
                    <BookOpen size={24} />
                    <b>Audiobooks</b>
                    <small>Experience original short samples</small>
                    <ArrowRight size={18} />
                  </button>
                </div>
              </>
            )}
            {page === 'search' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">EXPLORE</span>
                  <h1>What’s your next favourite?</h1>
                  <p>
                    Find fictional songs, artists and original audio samples.
                  </p>
                </div>
                <div className="search-input">
                  <Search size={21} />
                  <input
                    aria-label="Search BTune"
                    placeholder="What do you want to listen to?"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    autoFocus
                  />
                  {query && (
                    <button
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                    >
                      <X size={17} />
                    </button>
                  )}
                </div>
                <div className="chips">
                  {['All', 'Songs', 'Artists', 'Podcasts', 'Audiobooks'].map(
                    f => (
                      <button
                        className={filter === f ? 'active' : ''}
                        key={f}
                        onClick={() => setFilter(f)}
                      >
                        {f}
                      </button>
                    )
                  )}
                </div>
                {!query && (
                  <>
                    <h3 className="subheading">BROWSE ALL</h3>
                    <div className="genres">
                      {genres.map(g => (
                        <button
                          key={g.name}
                          style={{ background: g.color }}
                          onClick={() => setQuery(g.name)}
                        >
                          <b>{g.name}</b>
                          <img src={g.cover} alt="" />
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {query && (
                  <div className="search-matches">
                    {(filter === 'All' || filter === 'Songs') && (
                      <section>
                        {heading('Songs')}
                        <div className="songs">
                          {results.length ? (
                            results.map((s, i) => (
                              <Row key={s.id} song={s} index={i} />
                            ))
                          ) : (
                            <p className="muted">No matching demo songs.</p>
                          )}
                        </div>
                      </section>
                    )}
                    {(filter === 'All' || filter === 'Artists') &&
                      resultsArtists.length > 0 && (
                        <section>
                          {heading('Artists')}
                          <div className="art-grid">
                            {resultsArtists.map(a => (
                              <button
                                key={a}
                                className="art-card round"
                                onClick={() => artistPage(a)}
                              >
                                <span>
                                  <img
                                    src={
                                      catalog.find(t => t.artist === a)?.cover
                                    }
                                    alt=""
                                  />
                                </span>
                                <b>{a}</b>
                                <small>Artist</small>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                    {(filter === 'All' || filter === 'Podcasts') &&
                      resultsPodcasts.length > 0 && (
                        <section>
                          {heading('Podcasts')}
                          <div className="episode-grid">
                            {resultsPodcasts.map(e => (
                              <button
                                className="result-media"
                                key={e.id}
                                onClick={() => to('podcasts')}
                              >
                                <img src={e.cover} alt="" />
                                <b>{e.title}</b>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                    {(filter === 'All' || filter === 'Audiobooks') &&
                      resultsBooks.length > 0 && (
                        <section>
                          {heading('Audiobooks')}
                          <div className="episode-grid">
                            {resultsBooks.map(b => (
                              <button
                                className="result-media"
                                key={b.id}
                                onClick={() => to('books')}
                              >
                                <img src={b.cover} alt="" />
                                <b>{b.title}</b>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                  </div>
                )}
              </>
            )}
            {['album', 'artist', 'playlist', 'liked'].includes(page) && (
              <>
                <div className="collection-hero">
                  <img src={selectedCover} alt={selectedTitle} />
                  <div>
                    <span className="eyebrow">{page.toUpperCase()}</span>
                    <h1>{selectedTitle}</h1>
                    <p>{selectedDesc}</p>
                    <small>
                      {selectedList.length} tracks ·{' '}
                      {formatTime(
                        selectedList.reduce((n, t) => n + t.duration, 0)
                      )}{' '}
                      total
                    </small>
                  </div>
                </div>
                <div className="collection-tools">
                  <button
                    className="round-play"
                    aria-label={'Play ' + selectedTitle}
                    onClick={() =>
                      selectedList.length &&
                      play(
                        selectedList[0].id,
                        selectedList.map(t => t.id)
                      )
                    }
                  >
                    <Play size={23} fill="currentColor" />
                  </button>
                  {page === 'artist' && (
                    <button
                      className="follow"
                      onClick={() => follow(activeArtist)}
                    >
                      {data.followed.includes(activeArtist)
                        ? 'Following'
                        : 'Follow'}
                    </button>
                  )}
                  {page === 'playlist' && (
                    <>
                      <button
                        onClick={() => {
                          setPlaylistName(playlist?.name || '');
                          setPlaylistDescription(playlist?.description || '');
                          setDialog('edit');
                        }}
                      >
                        <Pencil size={17} /> Edit
                      </button>
                      <button onClick={() => setDialog('share')}>
                        <Share2 size={17} /> Share
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm('Delete this playlist?')) {
                            setData(s => ({
                              ...s,
                              playlists: s.playlists.filter(
                                p => p.id !== activePlaylist
                              ),
                            }));
                            to('library');
                          }
                        }}
                      >
                        <Trash2 size={17} /> Delete
                      </button>
                      <select
                        aria-label="Playlist folder"
                        value={playlist?.folder || ''}
                        onChange={e =>
                          setData(s => ({
                            ...s,
                            playlists: s.playlists.map(p =>
                              p.id === activePlaylist
                                ? { ...p, folder: e.target.value }
                                : p
                            ),
                          }))
                        }
                      >
                        <option value="">No folder</option>
                        {data.folders.map(f => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </>
                  )}
                  <button
                    className={shuffle ? 'toggled' : ''}
                    onClick={() => setShuffle(!shuffle)}
                  >
                    <Shuffle size={17} /> Shuffle
                  </button>
                </div>
                <div className="list-head">
                  <span>#</span>
                  <span>TITLE</span>
                  <span>ALBUM</span>
                  <span>TIME</span>
                  <span />
                </div>
                <div className="songs">
                  {selectedList.length ? (
                    selectedList.map((s, i) => (
                      <Row
                        key={s.id}
                        song={s}
                        index={i}
                        editable={page === 'playlist'}
                      />
                    ))
                  ) : (
                    <div className="empty">
                      <Music2 size={28} />
                      <h3>A fresh start.</h3>
                      <p>Add songs from Search to make this playlist yours.</p>
                      <button onClick={() => to('search')}>
                        Find songs <ArrowRight size={16} />
                      </button>
                    </div>
                  )}
                </div>
                {page === 'playlist' && (
                  <button className="add-more" onClick={() => to('search')}>
                    <Plus size={18} /> Find more songs                  </button>
                )}
              </>
            )}
            {page === 'library' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">YOUR COLLECTION</span>
                  <h1>Your Library.</h1>
                  <p>
                    All your favourites, playlists and followed artists in one
                    place.
                  </p>
                </div>
                <div className="library-buttons">
                  <button
                    onClick={() => {
                      setPlaylistName('');
                      setPlaylistDescription('');
                      setDialog('create');
                    }}
                  >
                    <Plus size={18} /> Create playlist
                  </button>
                  <button onClick={() => setDialog('folder')}>
                    <FolderPlus size={18} /> New folder
                  </button>
                  <button onClick={() => to('liked')}>
                    <Heart size={18} /> Liked Songs ({data.liked.length})
                  </button>
                </div>
                <div className="chips">
                  {['All', 'Playlists', 'Artists'].map(f => (
                    <button
                      className={libraryFilter === f ? 'active' : ''}
                      key={f}
                      onClick={() => setLibraryFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                {libraryFilter !== 'Artists' && (
                  <>
                    <h3 className="subheading">YOUR PLAYLISTS</h3>
                    <div className="library-list">
                      {data.playlists.map(p => (
                        <button key={p.id} onClick={() => playlistPage(p.id)}>
                          <img src={get(p.ids[0] || 't1').cover} alt="" />
                          <span>
                            <b>{p.name}</b>
                            <small>
                              {p.ids.length} tracks{' '}
                              {p.folder ? '· ' + p.folder : ''}
                            </small>
                          </span>
                          <ChevronRight size={20} />
                        </button>
                      ))}
                    </div>
                    <h3 className="subheading">FOLDERS</h3>
                    <div className="folders">
                      {data.folders.map(f => (
                        <div key={f}>
                          <Folder size={22} />
                          <b>{f}</b>
                          <small>
                            {data.playlists.filter(p => p.folder === f).length}{' '}
                            playlists
                          </small>
                          <button
                            aria-label={'Delete folder ' + f}
                            onClick={() =>
                              setData(s => ({
                                ...s,
                                folders: s.folders.filter(x => x !== f),
                                playlists: s.playlists.map(p =>
                                  p.folder === f ? { ...p, folder: '' } : p
                                ),
                              }))
                            }
                          >
                            <X size={17} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {libraryFilter !== 'Playlists' && (
                  <section className="section">
                    {heading('Followed artists')}
                    <div className="art-grid">
                      {data.followed.map(name => (
                        <button
                          key={name}
                          className="art-card round"
                          onClick={() => artistPage(name)}
                        >
                          <span>
                            <img
                              src={catalog.find(t => t.artist === name)?.cover}
                              alt=""
                            />
                          </span>
                          <b>{name}</b>
                          <small>Artist</small>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
            {page === 'mixes' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">MADE FOR YOU</span>
                  <h1>A soundtrack for every you.</h1>
                  <p>
                    Personalized recommendations, based on your local likes and
                    listening choices.
                  </p>
                </div>
                <div className="mix-highlight">
                  <div>
                    <span className="eyebrow">YOUR DAYLIST</span>
                    <h2>
                      {time < 11
                        ? 'Morning light'
                        : time < 18
                          ? 'Afternoon escape'
                          : 'Midnight focus'}
                    </h2>
                    <p>Original demos curated by time of day.</p>
                    <button
                      className="primary-btn"
                      onClick={() => {
                        const ids = catalog
                          .filter(t => t.genre === dayGenre)
                          .map(t => t.id);
                        play(ids[0], ids);
                      }}
                    >
                      <Play size={17} /> Play daylist
                    </button>
                  </div>
                  <img src={covers[5]} alt="" />
                </div>
                <section className="section">
                  {heading('Your recommendations')}
                  <div className="songs">
                    {recommended.map((s, i) => (
                      <Row key={s.id} song={s} index={i} />
                    ))}
                  </div>
                </section>
                <section className="section">
                  {heading('Mixes by mood')}
                  <div className="genres">
                    {genres.map(g => (
                      <button
                        key={g.name}
                        style={{ background: g.color }}
                        onClick={() => {
                          const ids = catalog
                            .filter(t => t.genre === g.name)
                            .map(t => t.id);
                          play(ids[0], ids);
                        }}
                      >
                        <b>{g.name} Mix</b>
                        <img src={g.cover} alt="" />
                      </button>
                    ))}
                  </div>
                </section>
                <div className="callout">
                  <Sparkles size={29} />
                  <div>
                    <b>Meet your BTune DJ</b>
                    <p>Type a vibe to build a demo mix.</p>
                  </div>
                  <button onClick={() => setPanel('dj')}>
                    Open DJ <ArrowRight size={16} />
                  </button>
                </div>
              </>
            )}
            {page === 'podcasts' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">NEW PERSPECTIVES</span>
                  <h1>Listen to what matters.</h1>
                  <p>
                    Original sample podcasts with short spoken previews via
                    text-to-speech.
                  </p>
                </div>
                <div className="episode-grid">
                  {podcasts.map(e => (
                    <article key={e.id} className="episode">
                      <img src={e.cover} alt="" />
                      <div>
                        <span className="eyebrow">
                          {e.type.toUpperCase()} · PODCAST
                        </span>
                        <h3>{e.title}</h3>
                        <small>{e.show}</small>
                        <p>
                          Original narration excerpt — not a complete podcast
                          episode.
                        </p>
                        <div>
                          <button onClick={() => narrate(e.text, e.id)}>
                            {narrating === e.id ? (
                              <Pause size={16} />
                            ) : (
                              <Play size={16} />
                            )}{' '}
                            {narrating === e.id ? 'Stop' : 'Hear sample'}
                          </button>
                          <button
                            onClick={() =>
                              setData(s => ({
                                ...s,
                                podcasts: s.podcasts.includes(e.id)
                                  ? s.podcasts.filter(id => id !== e.id)
                                  : [...s.podcasts, e.id],
                              }))
                            }
                          >
                            <Bookmark
                              size={16}
                              fill={
                                data.podcasts.includes(e.id)
                                  ? 'currentColor'
                                  : 'none'
                              }
                            />{' '}
                            {data.podcasts.includes(e.id) ? 'Saved' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
            {page === 'books' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">A STORY AWAITS</span>
                  <h1>Hear a whole new world.</h1>
                  <p>
                    Original short fiction and educational excerpts. Not
                    complete audiobooks.
                  </p>
                </div>
                <div className="episode-grid">
                  {books.map(b => (
                    <article key={b.id} className="episode">
                      <img src={b.cover} alt="" />
                      <div>
                        <span className="eyebrow">{b.type.toUpperCase()}</span>
                        <h3>{b.title}</h3>
                        <small>{b.author}</small>
                        <p>
                          Listen to a short original excerpt, read by your
                          device.
                        </p>
                        <div>
                          <button onClick={() => narrate(b.text, b.id)}>
                            {narrating === b.id ? (
                              <Pause size={16} />
                            ) : (
                              <Play size={16} />
                            )}{' '}
                            {narrating === b.id ? 'Stop' : 'Hear excerpt'}
                          </button>
                          <button
                            onClick={() =>
                              setData(s => ({
                                ...s,
                                books: s.books.includes(b.id)
                                  ? s.books.filter(id => id !== b.id)
                                  : [...s.books, b.id],
                              }))
                            }
                          >
                            <Bookmark
                              size={16}
                              fill={
                                data.books.includes(b.id)
                                  ? 'currentColor'
                                  : 'none'
                              }
                            />{' '}
                            {data.books.includes(b.id) ? 'Saved' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
            {page === 'history' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">KEEP YOUR GROOVE</span>
                  <h1>Recently played.</h1>
                  <p>Your local listening history.</p>
                </div>
                <div className="songs">
                  {data.recent.length ? (
                    data.recent.map((id, i) => (
                      <Row key={id} song={get(id)} index={i} />
                    ))
                  ) : (
                    <p className="muted">
                      Play a demo track and it will appear here.
                    </p>
                  )}
                </div>
                <button
                  className="add-more"
                  onClick={() => setData(s => ({ ...s, recent: [] }))}
                >
                  <Trash2 size={16} /> Clear history
                </button>
              </>
            )}
            {page === 'settings' && (
              <>
                <div className="page-title">
                  <span className="eyebrow">YOUR SPACE</span>
                  <h1>Settings & profile.</h1>
                  <p>Make BTune sound and look the way you like.</p>
                </div>
                <div className="settings-grid">
                  <section className="setting-card">
                    <h3>
                      <UserRound size={19} /> Profile
                    </h3>
                    <label>
                      Display name
                      <input
                        value={username}
                        aria-label="Display name"
                        onChange={e => setUsername(e.target.value)}
                      />
                    </label>
                    <p>Saved on this device; no account or cloud identity.</p>
                  </section>
                  <section className="setting-card">
                    <h3>
                      <Moon size={19} /> Appearance
                    </h3>
                    <label className="setting-toggle">
                      Dark theme
                      <input
                        type="checkbox"
                        checked={prefs.dark}
                        onChange={e =>
                          setPrefs(s => ({ ...s, dark: e.target.checked }))
                        }
                      />
                    </label>
                    <label className="setting-toggle">
                      Compact track rows
                      <input
                        type="checkbox"
                        checked={prefs.compact}
                        onChange={e =>
                          setPrefs(s => ({ ...s, compact: e.target.checked }))
                        }
                      />
                    </label>
                  </section>
                  <section className="setting-card">
                    <h3>
                      <SlidersHorizontal size={19} /> Audio & playback
                    </h3>
                    <label className="setting-toggle">
                      Autoplay original demos
                      <input
                        type="checkbox"
                        checked={prefs.autoplay}
                        onChange={e =>
                          setPrefs(s => ({ ...s, autoplay: e.target.checked }))
                        }
                      />
                    </label>
                    {(['bass', 'mid', 'treble'] as const).map(k => (
                      <label className="setting-slider" key={k}>
                        {k.toUpperCase()} {prefs[k]} dB
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          aria-label={k + ' EQ'}
                          value={prefs[k]}
                          onChange={e =>
                            setPrefs(s => ({
                              ...s,
                              [k]: Number(e.target.value),
                            }))
                          }
                        />
                      </label>
                    ))}
                    <label className="setting-slider">
                      Crossfade preference: {prefs.crossfade}s
                      <input
                        type="range"
                        min="0"
                        max="12"
                        value={prefs.crossfade}
                        onChange={e =>
                          setPrefs(s => ({
                            ...s,
                            crossfade: Number(e.target.value),
                          }))
                        }
                      />
                      <small>
                        UI preference only: original preview synth has no real
                        crossfade.
                      </small>
                    </label>
                  </section>
                  <section className="setting-card">
                    <h3>
                      <ShieldCheck size={19} /> Content & privacy
                    </h3>
                    <label className="setting-toggle">
                      Content-filter preference
                      <input
                        type="checkbox"
                        checked={prefs.filter}
                        onChange={e =>
                          setPrefs(s => ({ ...s, filter: e.target.checked }))
                        }
                      />
                    </label>
                    <p>
                      Tracks and samples are fictional and age-appropriate. No
                      account or telemetry backend is connected.
                    </p>
                  </section>
                  <section className="setting-card wide">
                    <h3>
                      <Info size={19} /> Prototype versus production
                    </h3>
                    <p>
                      Working: locally generated original instrumental playback,
                      play/pause/seek/queue, shuffle/repeat, EQ, playlists,
                      folders, likes, follows, history, local preferences, WAV
                      demo export, and text-to-speech previews.
                    </p>
                    <p>
                      Not connected: commercial music licensing/streaming,
                      artist royalty payouts, accounts and sync, true offline
                      catalog downloads, real group Jam, AI DJ, lossless audio,
                      third-party devices, subscriptions, advertisements, or
                      copyrighted lyrics.
                    </p>
                  </section>
                </div>
              </>
            )}
            <footer className="footer">
              <span>BTune by Bazaara · Original interactive music concept</span>
              <span>
                Fictional artists and synthesized demos · No Spotify audio or
                assets
              </span>
            </footer>
          </div>
        </main>
        {panel !== 'none' && (
          <aside className="side-panel">
            <div className="panel-head">
              <strong>
                {panel === 'queue'
                  ? 'Play queue'
                  : panel === 'lyrics'
                    ? 'Original demo lyrics'
                    : panel === 'devices'
                      ? 'Connected devices'
                      : panel === 'jam'
                        ? 'BTune Jam'
                        : 'BTune DJ'}
              </strong>
              <button aria-label="Close panel" onClick={() => setPanel('none')}>
                <X size={19} />
              </button>
            </div>
            {panel === 'queue' && (
              <>
                <p className="subheading">NOW PLAYING</p>
                <div className="queue-now">
                  <img src={current.cover} alt="" />
                  <span>
                    <b>{current.title}</b>
                    <small>{current.artist}</small>
                  </span>
                </div>
                <div className="queue-bar">
                  <b>UP NEXT</b>
                  <button onClick={() => setList([selected])}>Clear</button>
                </div>
                {list
                  .filter((id, i) => i > list.indexOf(selected))
                  .map((id, i) => (
                    <div className="queue-item" key={id + i}>
                      <button onClick={() => play(id)}>
                        <img src={get(id).cover} alt="" />
                        <span>
                          <b>{get(id).title}</b>
                          <small>{get(id).artist}</small>
                        </span>
                      </button>
                      <button
                        aria-label={'Remove ' + id + ' from queue'}
                        onClick={() =>
                          setList(s => {
                            const at = s.indexOf(id);
                            return s.filter((_, i) => i !== at);
                          })
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
              </>
            )}
            {panel === 'lyrics' && (
              <>
                <img className="panel-image" src={current.cover} alt="" />
                <h3>{current.title}</h3>
                <p className="muted">{current.artist}</p>
                <div className="lyrics">
                  <span>ORIGINAL FICTIONAL WORDS</span>
                  {current.lyrics.map((line, i) => (
                    <p
                      key={i}
                      className={
                        i ===
                        Math.min(
                          3,
                          Math.floor((elapsed / current.duration) * 4)
                        )
                          ? 'active'
                          : ''
                      }
                    >
                      {line}
                    </p>
                  ))}
                </div>
                <small className="muted">
                  The playable music is instrumental and synthesized. These
                  original words are not commercial song lyrics.
                </small>
              </>
            )}
            {panel === 'devices' && (
              <div className="panel-message">
                <MonitorSpeaker size={36} />
                <h3>This browser</h3>
                <p>
                  Audio plays in this browser. Auto can control this tab after
                  you approve the connection. Hardware casting is not connected.
                </p>
                <div className="device-row">
                  <Laptop size={23} /> This device <CheckCircle2 size={18} />
                </div>
                <div className="device-row"><CarFrontIcon/><span>Auto · {autoConnection.connected?'Connected in this browser':'Not connected'}</span>{autoConnection.connected?<button onClick={autoConnection.disconnect}>Disconnect</button>:autoURL&&<a href={autoURL} target="bazaara-auto-dashboard">Open Auto ↗</a>}</div>
                <div className="device-row muted">
                  <Speaker size={23} /> Speakers (not connected)
                </div>
              </div>
            )}
            {panel === 'jam' && (
              <div className="panel-message">
                <Users size={37} />
                <h3>Make a demo listening room.</h3>
                <p>
                  Room codes are local-only examples. Other people cannot
                  actually join or hear synchronized music yet.
                </p>
                <div className="jam-code">{jamCode || 'No room'}</div>
                <button
                  className="primary-btn"
                  onClick={() =>
                    setJamCode(
                      'BT-' +
                        Math.random().toString(36).slice(2, 7).toUpperCase()
                    )
                  }
                >
                  <Users size={17} /> New demo room
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(jamCode)
                      .then(() => setToast('Room code copied'))
                      .catch(() => setToast('Copy unavailable'));
                  }}
                >
                  <Copy size={16} /> Copy room code
                </button>
              </div>
            )}
            {panel === 'dj' && (
              <div className="panel-message">
                <Sparkles size={40} />
                <h3>What’s your mood?</h3>
                <p>{djMessage}</p>
                <label>
                  Describe your vibe
                  <input
                    aria-label="DJ mood"
                    placeholder="Afrobeats, study, dance..."
                    value={djInput}
                    onChange={e => setDjInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') dj();
                    }}
                  />
                </label>
                <button className="primary-btn" onClick={dj}>
                  Generate demo mix <ArrowRight size={16} />
                </button>
                <div className="dj-suggest">
                  {['Afrobeats', 'Focus', 'Chill', 'Dance'].map(g => (
                    <button onClick={() => setDjInput(g)} key={g}>
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
      <div className="player">
        <div className="player-info">
          <button onClick={() => setMobileFull(true)}>
            <img src={current.cover} alt="" />
          </button>
          <span>
            <button onClick={() => albumPage(current.album)}>
              <b>{current.title}</b>
            </button>
            <button
              className="muted"
              onClick={() => artistPage(current.artist)}
            >
              {current.artist}
            </button>
          </span>
          <button
            className={
              'heart-button' + (data.liked.includes(selected) ? ' active' : '')
            }
            aria-label="Like current song"
            onClick={() => like(selected)}
          >
            <Heart
              size={18}
              fill={data.liked.includes(selected) ? 'currentColor' : 'none'}
            />
          </button>
          <button
            aria-label="Add current to playlist"
            onClick={() => {
              setPendingSong(selected);
              setDialog('add');
            }}
          >
            <Plus size={17} />
          </button>
        </div>
        <div className="player-main">
          <div className="transport">
            <button
              className={shuffle ? 'active' : ''}
              title="Shuffle"
              aria-label="Shuffle"
              onClick={() => setShuffle(!shuffle)}
            >
              <Shuffle size={18} />
            </button>
            <button aria-label="Previous" onClick={prev}>
              <SkipBack size={20} fill="currentColor" />
            </button>
            <button
              className="play-circle"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={toggle}
            >
              {playing ? (
                <Pause size={19} fill="currentColor" />
              ) : (
                <Play size={19} fill="currentColor" />
              )}
            </button>
            <button aria-label="Next" onClick={next}>
              <SkipForward size={20} fill="currentColor" />
            </button>
            <button
              className={repeat !== 'off' ? 'active' : ''}
              aria-label="Repeat"
              title={'Repeat ' + repeat}
              onClick={() =>
                setRepeat(r =>
                  r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'
                )
              }
            >
              {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </button>
          </div>
          <div className="progress">
            <small>{formatTime(elapsed)}</small>
            <input
              type="range"
              min="0"
              max={current.duration}
              step=".1"
              aria-label="Seek"
              value={Math.min(elapsed, current.duration)}
              onChange={e => seek(Number(e.target.value))}
            />
            <small>{formatTime(current.duration)}</small>
          </div>
        </div>
        <div className="player-tools">
          <button
            title="Lyrics"
            aria-label="Lyrics"
            onClick={() => setPanel(panel === 'lyrics' ? 'none' : 'lyrics')}
          >
            <Mic2 size={18} />
          </button>
          <button
            title="Queue"
            aria-label="Queue"
            onClick={() => setPanel(panel === 'queue' ? 'none' : 'queue')}
          >
            <ListMusic size={19} />
          </button>
          <button
            title="Devices"
            aria-label="Devices"
            onClick={() => setPanel('devices')}
          >
            <MonitorSpeaker size={19} />
          </button>
          <button
            title="Jam"
            aria-label="Jam"
            onClick={() => {
              setJamCode(
                'BT-' + Math.random().toString(36).slice(2, 7).toUpperCase()
              );
              setPanel('jam');
            }}
          >
            <Users size={18} />
          </button>
          <button
            title="Sleep timer"
            aria-label="Sleep timer"
            onClick={() => setDialog('sleep')}
          >
            <Timer size={18} />
          </button>
          <button
            title="Download original WAV demo"
            aria-label="Export audio demo"
            onClick={() => {
              wavDemo(current);
              setToast(
                'Exported an original 8-second WAV sample (not a commercial download).'
              );
            }}
          >
            <Download size={18} />
          </button>
          <button
            title="Mute"
            aria-label="Mute"
            onClick={() =>
              setPrefs(s => ({ ...s, volume: s.volume === 0 ? 0.48 : 0 }))
            }
          >
            {prefs.volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            aria-label="Volume"
            value={prefs.volume}
            onChange={e =>
              setPrefs(s => ({ ...s, volume: Number(e.target.value) }))
            }
          />
        </div>
      </div>
      <div className="mini-player">
        <button onClick={() => setMobileFull(true)}>
          <img src={current.cover} alt="" />
        </button>
        <button className="mini-title" onClick={() => setMobileFull(true)}>
          <b>{current.title}</b>
          <small>{current.artist}</small>
        </button>
        <button onClick={() => like(selected)} aria-label="Like current song">
          <Heart
            size={22}
            fill={data.liked.includes(selected) ? 'currentColor' : 'none'}
          />
        </button>
        <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? (
            <Pause size={24} fill="currentColor" />
          ) : (
            <Play size={24} fill="currentColor" />
          )}
        </button>
        <span
          className="mini-progress"
          style={{ width: (elapsed / current.duration) * 100 + '%' }}
        />
      </div>
      <nav className="bottom-nav">
        <button
          className={page === 'home' ? 'selected' : ''}
          onClick={() => to('home')}
        >
          <Home size={22} />
          Home
        </button>
        <button
          className={page === 'search' ? 'selected' : ''}
          onClick={() => to('search')}
        >
          <Search size={22} />
          Search
        </button>
        <button
          className={
            ['library', 'liked', 'playlist'].includes(page) ? 'selected' : ''
          }
          onClick={() => to('library')}
        >
          <Library size={22} />
          Your Library
        </button>
        <button
          className={page === 'mixes' ? 'selected' : ''}
          onClick={() => setMobileSheet('premium')}
        >
          <Headphones size={22} />
          Plus
        </button>
        <button onClick={() => setMobileSheet('create')}>
          <Plus size={23} />
          Create
        </button>
      </nav>
      {mobileFull && (
        <div className="mobile-full">
          <header>
            <button onClick={() => setMobileFull(false)}>
              <ChevronDown size={27} />
            </button>
            <span>NOW PLAYING · ORIGINAL DEMO</span>
            <button
              onClick={() => {
                setMobileFull(false);
                setPanel('queue');
              }}
            >
              <ListMusic size={23} />
            </button>
          </header>
          <img
            className="mobile-cover"
            src={current.cover}
            alt={current.title}
          />
          <div className="mobile-now-name">
            <div>
              <h2>{current.title}</h2>
              <p>{current.artist}</p>
            </div>
            <button onClick={() => like(selected)}>
              <Heart
                size={25}
                fill={data.liked.includes(selected) ? 'currentColor' : 'none'}
              />
            </button>
          </div>
          <input
            aria-label="Mobile seek"
            type="range"
            min="0"
            max={current.duration}
            value={elapsed}
            onChange={e => seek(Number(e.target.value))}
          />
          <div className="mobile-times">
            <span>{formatTime(elapsed)}</span>
            <span>{formatTime(current.duration)}</span>
          </div>
          <div className="mobile-controls">
            <button onClick={() => setShuffle(!shuffle)}>
              <Shuffle size={23} />
            </button>
            <button onClick={prev}>
              <SkipBack size={29} fill="currentColor" />
            </button>
            <button className="play-big" onClick={toggle}>
              {playing ? (
                <Pause size={34} fill="currentColor" />
              ) : (
                <Play size={34} fill="currentColor" />
              )}
            </button>
            <button onClick={next}>
              <SkipForward size={29} fill="currentColor" />
            </button>
            <button
              onClick={() =>
                setRepeat(r =>
                  r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'
                )
              }
            >
              <Repeat size={22} />
            </button>
          </div>
          <div className="mobile-extra">
            <button
              onClick={() => {
                setMobileFull(false);
                setPanel('lyrics');
              }}
            >
              <Mic2 size={19} /> Lyrics
            </button>
            <button
              onClick={() => {
                setMobileFull(false);
                setPanel('queue');
              }}
            >
              <ListMusic size={19} /> Queue
            </button>
            <button
              onClick={() => {
                setMobileFull(false);
                setDialog('sleep');
              }}
            >
              <Timer size={19} /> Timer
            </button>
          </div>
        </div>
      )}
      {dialog !== 'none' && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setDialog('none');
          }}
        >
          <div className="modal" role="dialog" aria-modal="true">
            <button
              className="modal-x"
              aria-label="Close"
              onClick={() => setDialog('none')}
            >
              <X size={20} />
            </button>
            {(dialog === 'create' || dialog === 'edit') && (
              <>
                <span className="eyebrow">YOUR COLLECTION</span>
                <h2>
                  {dialog === 'create' ? 'Create a playlist' : 'Edit playlist'}
                </h2>
                <label>
                  Playlist name
                  <input
                    aria-label="Playlist name"
                    autoFocus
                    value={playlistName}
                    onChange={e => setPlaylistName(e.target.value)}
                    placeholder="My favorite tracks"
                  />
                </label>
                <label>
                  Description
                  <textarea
                    value={playlistDescription}
                    onChange={e => setPlaylistDescription(e.target.value)}
                    rows={3}
                    placeholder="Describe your vibe"
                  />
                </label>
                <button
                  className="primary-btn modal-submit"
                  onClick={dialog === 'create' ? create : edit}
                >
                  {dialog === 'create' ? 'Create playlist' : 'Save changes'}{' '}
                  <Check size={17} />
                </button>
              </>
            )}
            {dialog === 'folder' && (
              <>
                <span className="eyebrow">ORGANIZE</span>
                <h2>Create a folder</h2>
                <label>
                  Folder name
                  <input
                    aria-label="Folder name"
                    autoFocus
                    value={folderName}
                    onChange={e => setFolderName(e.target.value)}
                    placeholder="My mixes"
                  />
                </label>
                <button
                  className="primary-btn modal-submit"
                  onClick={newFolder}
                >
                  Create folder <FolderPlus size={17} />
                </button>
              </>
            )}
            {dialog === 'add' && (
              <>
                <span className="eyebrow">SAVE YOUR MUSIC</span>
                <h2>Add to playlist</h2>
                <p>{get(pendingSong).title}</p>
                <div className="modal-list">
                  {data.playlists.map(p => (
                    <button key={p.id} onClick={() => add(pendingSong, p.id)}>
                      <img src={get(p.ids[0] || 't1').cover} alt="" />
                      <span>
                        <b>{p.name}</b>
                        <small>{p.ids.length} tracks</small>
                      </span>
                      <Plus size={18} />
                    </button>
                  ))}
                </div>
                <button
                  className="secondary"
                  onClick={() => {
                    setPlaylistName('');
                    setPlaylistDescription('');
                    setDialog('create');
                  }}
                >
                  New playlist <Plus size={16} />
                </button>
              </>
            )}
            {dialog === 'sleep' && (
              <>
                <span className="eyebrow">WIND DOWN</span>
                <h2>Sleep timer</h2>
                <p>Pause this browser’s playback after a selected duration.</p>
                <div className="timer-options">
                  {[5, 10, 15, 30, 45, 60].map(n => (
                    <button
                      className={sleep === n ? 'active' : ''}
                      onClick={() => setSleep(n)}
                      key={n}
                    >
                      {n} min
                    </button>
                  ))}
                </div>
                <button
                  className="primary-btn modal-submit"
                  onClick={() => {
                    if (!sleep) return;
                    setSleepAt(Date.now() + sleep * 60000);
                    setDialog('none');
                    setToast('Sleep timer enabled');
                  }}
                >
                  Start timer <Timer size={16} />
                </button>
                {sleepAt && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setSleepAt(null);
                      setDialog('none');
                    }}
                  >
                    Cancel timer
                  </button>
                )}
              </>
            )}
            {dialog === 'share' && (
              <>
                <span className="eyebrow">SPREAD THE SOUND</span>
                <h2>Share a playlist</h2>
                <p>
                  This local prototype has no public playlist URLs. Copy a
                  description instead.
                </p>
                <button
                  className="primary-btn modal-submit"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(
                        'BTune demo playlist: ' + (playlist?.name || 'Playlist')
                      )
                      .then(() => setToast('Playlist description copied'))
                      .catch(() => setToast('Copy unavailable'));
                    setDialog('none');
                  }}
                >
                  <Copy size={17} /> Copy description
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}

function CarFrontIcon(){return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 10 2-6h10l2 6M3 10h18v8H3Zm2 8v3m14-3v3M6 13h1m10 0h1"/></svg>;}
