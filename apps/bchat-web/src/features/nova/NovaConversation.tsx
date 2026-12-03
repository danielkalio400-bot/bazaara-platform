'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {api,BASE} from '../../lib/client';
import {useBChat} from '../../state/BChatContext';
import {activeAccount,deviceGet,devicePut} from '../../lib/device-store';
import {useExperience,readExperience} from '../../lib/experience';
import {novaPrompt,parseTopics,type NovaTopic,type NovaMessage} from '../../lib/experience-domain';
import {Icon,IconButton,Dialog,Field} from '../../components/ui';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../../../packages/platform-sync/src/react";


export const NOVA_CHAT='bchat-nova';
type Capabilities={configured:boolean;purposes:string[]};
export default function NovaConversation(){
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>loadCapabilities(),["chat","social"],{...({}),onAccessLost:()=>{__bzSyncGuard0();setTopics([]);setSelected('');setFailure('');setLoaded(false);setCaps(null);setChecking(true);}});

 const c=useBChat(),[prefs]=useExperience(c.user.id),owner=c.user.id,record='bchat:nova:'+owner;
 const [topics,setTopics]=useState<NovaTopic[]>([]),[selected,setSelected]=useState(''),[text,setText]=useState(''),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[loaded,setLoaded]=useState(false),[caps,setCaps]=useState<Capabilities|null>(null),[checking,setChecking]=useState(true),[modal,setModal]=useState(''),[title,setTitle]=useState('');
 const request=useRef<AbortController|null>(null),alive=useRef(true),bottom=useRef<HTMLDivElement>(null),rows=useRef(topics),composer=useRef<HTMLTextAreaElement>(null),check=useRef<AbortController|null>(null);
 useEffect(()=>{
  const key='bchat:nova-prompt:'+owner;
  const pending=sessionStorage.getItem(key);
  if(pending){setText(pending);sessionStorage.removeItem(key);}
 },[owner]);
 rows.current=topics;const topic=topics.find(t=>t.id===selected),messages=topic?.messages??[],available=!!caps?.configured&&caps.purposes.includes('ask');
 const loadCapabilities=useCallback(async()=>{
const __bzSyncCurrent0=__bzSyncGuard0();
check.current?.abort();const ac=new AbortController();check.current=ac;((value:Parameters<typeof setChecking>[0])=>__bzSyncCurrent0()?setChecking(value):undefined)(true);try{const next=await api.get<Capabilities>(BASE+'/nova',{signal:ac.signal,maxRetries:0});if(alive.current){((value:Parameters<typeof setCaps>[0])=>__bzSyncCurrent0()?setCaps(value):undefined)(next);((value:Parameters<typeof setFailure>[0])=>__bzSyncCurrent0()?setFailure(value):undefined)('');}}catch(error){if(alive.current&&!ac.signal.aborted){((value:Parameters<typeof setCaps>[0])=>__bzSyncCurrent0()?setCaps(value):undefined)(null);((value:Parameters<typeof setFailure>[0])=>__bzSyncCurrent0()?setFailure(value):undefined)(error instanceof Error?error.message:'Nova is unavailable. Try connecting again.');}}finally{if(alive.current&&!ac.signal.aborted)((value:Parameters<typeof setChecking>[0])=>__bzSyncCurrent0()?setChecking(value):undefined)(false);}},[]);
 useEffect(()=>{alive.current=true;void deviceGet(record).then(value=>{if(!alive.current)return;const next=readExperience(owner).novaHistory?parseTopics(value):[];setTopics(next);rows.current=next;setSelected(next[0]?.id??'');setLoaded(true);}).catch(error=>{if(alive.current){setLoaded(true);setFailure(error.message);}});void loadCapabilities();return()=>{alive.current=false;request.current?.abort();check.current?.abort();};},[owner,record,loadCapabilities]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:'end',behavior:prefs.reduceMotion?'instant':'smooth'});},[messages.length,busy,failure]);
 async function persist(next:NovaTopic[]){if(!alive.current||activeAccount()!==owner)return;rows.current=next;setTopics(next);if(readExperience(owner).novaHistory)await devicePut(record,next);}
 async function send(retry?:NovaMessage){
  if(request.current||!loaded||!available||!retry&&!text.trim())return;
  const input=retry?.text??text.trim(),now=new Date().toISOString(),id=selected||crypto.randomUUID();
  const current=rows.current.find(t=>t.id===id)??{id,title:input.slice(0,50),messages:[],updatedAt:now};
  const user:NovaMessage=retry?{...retry,state:'pending'}:{id:crypto.randomUUID(),role:'user',text:input,at:now,state:'pending'};
  const history=retry?current.messages.filter(m=>m.id!==retry.id):current.messages;
  const next=[{...current,messages:[...history,user].slice(-200),updatedAt:now},...rows.current.filter(t=>t.id!==id)].slice(0,50);
  const ac=new AbortController();request.current=ac;setSelected(id);setText('');setBusy(true);setFailure('');
  const mark=async(state:'sent'|'failed',reply?:NovaMessage)=>persist(rows.current.map(t=>t.id===id?{...t,messages:[...t.messages.map(m=>m.id===user.id?{...m,state}:m),...reply?[reply]:[]].slice(-200),updatedAt:reply?.at??now}:t));
  try{
   await persist(next);
   const result=await api.post<{text?:string}>(BASE+'/nova/assist',{purpose:'ask',prompt:novaPrompt(input,history.filter(m=>!m.state||m.state==='sent'),prefs.novaContinue,prefs.novaStyle),language:'English',messageIds:[],shareContext:false},{signal:ac.signal,maxRetries:0});
   if(!alive.current||activeAccount()!==owner)return;
   if(ac.signal.aborted)throw new DOMException('Stopped','AbortError');
   if(!result.text?.trim())throw Error('Nova returned an empty reply. Please retry.');
   await mark('sent',{id:crypto.randomUUID(),role:'assistant',text:result.text,at:new Date().toISOString(),state:'sent'});
  }catch(error){
   if(alive.current&&activeAccount()===owner){setFailure(ac.signal.aborted?'Reply stopped. You can retry your message.':error instanceof Error?error.message:'Nova could not reply. Your message is kept below.');try{await mark('failed');}catch{setFailure('This browser could not save the conversation. Copy your message before leaving.');}}
  }finally{if(alive.current)setBusy(false);if(request.current===ac)request.current=null;}
 }
 const newTopic=()=>{if(busy)return;setSelected('');setText('');setFailure('');composer.current?.focus();};
 return <section className="bc-thread bc-nova-conversation" aria-label="Nova conversation">
 <header className="bc-thread-header"><IconButton name="back" label="Back to chats" onClick={()=>c.go({tab:'chats'})}/><span className="bc-nova-chat-orb"><Icon name="lightning"/></span><div className="bc-nova-chat-title"><strong>Nova <small>AI</small></strong><span>{topic?.title||'Your Bazaara assistant'}</span></div><IconButton name="edit" label="New Nova conversation" disabled={busy} onClick={newTopic}/><IconButton name="more" label="Nova conversation options" onClick={()=>{setTitle(topic?.title??'');setModal('topics');}}/></header>
 <div className={'bc-nova-chat-state'+(available?' is-connected':'')}><span><i/>{checking?'Connecting to Nova…':available?'Ready to chat':'Nova is not connected yet'}</span><div>{!available&&<button disabled={checking} onClick={()=>void loadCapabilities()}>Check connection</button>}<button onClick={()=>c.go({tab:'settings',section:'nova'})}>Nova settings</button></div></div>
 <div className="bc-nova-chat-messages" aria-live="polite">
 {!messages.length&&<div className="bc-nova-start"><span className="bc-nova-chat-orb"><Icon name="lightning" size={34}/></span><span className="bc-kicker">NOVA · BY BAZAARA</span><h1>A little help.<br/>A new possibility.</h1><p>Ask a question, work through an idea, or find the words.</p><div>{['Help me write a thoughtful reply.','Help me plan my day.','Explain a difficult concept simply.'].map(p=><button key={p} onClick={()=>{setText(p);composer.current?.focus();}}><Icon name="lightning" size={17}/>{p}</button>)}</div>{!checking&&!available&&<p className="bc-nova-connect-note">Your Nova chat is here. Replies become available when the Nova service is connected.</p>}</div>}
 {messages.map(m=><article key={m.id} className={'bc-nova-bubble is-'+m.role+(m.state==='failed'?' is-failed':'')}><small>{m.role==='user'?'You':'Nova'}</small><p>{m.text}</p><footer>{m.state==='failed'&&<><span>Reply unavailable</span><button className="bc-nova-retry" disabled={busy||!available} onClick={()=>void send(m)}>Retry message</button></>}<time dateTime={m.at}>{new Date(m.at).toLocaleTimeString(c.data.prefs.dateLocale,{hour:'2-digit',minute:'2-digit'})}</time><button aria-label="Copy message" onClick={()=>void navigator.clipboard.writeText(m.text).then(()=>c.notice('Copied')).catch(error=>c.notice(error.message))}><Icon name="copy" size={14}/></button></footer></article>)}
 {busy&&<div className="bc-nova-thinking" role="status"><i/><i/><i/>Nova is thinking…</div>}
 {failure&&<div role="alert" className="bc-nova-error">{failure}<button onClick={()=>setFailure('')}>Dismiss</button></div>}<div ref={bottom}/>
 </div>
 <form className="bc-nova-chat-composer" onSubmit={e=>{e.preventDefault();void send();}}><div><textarea ref={composer} aria-label="Message Nova" placeholder="Message Nova…" value={text} maxLength={1600} disabled={busy||!loaded} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&c.data.prefs.enterSend){e.preventDefault();void send();}}}/>{busy?<button type="button" className="bc-nova-stop" onClick={()=>request.current?.abort()}>Stop</button>:<button className="bc-primary" aria-label="Send to Nova" disabled={!loaded||!text.trim()||!available}><Icon name="send"/></button>}</div><small>{prefs.novaHistory?'Topics saved on this browser.':'Temporary conversation.'} Only this Nova topic is shared. Nova can make mistakes.</small></form>
 {modal&&<Dialog title={modal==='delete'?'Delete Nova conversation':'Nova conversations'} close={()=>setModal('')}>{modal==='delete'?<><p>Delete “{title}” from this browser?</p><button className="bc-danger" disabled={busy} onClick={()=>void persist(rows.current.filter(t=>t.id!==selected)).then(()=>{setSelected('');setModal('');}).catch(error=>setFailure(error.message))}>Delete topic</button></>:<><button className="bc-primary" disabled={busy} onClick={()=>{newTopic();setModal('');}}>New conversation</button>{topics.map(t=><div className="bc-setting" key={t.id}><button disabled={busy} onClick={()=>{setSelected(t.id);setText('');setFailure('');setModal('');}}><strong>{t.title}</strong><small>{t.messages.length} messages</small></button><IconButton name="trash" label={'Delete '+t.title} disabled={busy} onClick={()=>{setSelected(t.id);setTitle(t.title);setModal('delete');}}/></div>)}{topic&&<form className="bc-form" onSubmit={e=>{e.preventDefault();void persist(rows.current.map(t=>t.id===selected?{...t,title:title.trim().slice(0,80)||t.title}:t)).then(()=>setModal('')).catch(error=>setFailure(error.message));}}><Field label="Rename current topic"><input required maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/></Field><button disabled={busy}>Rename</button></form>}</>}</Dialog>}
 </section>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
