'use client';
import {useEffect,useRef} from 'react';
import {CarFront,Check,ShieldCheck,X} from 'lucide-react';
export default function AutoPermission({origin,onApprove,onDecline,notice}:{notice?:string;origin:string;onApprove:()=>void;onDecline:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=dialog.current;d?.showModal();return()=>d?.close();},[]);
 return <dialog className="bt-auto-permission" ref={dialog} aria-labelledby="auto-permission-title" onCancel={onDecline}><div className="bt-auto-permission-brand"><span>♫</span><i>↔</i><span><CarFront size={28}/></span></div><small>BTUNE + BAZAARA AUTO</small><h2 id="auto-permission-title">Your soundtrack.<br/>Along for the ride.</h2><p>Allow Auto to show your current track and control playback? When signed in, BazID remembers this approval until you disconnect.</p><ul><li><Check size={17}/>Track title, artist and playback progress</li><li><Check size={17}/>Playback, shuffle, repeat, seek and volume</li><li><Check size={17}/>Lower audio for guidance; pause for supported calls</li><li><ShieldCheck size={17}/>Your account and files stay in BTune</li></ul><div className="bt-auto-origin">Connecting to <strong>{origin}</strong></div>{notice&&<p role="status">{notice}</p>}<div className="bt-auto-permission-actions"><button onClick={onDecline}><X size={16}/>Not now</button><button autoFocus onClick={onApprove}>Connect Auto <Check size={17}/></button></div><small>You can disconnect at any time.</small></dialog>;
}
