'use client';
import { useEffect, useState } from 'react';
import {
  ArrowLeft, BarChart3, Bell, BookOpen, CheckCircle2, ChevronRight, Clock3,
  Download, FileAudio, FolderPlus, Headphones, Info, LockKeyhole, Megaphone,
  MonitorSmartphone, Music2, Play, Plus, Search, Settings2, Shield, Sparkles,
  UserRound, Users, Volume2, X
} from 'lucide-react';
import './btune-upgrade.css';

type Section = 'root'|'account'|'content'|'privacy'|'playback'|'notifications'|'devices'|'offline'|'quality'|'advertising'|'about';
type Sheet = 'none'|'premium'|'stats'|'updates'|'create';
type TrackSummary = {id:string;title:string;artist:string;genre:string;cover:string};
type Prefs = {dark:boolean;autoplay:boolean;filter:boolean;bass:number;mid:number;treble:number;crossfade:number};
type Props = {
  page: string; name:string; onName:(name:string)=>void; prefs:Prefs;
  onPrefs:(patch:Partial<Prefs>)=>void; recent:TrackSummary[];
  likes:number; playlistCount:number; onNavigate:(next:'home'|'podcasts'|'books'|'settings'|'history'|'search'|'library')=>void;
  onPlay:(id:string)=>void; onNewPlaylist:()=>void; onNewFolder:()=>void;
  autoConnected:boolean;onDisconnectAuto:()=>void;autoURL:string;workspaceURL:string;
  requestedSheet: 'none'|'premium'|'create'; onRequestedSheet:(next:'none'|'premium'|'create')=>void;
};
type LocalSetting = Record<string, string|boolean|number>;
const defaults:LocalSetting = {
  privateUntil:0, dataSaver:false, canvas:true, videos:true, kids:true, unavailable:false,
  reducedMotion:false, showCreate:true, inlineActions:true, language:'English',
  listeningActivity:false, playedArtists:false, publicPlaylists:false, showProfilePlaylists:false,
  visibleFollowers:false, bluetoothJam:false, gapless:false, mono:false, deviceBroadcast:false,
  largerVideo:false, pip:false, normalize:false, wifiQuality:'Automatic',
  cellQuality:'Automatic', downloadQuality:'Normal', autoAdjust:true, cellularDownloads:false,
  offline:false, tailoredAds:false, localDevices:false, deviceControl:false, keepAwake:false
};
const sections:{id:Section;label:string;sub:string;icon:typeof Settings2}[] = [
 {id:'account',label:'Account',sub:'Profile name · Local account',icon:UserRound},
 {id:'content',label:'Content and display',sub:'Canvas · Family music · Language',icon:Music2},
 {id:'privacy',label:'Privacy and social',sub:'Private session · Playlist visibility',icon:LockKeyhole},
 {id:'playback',label:'Playback',sub:'Autoplay · Track transitions · Equalizer',icon:Volume2},
 {id:'notifications',label:'Notifications',sub:'Push · Email preferences',icon:Bell},
 {id:'devices',label:'Apps and devices',sub:'BMap · Local music files',icon:MonitorSmartphone},
 {id:'offline',label:'Data-saving and offline',sub:'Data saver · Download preferences',icon:Download},
 {id:'quality',label:'Media quality',sub:'Wi-Fi · Cellular · Download quality',icon:BarChart3},
 {id:'advertising',label:'Advertising',sub:'Tailored ads preference',icon:Megaphone},
 {id:'about',label:'About and support',sub:'Version · Privacy · Limitations',icon:Info}
];
const notifications = [
 'Music and artists','Podcasts and shows','New podcast episodes','Audiobooks','Social features',
 'Live concerts and events','Virtual events','BTune experiences made for you','Merchandise',
 'Cultural news','BTune features and tips','BTune offers and bundles','Surveys','Prompted experiences'
];
const names:Record<Section,string> = {root:'Settings',account:'Account',content:'Content and display',privacy:'Privacy and social',playback:'Playback',notifications:'Notifications',devices:'Apps and devices',offline:'Data-saving and offline',quality:'Media quality',advertising:'Advertising',about:'About and support'};
function loadLocal():LocalSetting {
 try {return {...defaults,...JSON.parse(localStorage.getItem('btune:extended')||'{}')};}
 catch {return {...defaults};}
}
function getNotices():Record<string,string> {
 try {return JSON.parse(localStorage.getItem('btune:notification-preferences')||'{}') as Record<string,string>;}
 catch {return {};}
}
export default function BtuneUpgrade(p:Props){
 const [prefs,setLocal]=useState<LocalSetting>(loadLocal);
 const [notices,setNotices]=useState<Record<string,string>>(getNotices);
 const [drawer,setDrawer]=useState(false);
 const [section,setSection]=useState<Section>('root');
 const [sheet,setSheet]=useState<Sheet>('none');
 const [homeTab,setHomeTab]=useState('All');
 const [settingsQuery,setSettingsQuery]=useState('');
 const [showQuery,setShowQuery]=useState(false);
 const [status,setStatus]=useState('');
 const [files,setFiles]=useState<{name:string;url:string;size:number;id:string}[]>([]);
 const currentSheet = p.requestedSheet==='none'?sheet:p.requestedSheet;
 const isPrivate=Number(prefs.privateUntil||0)>Date.now();
 useEffect(()=>{localStorage.setItem('btune:extended',JSON.stringify(prefs));localStorage.setItem('btune:private-until',String(prefs.privateUntil||0));document.documentElement.dataset.btuneMotion=prefs.reducedMotion?'reduced':'normal';},[prefs]);
 useEffect(()=>localStorage.setItem('btune:notification-preferences',JSON.stringify(notices)),[notices]);
 useEffect(()=>{if(p.page!=='settings'){setSection('root');setSettingsQuery('');setShowQuery(false);}},[p.page]);
 useEffect(()=>{if(!status)return;const t=setTimeout(()=>setStatus(''),3500);return()=>clearTimeout(t);},[status]);
 useEffect(()=>()=>{files.forEach(f=>URL.revokeObjectURL(f.url));},[]);
 function set(key:string,value:string|number|boolean){
  setLocal(old=>({...old,[key]:value}));
 }
 function inform(message:string){setStatus(message);}
 function go(next:'home'|'podcasts'|'books'|'settings'|'history'|'search'|'library'){
  p.onNavigate(next);setDrawer(false);setSheet('none');p.onRequestedSheet('none');
 }
 function filters(which:string){
  setHomeTab(which);
  if(which==='Podcasts')go('podcasts');
  else if(which==='Audiobooks')go('books');
  else go('home');
 }
 function closeSheet(){setSheet('none');p.onRequestedSheet('none');}
 function toggle(label:string,detail:string,field:string,warning?:string){
  return <label className="bm-toggle" key={field}><span><b>{label}</b><small>{detail}</small>{warning&&<em>{warning}</em>}</span><input type="checkbox" role="switch" checked={Boolean(prefs[field])} onChange={e=>set(field,e.target.checked)}/><i/></label>;
 }
 function bool(label:string,detail:string,value:boolean,change:(v:boolean)=>void,note?:string){
  return <label className="bm-toggle" key={label}><span><b>{label}</b><small>{detail}</small>{note&&<em>{note}</em>}</span><input type="checkbox" role="switch" checked={value} onChange={e=>change(e.target.checked)}/><i/></label>;
 }
 function block(title:string,contents:React.ReactNode){return <section className="bm-section" key={title}><h2>{title}</h2>{contents}</section>;}
 function note(title:string,detail:string){return <div className="bm-note"><Info size={19}/><span><b>{title}</b><small>{detail}</small></span></div>;}
 function quality(field:string,title:string,download=false){
  return <div className="bm-quality-group" key={field}><h3>{title}</h3><p>Choose a preference for future licensed streaming or downloads.</p>
   {['Automatic','Low','Normal','High','Very high'].filter(q=>!download||q!=='Automatic').map(q=><label key={q} className="bm-radio"><span>{q}{q==='Very high'&&<small>Premium · planned</small>}</span><input type="radio" name={field} checked={prefs[field]===q} disabled={q==='Very high'} onChange={()=>set(field,q)}/></label>)}
  </div>;
 }
 function importLocal(chosen:FileList|null){
  if(!chosen)return;
  const music=Array.from(chosen).filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(f.name)).slice(0,15);
  setFiles(old=>[...old,...music.map(f=>({name:f.name,url:URL.createObjectURL(f),size:f.size,id:Math.random().toString(36).slice(2)}))]);
  inform(music.length?music.length+' audio file(s) added to this session':'No supported audio files selected');
 }
 function clearAccount(){
  if(!window.confirm('Clear all BTune local profile, preferences and playlists? This cannot be undone.'))return;
  ['btune:library','btune:settings','btune:username','btune:extended','btune:private-until','btune:notification-preferences'].forEach(k=>localStorage.removeItem(k));
  inform('Local account cleared. Reload to reset BTune.');
 }
 const sectionContent = ()=>{
 switch(section){
 case 'root':return <>
  <div className="bm-settings-intro"><small>BTUNE PREFERENCES</small><p>Make music your own.</p></div>
  <button className="bm-white-pill" onClick={()=>setSheet('premium')}>Explore BTune Plus</button>
  <div className="bm-settings-quick"><button onClick={()=>setSection('offline')}><BarChart3 size={23}/><b>Data saver mode</b><small>{prefs.dataSaver?'On':'Off'}</small></button>
   <button onClick={()=>setSection('privacy')}><LockKeyhole size={23}/><b>Private session</b><small>{isPrivate?'On':'Off'}</small></button></div>
  {sections.filter(s=>(s.label+' '+s.sub).toLowerCase().includes(settingsQuery.toLowerCase())).map(item=><button className="bm-setting-menu-item" key={item.id} onClick={()=>setSection(item.id)}><item.icon size={23}/><span><b>{item.label}</b><small>{item.sub}</small></span><ChevronRight size={18}/></button>)}
  <p className="bm-disclaimer">Controls are saved locally. Unsupported Spotify-style network services are identified in their settings pages.</p>
 </>;
 case 'account':return <>
   {block('Account details',<><label className="bm-input-label">Display name<input maxLength={36} aria-label="BTune profile name" value={p.name} onChange={e=>p.onName(e.target.value)}/></label>
    {note('Local profile','No email, password or cloud account is connected to BTune yet.')}</>)}
   {block('Your plan',<button className="bm-wide-card" onClick={()=>setSheet('premium')}><Headphones size={29}/><span><b>Free preview</b><small>Explore future plans</small></span><ChevronRight size={21}/></button>)}
   {block('Local data',<><p>BTune stores demo playlists, likes and preferences in this browser.</p><button className="bm-link-danger" onClick={clearAccount}>Clear local profile data</button></>)}
 </>;
 case 'content':return <>
  {block('Videos and Canvas',<>{toggle('Canvas','Decorative visuals while audio plays.','canvas')}{toggle('Other videos','Show video content where available.','videos','No video catalog is connected.')}</>)}
  {block('Content preferences',<>{note('Safe demonstration catalog','This preview uses original, age-appropriate fictional tracks. No explicit media is offered.')}{bool('Content filter preference','Preference for any future catalog.',p.prefs.filter,v=>p.onPrefs({filter:v}))}{toggle('Include kids and family music in taste profile','Use family music for future recommendations.','kids')}{toggle('Show unplayable songs','Display unavailable titles when connected.','unavailable','The demo index has no unavailable tracks.')}</>)}
  {block('Display preferences',<><label className="bm-input-label">App language<select value={String(prefs.language)} onChange={e=>set('language',e.target.value)}><option>English</option><option>French</option><option>Spanish</option><option>Portuguese</option></select><small>Full translations require language packs.</small></label>
   {toggle('Reduce animations','Minimize motion in BTune.','reducedMotion')}
   {toggle('Create button','Show Create in mobile navigation.','showCreate')}
   {toggle('Actions next to play button','A future layout preference.','inlineActions')}
   {bool('Dark theme','Use dark or light interface.',p.prefs.dark,v=>p.onPrefs({dark:v}))}</>)}
 </>;
 case 'privacy':return <>
  {block('Listening activity',<>{bool('Private session','Pause local listening history for 6 hours.',isPrivate,v=>set('privateUntil',v?Date.now()+21600000:0),'No network anonymity is implied.')}{toggle('Listening activity','Future follower activity preference.','listeningActivity','No sharing backend is connected.')}{toggle('Recently played artists','Show artists you heard on a future profile.','playedArtists')}</>)}
  {block('Playlist visibility',<>{toggle('Public playlists','Default visibility for future online playlists.','publicPlaylists','Playlists remain local and are not publicly accessible.')}{toggle('Playlists appear on profile','Future public-profile preference.','showProfilePlaylists')}</>)}
  {block('Profile visibility',<>{toggle('Followers and following','Future social-network profile display.','visibleFollowers')}<div className="bm-static-row"><b>Blocked users</b><small>Available after BTune accounts and social connections launch.</small></div></>)}
  {block('Social features',toggle('Jam access with Bluetooth','Future nearby collaborative listening.','bluetoothJam','Not connected to Bluetooth hardware.'))}
 </>;
 case 'playback':return <>
  {block('Track transitions',toggle('Gapless playback','Remove pauses between streamed tracks.','gapless','Requires a production multi-track audio player.'))}
  {block('Listening controls',<>{bool('Autoplay','Play more original demo tracks automatically.',p.prefs.autoplay,v=>p.onPrefs({autoplay:v}))}{toggle('Mono audio','Device playback preference.','mono','Current synth output is already mono.')}{toggle('Device broadcast status','Share listening status with connected apps.','deviceBroadcast','Native OS integration required.')}</>)}
  {block('Video controls',<>{toggle('Larger video in Now Playing Bar','Future video player preference.','largerVideo')}{toggle('Picture in picture','Floating video playback.','pip','Requires a connected video player.')}</>)}
  {block('Volume controls',<>{toggle('Volume normalization','Future audio loudness matching.','normalize','Full-song audio analysis not connected.')}<h3>Equalizer</h3><p>Live EQ affects synthesized BTune audio.</p>{(['bass','mid','treble'] as const).map(x=><label className="bm-slider" key={x}>{x.toUpperCase()} · {p.prefs[x]} dB<input aria-label={x+' EQ'} type="range" min="-12" max="12" value={p.prefs[x]} onChange={e=>p.onPrefs({[x]:Number(e.target.value)})}/></label>)}<label className="bm-slider">Crossfade preference · {p.prefs.crossfade}s<input type="range" min="0" max="12" value={p.prefs.crossfade} onChange={e=>p.onPrefs({crossfade:Number(e.target.value)})}/></label><p>Crossfade is a future streaming-engine preference, not currently applied.</p></>)}
 </>;
 case 'notifications':return block('Notification preferences',<>{note('Delivery not connected','These switches save your choices. This demo cannot deliver push notifications or emails.')}{notifications.map(label=><label key={label} className="bm-notice-row"><span><b>{label}</b><small>{notices[label]||'Off'}</small></span><select aria-label={label+' notifications'} value={notices[label]||'Off'} onChange={e=>setNotices(s=>({...s,[label]:e.target.value}))}><option>Off</option><option>Push</option><option>Email</option><option>Push and email</option></select></label>)}</>);
 case 'devices':return <>
  {block('Connected apps',<><div className="bm-provider"><div className="bm-provider-icon"><MonitorSmartphone size={23}/></div><span><b>Bazaara Auto</b><small>{p.autoConnected?'Playback controls connected in this browser':'Connect your dashboard to this BTune tab'}</small></span>{p.autoConnected?<button onClick={p.onDisconnectAuto}>Disconnect</button>:p.autoURL&&<a href={p.autoURL} target="bazaara-auto-dashboard">Open Auto ↗</a>}</div>{[['BMap','Maps music integration'],['Samsung','Device account association']].map(([name,description])=><div className="bm-provider" key={name}><div className="bm-provider-icon"><MonitorSmartphone size={23}/></div><span><b>{name}</b><small>{description}</small></span><button onClick={()=>inform(name+' is not connected yet.')}>Not connected</button></div>)}</>)}
  {block('Audio streaming apps',<div className="bm-static-row"><b>Import from other apps</b><small>Importing Spotify, Apple Music or other libraries requires their authorization and licensed catalog matching. This is not connected.</small></div>)}
  {block('Other devices',<>{toggle('Device playback control','Future device playback routing.','deviceControl','Browser cannot remote-control another device.')}{toggle('Local device visibility','Discover devices on your network.','localDevices','Native integration required.')}<div className="bm-local-files"><b><FileAudio size={19}/> Local audio files</b><p>Select audio files you own or have permission to play. They play locally in this session without being uploaded.</p><label className="bm-local-import">Choose audio files <Plus size={16}/><input type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac" onChange={e=>{importLocal(e.target.files);e.target.value='';}}/></label>{files.map(f=><div className="bm-local-entry" key={f.id}><span>{f.name}<small>{Math.round(f.size/1024)} KB</small></span><button aria-label={'Remove '+f.name} onClick={()=>{URL.revokeObjectURL(f.url);setFiles(s=>s.filter(x=>x.id!==f.id));}}><X size={16}/></button><audio controls preload="metadata" src={f.url}/></div>)}</div></>)}
  {block('In the car',<>{note('Safety','Use playback controls only when safe and permitted to do so.')}{toggle('Keep BTune open','Future screen wake-lock preference.','keepAwake','Actual device wake lock is not implemented.')}</>)}
 </>;
 case 'offline':return <>
  {block('Data-saving',<>{toggle('Data saver mode','Preference for future streaming-data reduction.','dataSaver','No remote stream is connected.')}{toggle('Downloads over cellular','Permit future mobile-data downloads.','cellularDownloads')}</>)}
  {block('Offline',<>{toggle('Offline mode','Only access already downloaded music.','offline','Licensed offline audio cache is not available.')}{note('Original synthesized music','Demo synthesis works after the app has loaded, but the app is not guaranteed to start offline.')}</>)}
 </>;
 case 'quality':return <>
  {block('Audio streaming quality',<><p>Selections are saved preferences only. Current BTune audio is synthesized locally, not encoded or streamed at these bitrates.</p>{quality('wifiQuality','Wi-Fi streaming quality')}{quality('cellQuality','Cellular streaming quality')}{toggle('Auto-adjust','Adapt future streaming quality to bandwidth.','autoAdjust','Requires a live streaming backend.')}</>)}
  {block('Download quality',<><p>Higher-quality downloads use more storage. Full-track downloads are not connected.</p>{quality('downloadQuality','Audio download quality',true)}</>)}
 </>;
 case 'advertising':return block('Advertising',<>{toggle('Tailored ads','Preference for future recommendations and ad personalization.','tailoredAds','There are no sponsored tracks or paid ads in this demo.')}{note('Your experience','Ads would be separately labeled. No advertising service is connected.')}</>);
 case 'about':return block('About BTune',<>{note('BTune by Bazaara · v0.2','Original music, podcast and audiobook prototype inspired by modern streaming interfaces.')}<div className="bm-static-row"><b>Available now</b><small>Synthesized audio, queue and playback, EQ, playlist management, local history, original narrated excerpts, and responsive UI.</small></div><div className="bm-static-row"><b>Requires backend and licensing</b><small>Real global music catalog, royalties, accounts, synchronization, actual premium payments, streaming quality, push/email alerts, social features, streaming downloads and casting.</small></div></>);
 }
 };
 const filterShown = ['home','podcasts','books'].includes(p.page);
 return <>
  {filterShown&&<div className="bm-mobile-filters"><button className="bm-avatar" aria-label="Open profile" onClick={()=>setDrawer(true)}>{(p.name||'B')[0].toUpperCase()}</button>{['All','Music','Podcasts','Audiobooks'].map(item=><button key={item} className={p.page==='podcasts'&&item==='Podcasts'||p.page==='books'&&item==='Audiobooks'||p.page==='home'&&homeTab===item?'active':''} onClick={()=>filters(item)}>{item}</button>)}</div>}
  {drawer&&<div className="bm-drawer-backdrop" onClick={()=>setDrawer(false)}><aside className="bm-drawer" onClick={e=>e.stopPropagation()}>{p.workspaceURL&&<a className="bt-drawer-apps" href={p.workspaceURL}><MonitorSmartphone size={20}/><span>Bazaara apps</span><ChevronRight size={18}/></a>}<div className="bm-profile"><div><span className="bm-avatar big">{(p.name||'B')[0].toUpperCase()}</span><span><b>{p.name||'Your Space'}</b><button onClick={()=>{setDrawer(false);setSheet('stats');}}>View profile</button></span></div><button onClick={()=>{setDrawer(false);setSheet('premium');}}><Plus size={23}/> Add account <small>Coming soon</small></button></div><button onClick={()=>{setDrawer(false);setSheet('stats');}}><BarChart3 size={22}/> Listening stats <small>Local</small></button><button onClick={()=>go('history')}><Clock3 size={22}/> Recents</button><button onClick={()=>{setDrawer(false);setSheet('updates');}}><Megaphone size={22}/> Your Updates</button><button onClick={()=>go('settings')}><Settings2 size={22}/> Settings and privacy</button></aside></div>}
  {p.page==='settings'&&<div className="bm-settings-view"><header className="bm-settings-header"><button onClick={()=>section==='root'?go('home'):setSection('root')} aria-label="Back"><ArrowLeft size={25}/></button>{showQuery?<input placeholder="Search settings" aria-label="Search settings" autoFocus value={settingsQuery} onChange={e=>setSettingsQuery(e.target.value)}/>:<b>{names[section]}</b>}<button onClick={()=>{setShowQuery(v=>!v);setSection('root');setSettingsQuery('');}} aria-label="Search settings">{showQuery?<X size={24}/>:<Search size={24}/>}</button></header><div className="bm-settings-scroll" key={section}>{sectionContent()}</div></div>}
  {currentSheet!=='none'&&<div className="bm-feature-sheet"><header><button aria-label="Back" onClick={closeSheet}><ArrowLeft size={24}/></button><b>{currentSheet==='premium'?'BTune Plus':currentSheet==='stats'?'Listening stats':currentSheet==='updates'?'Your updates':'Create'}</b><span/></header><div className="bm-sheet-inner">
   {currentSheet==='stats'&&<><div className="bm-stat-avatar">{(p.name||'B')[0].toUpperCase()}</div><h2>{p.name}</h2><p>Listening summary for this browser only. Numbers count recent unique demo tracks, not minutes listened.</p><div className="bm-stat-cards"><div><b>{p.recent.length}</b><small>Recent songs</small></div><div><b>{p.likes}</b><small>Likes</small></div><div><b>{p.playlistCount}</b><small>Playlists</small></div></div><h3>Your recent songs</h3>{p.recent.length?p.recent.map(song=><button className="bm-recent" key={song.id} onClick={()=>{p.onPlay(song.id);closeSheet();}}><img src={song.cover} alt=""/><span><b>{song.title}</b><small>{song.artist}</small></span><Play size={18}/></button>):<p>Listen to a track to start your local history.</p>}</>}
   {currentSheet==='premium'&&<><span className="bm-premium-tag"><Sparkles size={17}/> BTUNE PLANS</span><h2>More ways to listen.</h2><p>Illustrative plans only. BTune does not collect subscriptions or payments.</p><div className="bm-plan-card"><b>Free preview</b><strong>₦0</strong><p>Original synthesized demos, local playlists and settings.</p><button onClick={closeSheet}>Current preview</button></div><div className="bm-plan-card purple"><b>BTune Plus · Planned</b><strong>Coming soon</strong><p>Planned licensed streams, premium audio quality, downloads and account sync.</p><button onClick={()=>inform('Subscription checkout is not connected.')}>Not available yet</button></div></>}
   {currentSheet==='updates'&&<><h2>BTune updates</h2><p>From the local demo library, not live notifications.</p>{p.recent.map(song=><button className="bm-recent" key={song.id} onClick={()=>{p.onPlay(song.id);closeSheet();}}><img src={song.cover} alt=""/><span><b>{song.title}</b><small>{song.artist}</small></span><Play size={18}/></button>)}{!p.recent.length&&<p>Nothing new to report yet. Start listening on Home.</p>}</>}
   {currentSheet==='create'&&<><h2>Make something new.</h2><p>Organize your listening in your own way.</p><button className="bm-create-entry" onClick={()=>{closeSheet();p.onNewPlaylist();}}><Plus size={23}/><span><b>Create playlist</b><small>Collect favorite songs</small></span><ChevronRight size={21}/></button><button className="bm-create-entry" onClick={()=>{closeSheet();p.onNewFolder();}}><FolderPlus size={23}/><span><b>Create playlist folder</b><small>Organize your collections</small></span><ChevronRight size={21}/></button></>}
  </div></div>}
  {status&&<div className="bm-toast" role="status"><CheckCircle2 size={17}/>{status}</div>}
 </>;
}
