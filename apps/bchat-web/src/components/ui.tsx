'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {initials,safeUrl} from "../../../../packages/bchat-core/src/index";
const paths:Record<string,ReactNode>={
 game:<><path d="M7 7h10c3 0 5 9 4 11-2 3-5-2-6-2H9c-1 0-4 5-6 2C2 16 4 7 7 7Z"/><path d="M8 10v5m-2.5-2.5h5M16 11h.01M18 14h.01"/></>,
 minus:<path d="M5 12h14"/>,
 chat:<><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6A8.4 8.4 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"/><path d="M8 9h8M8 13h5"/></>,
 status:<><path d="M12 3a9 9 0 0 1 8 5M21 12a9 9 0 0 1-5 8M12 21a9 9 0 0 1-8-5M3 12a9 9 0 0 1 5-8"/><circle cx="12" cy="12" r="4"/></>,
 channel:<><rect x="3" y="4" width="18" height="15" rx="5"/><path d="M8 9h8M8 13h5M8 19l-2 3"/></>,
 people:<><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M17 13a6 6 0 0 1 4 5v3"/></>,
 phone:<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 11.2 19 19.5 19.5 0 0 1 5 12.8a19.8 19.8 0 0 1-2.9-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7 12.8 12.8 0 0 0 .7 2.8 2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5 12.8 12.8 0 0 0 2.8.7 2 2 0 0 1 1.7 2Z"/>,
 video:<><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/></>,
 camera:<><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v11h20V9a2 2 0 0 0-2-2h-3Z"/><circle cx="12" cy="13" r="4"/></>,
 more:<><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></>,
 search:<><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></>,
 plus:<path d="M12 4v16M4 12h16"/>,back:<path d="m12 4-8 8 8 8M4 12h17"/>,next:<path d="m9 5 7 7-7 7"/>,close:<path d="m5 5 14 14M19 5 5 19"/>,
 check:<path d="m4 12 5 5L20 6"/>,checks:<><path d="m2 12 5 5L18 6M11 17 22 6"/></>,
 mic:<><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></>,
 mute:<><path d="m3 3 18 18M9 9v3a3 3 0 0 0 5 2M9 5a3 3 0 0 1 6 0v5M5 10v2a7 7 0 0 0 12 5M19 10v2M12 19v3"/></>,
 smile:<><circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M8 9h.1M16 9h.1"/></>,
 send:<><path d="m3 3 18 9-18 9 4-9-4-9ZM7 12h14"/></>,
 attach:<path d="m21 11-9 9a6 6 0 0 1-8.5-8.5L13 2a4 4 0 0 1 5.7 5.7l-9.5 9.5a2 2 0 0 1-2.8-2.8L15 6"/>,
 settings:<><path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/></>,
 lock:<><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v4"/></>,
 bell:<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
 storage:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M7 6h.1M7 12h.1M7 18h.1"/></>,
 archive:<><rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M9 12h6"/></>,
 star:<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>,
 pin:<><path d="m16 3 5 5-4 2-3 6-6-6 6-3 2-4ZM10 14l-7 7"/></>,
 trash:<><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></>,
 reply:<path d="m10 5-7 6 7 6v-4c5 0 8 2 11 6-1-9-5-11-11-11V5Z"/>,
 forward:<path d="m14 5 7 6-7 6v-4c-5 0-8 2-11 6C4 10 8 8 14 8V5Z"/>,
 copy:<><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>,
 info:<><circle cx="12" cy="12" r="9"/><path d="M12 10v7M12 7h.1"/></>,
 image:<><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m21 15-5-5L5 21"/></>,
 file:<><path d="M14 2H4v20h16V8l-6-6ZM14 2v6h6M8 12h8M8 16h8"/></>,
 location:<><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></>,
 poll:<><path d="M5 20V9M12 20V3M19 20v-7"/><circle cx="5" cy="5" r="1"/><circle cx="19" cy="9" r="1"/></>,
 calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h.1M12 15h.1M17 15h.1"/></>,
 eye:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
 download:<><path d="M12 3v12m-5-5 5 5 5-5M3 17v4h18v-4"/></>,
 shield:<><path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6l9-4Z"/><path d="m7 12 3 3 7-7"/></>,
 device:<><rect x="3" y="3" width="18" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></>,
 link:<><path d="m10 14 4-4M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/></>,
 pause:<path d="M8 4v16M16 4v16"/>,play:<path d="m7 3 14 9-14 9V3Z"/>,stop:<rect x="5" y="5" width="14" height="14" rx="2"/>,
 screen:<><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4m-4-11 4-4 4 4M12 6v8"/></>,
 logout:<><path d="M9 3H3v18h6M9 12h12m-5-5 5 5-5 5"/></>,
 help:<><circle cx="12" cy="12" r="9"/><path d="M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.1"/></>,
 edit:<><path d="m15 3 6 6-12 12H3v-6L15 3ZM12 6l6 6"/></>,
 broadcast:<><path d="m3 9 14-5v16L3 15V9ZM17 9h4v6h-4M5 16l2 6h4l-2-5"/></>,
 clock:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
 globe:<><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
 folder:<path d="M3 5h7l2 3h9v13H3V5Z"/>,
 ban:<><circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/></>,
 volume:<><path d="m4 9 5 0 5-5v16l-5-5H4V9ZM18 8a6 6 0 0 1 0 8M20 4a12 12 0 0 1 0 16"/></>,
 qr:<><path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3v3h-3zM21 15v6h-3M12 3v3M12 12h3M3 12h3M12 18v3"/></>,
 heart:<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>,
 lightning:<path d="m13 2-9 12h7l-1 8 10-13h-8l1-7Z"/>,
 filter:<path d="M3 4h18l-7 8v8l-4-2v-6L3 4Z"/>,
 refresh:<><path d="M20 7V2l-4 4a9 9 0 1 0 4 13M20 7h-5"/></>,
 switch:<><path d="M3 7h18m-4-4 4 4-4 4M21 17H3m4-4-4 4 4 4"/></>,
};
export function Icon({name,size=24}:{name:string;size?:number}){return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]??paths.info}</svg>;}
export function IconButton({name,label,onClick,disabled,pressed,className=''}:{name:string;label:string;onClick:()=>void;disabled?:boolean;pressed?:boolean;className?:string}){return <button type="button" className={'bc-icon '+className} title={label} aria-label={label} aria-pressed={pressed} onClick={onClick} disabled={disabled}><Icon name={name}/></button>;}
export function Avatar({name,url,size=48,status=false}:{name:string;url?:string|null;size?:number;status?:boolean}){return <span className={'bc-avatar'+(status?' bc-ring':'')} style={{width:size,height:size,minWidth:size}}>{<span>{initials(name)}</span>}{url?<img src={url} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>:null}</span>;}
export function Dialog({title,children,close,wide=false}:{title:string;children:ReactNode;close:()=>void;wide?:boolean}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const d=ref.current;d?.showModal();return()=>d?.close();},[]);return <dialog aria-label={title} ref={ref} className={'bc-dialog'+(wide?' bc-wide':'')} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}><header><h2>{title}</h2><IconButton name="close" label="Close dialog" onClick={close}/></header><div className="bc-dialog-body">{children}</div></dialog>;}
export type MenuItem={label:string;icon?:string;action:()=>void;danger?:boolean;disabled?:boolean};
export function Menu({items,close,label='Menu'}:{items:MenuItem[];close:()=>void;label?:string}){const ref=useRef<HTMLDivElement>(null),closeRef=useRef(close);closeRef.current=close;useEffect(()=>{ref.current?.querySelector<HTMLButtonElement>('button')?.focus();const click=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))closeRef.current();};document.addEventListener('pointerdown',click);return()=>document.removeEventListener('pointerdown',click);},[]);return <div ref={ref} className="bc-menu" role="menu" aria-label={label} onKeyDown={e=>{if(e.key==='Escape'){close();e.stopPropagation();}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const buttons=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];const i=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}}}>{items.map((x,i)=><button key={i} type="button" role="menuitem" disabled={x.disabled} className={x.danger?'bc-danger':''} onClick={()=>{close();x.action();}}>{x.icon&&<Icon name={x.icon} size={20}/>}<span>{x.label}</span></button>)}</div>;}
export function Empty({icon,title,body,action}:{icon:string;title:string;body:string;action?:ReactNode}){return <div className="bc-empty"><div className="bc-empty-icon"><Icon name={icon} size={42}/></div><h2>{title}</h2><p>{body}</p>{action}</div>;}
export function Toggle({label,description,value,onChange,disabled=false}:{label:string;description?:string;value:boolean;onChange:(value:boolean)=>void;disabled?:boolean}){return <label className="bc-setting"><span><strong>{label}</strong>{description&&<small>{description}</small>}</span><input className="bc-switch" type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)} disabled={disabled}/></label>;}
export function SettingRow({title,detail,icon,children,onClick,danger=false}:{title:string;detail?:string;icon?:string;children?:ReactNode;onClick?:()=>void;danger?:boolean}){const body=<>{icon&&<Icon name={icon}/>}<span><strong>{title}</strong>{detail&&<small>{detail}</small>}</span>{children??(onClick?<Icon name="next" size={18}/>:null)}</>;return onClick?<button type="button" className={'bc-setting'+(danger?' bc-danger':'')} onClick={onClick}>{body}</button>:<div className="bc-setting">{body}</div>;}
export function Field({label,children}:{label:string;children:ReactNode}){return <label className="bc-field"><span>{label}</span>{children}</label>;}
export const EMOJI=['😀','😁','😂','🤣','😊','🥰','😍','😎','🥳','🙂','🙃','😉','🤔','🤭','😏','😌','😔','😢','😭','😤','😡','🤯','😱','😴','🤗','🤝','👏','🙌','👍','👎','👊','✊','🤞','✌️','🫶','❤️','💜','💙','🩵','💚','💛','🧡','🖤','🤍','💔','🔥','✨','⭐','🎉','🎊','💯','✅','🙏','💪','👀','🎂','🍾','☕','🍕','🍔','⚽','🏀','🎮','🎵','🎤','📷','🌍','🚀','🌅','🌙','🌸','💐','🐶','🐱','🦋','📚','💻','🏠','🚗','✈️'];
export const REACTIONS=['👍','❤️','😂','😮','😢','🙏'];
export function MessageText({body,links=true}:{body:string;links?:boolean}){const pattern=/(https?:\/\/[^\s<>]+|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g;return <div className="bc-message-text">{body.split(pattern).map((s,i)=>{if(/^https?:/.test(s)&&links){const url=safeUrl(s);return url?<a key={i} href={url} target="_blank" rel="noopener noreferrer nofollow">{s}</a>:s;}if(s.startsWith('*')&&s.endsWith('*'))return <strong key={i}>{s.slice(1,-1)}</strong>;if(s.startsWith('_')&&s.endsWith('_'))return <em key={i}>{s.slice(1,-1)}</em>;if(s.startsWith('~')&&s.endsWith('~'))return <del key={i}>{s.slice(1,-1)}</del>;if(s.startsWith('`')&&s.endsWith('`'))return <code key={i}>{s.slice(1,-1)}</code>;return s;})}</div>;}
