
'use client';
// BCHAT_MANUAL_20261020
import {useEffect,useState,type ComponentProps} from 'react';
import {api,BASE,upload} from '../../lib/client';
import {useBChat} from '../../state/BChatContext';
import {
  Dialog,Field,Icon,Avatar,Empty,MessageText
} from '../../components/ui';
import LegacySettings from '../settings/Settings';
import LegacyPeople from '../contacts/People';
import {
  chatName,type Message
} from '../../../../../packages/bchat-core/src/index';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../../../packages/platform-sync/src/react";


const endpoint=BASE+'/modern';

function useModern(){
const __bzEffectGuard0=useSyncGuard();

  const c=useBChat();
  const [value,setValue]=useState<any>(null);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);

  useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();

    const ac=new AbortController();
    ((value:Parameters<typeof setValue>[0])=>__bzEffectCurrent0()?setValue(value):undefined)(null);
    void api.get<any>(endpoint+'/profile',{signal:ac.signal,maxRetries:0})
      .then(v=>{((value:Parameters<typeof setValue>[0])=>__bzEffectCurrent0()?setValue(value):undefined)(v);((value:Parameters<typeof setError>[0])=>__bzEffectCurrent0()?setError(value):undefined)('');})
      .catch(e=>{if(!ac.signal.aborted)((value:Parameters<typeof setError>[0])=>__bzEffectCurrent0()?setError(value):undefined)(e.message);});
    return()=>ac.abort();
  },[c.user.id,revision],["account","chat","notifications"],{...({}),onAccessLost:()=>{__bzEffectGuard0();setValue(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setRevision(0);}});

  return {
    value,error,reload:()=>setRevision(v=>v+1)
  };
}

export function InboxTools({query}:{query:string}){
  const c=useBChat(),m=useModern();

  function nova(){
    if(query.trim()){
      sessionStorage.setItem('bchat:nova-prompt:'+c.user.id,query.trim());
    }
    c.go({tab:'chats',chat:'bchat-nova'});
  }

  return <div className="bm-inbox-tools">
    <button onClick={nova}>Ask Nova</button>
    <button disabled={c.busy} onClick={()=>void c.run(
      ()=>api.post(endpoint+'/bulk',{action:'read'}),
      'Conversations marked read'
    )}>Read all</button>
    <button disabled={c.busy} onClick={()=>{
      if(!m.value?.premium){
        c.go({tab:'settings',section:'premium'});return;
      }
      void c.run(
        ()=>api.post(endpoint+'/bulk',{action:'unread'}),
        'Conversations marked unread'
      );
    }}>Unread all <small>Premium</small></button>
    <button onClick={()=>c.go({tab:'settings',section:'identity'})}>
      Add by username
    </button>
    <button onClick={()=>c.go({tab:'chats',chat:'bchat-demo'})}>
      Demo chat
    </button>
  </div>;
}

export function ModernPeople(props:ComponentProps<typeof LegacyPeople>){
  const [adding,setAdding]=useState(false);

  return <>
    <LegacyPeople {...props}/>
    <div className="bm-contact-shortcut">
      <button onClick={()=>setAdding(true)}>Add by username and contact code</button>
    </div>
    {adding&&<AddContact close={()=>setAdding(false)}/>}
  </>;
}

function AddContact({close}:{close:()=>void}){
  const c=useBChat();
  const [username,setUsername]=useState('');
  const [code,setCode]=useState('');

  return <Dialog title="Add a BChat contact" close={close}>
    <form className="bc-form" onSubmit={e=>{
      e.preventDefault();
      void c.run(async()=>{
        await api.post(endpoint+'/contacts/request',{
          username:username.trim().replace(/^@/,''),
          code:code.trim()
        });
        close();
      },'Contact request sent. The owner can approve it.');
    }}>
      <Field label="Username">
        <input required autoComplete="off" value={username}
          onChange={e=>setUsername(e.target.value)}
          placeholder="@username"/>
      </Field>
      <Field label="Contact code">
        <input required autoComplete="off" value={code}
          onChange={e=>setCode(e.target.value)}/>
      </Field>
      <p className="bc-hint">
        Ask for their BChat contact code. Login and recovery codes are separate.
      </p>
      <button className="bc-primary" disabled={c.busy}>Send request</button>
    </form>
  </Dialog>;
}

export function ModernSettings(
  props:ComponentProps<typeof LegacySettings>
){
  const c=useBChat();
  const section=c.route.section??'';
  const modern=['identity','receipts','about-editor','premium','starred'];

  return <div className="bm-settings">
    <div className="bm-settings-tools">
      {[
        ['identity','Username & requests'],
        ['receipts','Read receipts'],
        ['about-editor','About'],
        ['starred','Starred'],
        ['premium','Premium']
      ].map(([id,name])=><button key={id}
        aria-pressed={section===id}
        onClick={()=>c.go({tab:'settings',section:id})}>
        {name}
      </button>)}
    </div>

    {modern.includes(section)
      ?<section className="bm-page">
        <button onClick={()=>c.go({tab:'settings'})}>← All settings</button>
        {section==='identity'&&<Identity/>}
        {section==='receipts'&&<Receipts/>}
        {section==='about-editor'&&<AboutEditor/>}
        {section==='starred'&&<Starred/>}
        {section==='premium'&&<Premium/>}
      </section>
      :<LegacySettings {...props}/>}
  </div>;
}

function Identity(){
  const c=useBChat(),m=useModern();
  const [username,setUsername]=useState('');
  const [add,setAdd]=useState(false);
  const [numbers,setNumbers]=useState<Record<string,string>>({});

  useEffect(()=>{
    if(m.value)setUsername(m.value.profile.username);
  },[m.value]);

  async function respond(row:any,approve:boolean){
    await c.run(async()=>{
      await api.post(endpoint+'/requests/'+encodeURIComponent(row.id)+'/respond',{
        approve,
        ...(approve&&row.kind==='MODERN_PHONE_REQUEST'
          ?{phone:numbers[row.id]??''}:{})
      });
      m.reload();
    },approve?'Request approved':'Request declined');
  }

  return <>
    <h1>Your BChat identity</h1>
    <p>Your username is public. Phone numbers are shared by owner approval.</p>
    {m.error&&<p role="alert">{m.error}</p>}

    <form className="bc-form bm-card" onSubmit={e=>{
      e.preventDefault();
      void c.run(async()=>{
        await api.patch(endpoint+'/profile',{
          username:username.trim().replace(/^@/,'').toLowerCase()
        });
        m.reload();
      },'Username saved');
    }}>
      <Field label="Username">
        <input required minLength={3} maxLength={24}
          pattern="[A-Za-z][A-Za-z0-9_]{2,23}"
          value={username} onChange={e=>setUsername(e.target.value)}/>
      </Field>
      <button className="bc-primary" disabled={c.busy}>Save username</button>
    </form>

    {m.value?.profile.contactCode&&<div className="bm-card">
      <h2>Your contact code</h2>
      <code className="bm-code">{m.value.profile.contactCode}</code>
      <div className="bc-actions">
        <button onClick={()=>void navigator.clipboard.writeText(
          '@'+m.value.profile.username+'\n'+m.value.profile.contactCode
        ).then(()=>c.notice('Username and contact code copied'))
          .catch(()=>c.notice('Select the contact code to copy it.'))}>
          Copy contact details
        </button>
        <button disabled={c.busy} onClick={()=>void c.run(async()=>{
          await api.patch(endpoint+'/profile',{
            username:m.value.profile.username,rotateCode:true
          });
          m.reload();
        },'Contact code replaced')}>Replace code</button>
      </div>
    </div>}

    <button className="bc-primary" onClick={()=>setAdd(true)}>Add a contact</button>

    <h2>Phone-number requests</h2>
    <div className="bm-card">
      {c.data.contacts.filter(x=>x.userId).map(contact=>
        <div className="bm-row" key={contact.id}>
          <span>{contact.name}{contact.handle?' · @'+contact.handle:''}</span>
          <button disabled={c.busy} onClick={()=>void c.run(
            ()=>api.post(endpoint+'/phone/request',{ownerId:contact.userId}),
            'Phone-number request sent'
          )}>Request number</button>
        </div>
      )}
      {!c.data.contacts.some(x=>x.userId)&&<p>Add and approve a contact first.</p>}
    </div>

    <h2>Requests</h2>
    {(m.value?.requests??[]).map((row:any)=><div className="bm-card" key={row.id}>
      <strong>{row.fromName}</strong>
      <p>{row.kind==='MODERN_PHONE_REQUEST'?'Phone-number request':'Contact request'}
        {' · '}{row.status}</p>

      {row.ownerUserId===c.user.id&&row.status==='pending'&&<>
        {row.kind==='MODERN_PHONE_REQUEST'&&<Field label="Number you want to share">
          <input type="tel" placeholder="+234…"
            value={numbers[row.id]??''}
            onChange={e=>setNumbers({...numbers,[row.id]:e.target.value})}/>
        </Field>}
        <div className="bc-actions">
          <button disabled={c.busy} onClick={()=>void respond(row,true)}>Approve</button>
          <button disabled={c.busy} onClick={()=>void respond(row,false)}>Decline</button>
        </div>
      </>}

      {row.kind==='MODERN_PHONE_REQUEST'&&row.status==='approved'&&
        <p>Shared number: <strong>{row.phone}</strong></p>}
    </div>)}

    {add&&<AddContact close={()=>setAdd(false)}/>}
  </>;
}

function Receipts(){
  const c=useBChat(),m=useModern();
  const [mode,setMode]=useState('all');
  const [ids,setIds]=useState<string[]>([]);

  useEffect(()=>{
    if(!m.value)return;
    setMode(m.value.profile.receiptMode);
    setIds(m.value.profile.receiptIds);
  },[m.value]);

  return <>
    <h1>Read receipts</h1>
    <p>Selected-contact rules apply to future receipts.</p>
    {m.error&&<p role="alert">{m.error}</p>}
    <form className="bc-form bm-card" onSubmit={e=>{
      e.preventDefault();
      void c.run(async()=>{
        await api.patch(endpoint+'/profile',{receiptMode:mode,receiptIds:ids});
        await api.patch(BASE+'/preferences',{readReceipts:mode!=='none'});
        m.reload();
      },'Read-receipt rules saved');
    }}>
      <Field label="Share read receipts with">
        <select value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="all">Everyone</option>
          <option value="none">Nobody</option>
          <option value="only" disabled={!m.value?.premium}>
            Selected contacts · Premium
          </option>
          <option value="except" disabled={!m.value?.premium}>
            Everyone except selected contacts · Premium
          </option>
        </select>
      </Field>
      {(mode==='only'||mode==='except')&&
        c.data.contacts.filter(x=>x.userId).map(contact=>
          <label className="bm-row" key={contact.id}>
            <span>{contact.name}</span>
            <input type="checkbox" checked={ids.includes(contact.userId!)}
              onChange={e=>setIds(e.target.checked
                ?[...ids,contact.userId!]
                :ids.filter(id=>id!==contact.userId))}/>
          </label>
        )}
      <p className="bc-hint">
        Marking a chat unread changes its inbox label. It does not retract a receipt.
      </p>
      <button className="bc-primary" disabled={c.busy||!m.value}>Save rules</button>
    </form>
  </>;
}

function AboutEditor(){
  const c=useBChat(),m=useModern();
  const [text,setText]=useState('');
  const [hours,setHours]=useState(24);

  useEffect(()=>{
    if(m.value)setText(m.value.about??'');
  },[m.value]);

  return <>
    <h1>About</h1>
    <div className="bm-card bm-about-preview">{text||'Your About preview'}</div>
    <form className="bc-form bm-card" onSubmit={e=>{
      e.preventDefault();
      void c.run(
        ()=>api.patch(endpoint+'/profile',{about:text,aboutHours:hours}),
        'About saved'
      );
    }}>
      <Field label="About text">
        <textarea maxLength={280} value={text}
          onChange={e=>setText(e.target.value)}/>
      </Field>
      <small>{text.length}/280</small>
      <Field label="Duration">
        <select value={hours} onChange={e=>setHours(Number(e.target.value))}>
          <option value={6}>6 hours</option>
          <option value={12}>12 hours</option>
          <option value={24}>24 hours</option>
          <option value={48}>48 hours</option>
          <option value={0}>Until I change it</option>
        </select>
      </Field>
      <div className="bm-inbox-tools">
        {['Available to chat','Studying 📚','Taking a break','Focused on something good']
          .map(s=><button type="button" key={s} onClick={()=>setText(s)}>{s}</button>)}
      </div>
      <button type="button" onClick={()=>c.go({
        tab:'settings',section:'privacy'
      })}>Choose who can see About</button>
      <div className="bc-actions">
        <button className="bc-primary" disabled={c.busy}>Save</button>
        <button type="button" disabled={c.busy} onClick={()=>void c.run(
          ()=>api.patch(endpoint+'/profile',{about:'',aboutHours:0}),
          'About cleared'
        ).then(ok=>{if(ok)setText('');})}>Clear</button>
      </div>
    </form>
  </>;
}

function Starred(){
const __bzEffectGuard1=useSyncGuard();

  const c=useBChat(),m=useModern();
  const [rows,setRows]=useState<Message[]>([]);
  const [labels,setLabels]=useState<Record<string,string>>({});
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState('all');
  const [collection,setCollection]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [revision,setRevision]=useState(0);

  useSyncEffect(()=>{
const __bzEffectCurrent1=__bzEffectGuard1();

    const ac=new AbortController();((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(true);
    void Promise.all([
      api.get<{messages:Message[]}>(BASE+'/starred',{signal:ac.signal}),
      api.get<{labels:Record<string,string>}>(endpoint+'/collections',{signal:ac.signal})
    ]).then(([messages,groups])=>{
      ((value:Parameters<typeof setRows>[0])=>__bzEffectCurrent1()?setRows(value):undefined)(messages.messages);((value:Parameters<typeof setLabels>[0])=>__bzEffectCurrent1()?setLabels(value):undefined)(groups.labels);((value:Parameters<typeof setError>[0])=>__bzEffectCurrent1()?setError(value):undefined)('');
    }).catch(e=>{if(!ac.signal.aborted)((value:Parameters<typeof setError>[0])=>__bzEffectCurrent1()?setError(value):undefined)(e.message);})
      .finally(()=>{if(!ac.signal.aborted)((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(false);});
    return()=>ac.abort();
  },[c.user.id,revision],["account","chat","notifications"],{...({}),onAccessLost:()=>{__bzEffectGuard1();setRows([]);setLabels({});setError('Your access changed. Sign in again or contact an authorized administrator.');setLoading(true);setRevision(0);}});

  const visible=rows.filter(message=>{
    const type=message.attachment?.contentType??'';
    return (
      kind==='all'||kind==='text'&&!message.attachment||
      kind==='photos'&&type.startsWith('image/')||
      kind==='videos'&&type.startsWith('video/')||
      kind==='files'&&!!message.attachment&&!/^(image|video)\//.test(type)
    )&&[
      message.body,message.attachment?.name,labels[message.id],
      c.conversations.find(x=>x.id===message.conversationId)
        ?chatName(c.conversations.find(x=>x.id===message.conversationId)!,c.user.id,c.data.contacts)
        :''
    ].join(' ').toLowerCase().includes(query.toLowerCase());
  });

  return <>
    <h1>Starred messages</h1>
    <div className="bm-card">
      <input className="bm-search" value={query}
        onChange={e=>setQuery(e.target.value)}
        placeholder="Search saved text, files, chats, or collections"/>
      <div className="bm-inbox-tools">
        {['all','text','photos','videos','files'].map(k=><button key={k}
          aria-pressed={kind===k} onClick={()=>setKind(k)}>{k}</button>)}
      </div>
    </div>

    {error&&<div role="alert" className="bm-card">
      <p>{error}</p><button onClick={()=>setRevision(v=>v+1)}>Retry</button>
    </div>}
    {loading&&<p role="status">Loading starred messages…</p>}

    {m.value?.premium&&<div className="bm-card bc-form">
      <Field label="Collection for selected messages">
        <input maxLength={60} value={collection}
          onChange={e=>setCollection(e.target.value)}
          placeholder="Study, work, ideas…"/>
      </Field>
      <button disabled={!selected.length||c.busy} onClick={()=>void c.run(async()=>{
        const r=await api.post<{labels:Record<string,string>}>(
          endpoint+'/collections',{messageIds:selected,collection}
        );
        setLabels(r.labels);setSelected([]);
      },'Collection updated')}>Apply to {selected.length} selected</button>
    </div>}

    {visible.map(message=>{
      const conversation=c.conversations.find(x=>x.id===message.conversationId);
      const sender=message.senderUserId===c.user.id?'You':
        conversation?.participants.find(x=>x.id===message.senderUserId)?.displayName??'Member';

      return <article className="bm-star bm-card" key={message.id}>
        <header className="bm-row">
          <span><strong>{sender}</strong><small>
            {conversation?chatName(conversation,c.user.id,c.data.contacts):'Conversation'}
          </small></span>
          {m.value?.premium&&<input type="checkbox"
            aria-label="Select starred message"
            checked={selected.includes(message.id)}
            onChange={e=>setSelected(e.target.checked
              ?[...selected,message.id]
              :selected.filter(id=>id!==message.id))}/>}
        </header>

        {message.body&&<div className="bm-star-text">
          <MessageText body={message.body}/>
        </div>}
        {message.attachment?.contentType.startsWith('image/')&&
          <img loading="lazy" className="bm-star-image"
            src={message.attachment.url} alt={message.attachment.name}/>}
        {message.attachment&&<p>↳ {message.attachment.name}</p>}
        {labels[message.id]&&<span className="bm-badge">{labels[message.id]}</span>}

        <footer className="bm-row">
          <time>{new Date(message.createdAt).toLocaleString(c.data.prefs.dateLocale)}</time>
          <button onClick={()=>c.go({
            tab:'chats',chat:message.conversationId,message:message.id
          })}>Open message →</button>
        </footer>
      </article>;
    })}

    {!loading&&!error&&!visible.length&&<Empty icon="star"
      title="No matching starred messages"
      body="Star messages from a conversation to keep them here."/>}
  </>;
}

function Premium(){
  const m=useModern();
  return <>
    <h1>BChat Premium</h1>
    <div className="bm-premium-hero">
      <Icon name="star" size={38}/>
      <h2>{m.value?.premium?'Premium access is active':'Your Basic account'}</h2>
      <p>Extra organization, privacy choices, appearance, and capacity.</p>
    </div>
    <div className="bm-card">
      <h2>Controls included in this patch</h2>
      <ul>
        <li>Bulk Mark unread</li>
        <li>Read receipts for selected contacts and exceptions</li>
        <li>Starred collections</li>
        <li>Higher status-video resolution limit</li>
      </ul>
      <p>Username discovery and owner-approved number sharing are free.</p>
    </div>
    <div className="bm-card">
      <h2>Service setup still required</h2>
      <p>
        Subscription checkout, expanded games, streaming, device allowances,
        and model-specific Nova access need their service implementations.
      </p>
    </div>
    {m.error&&<p role="alert">{m.error}</p>}
  </>;
}

export function StatusComposer({close}:{close:()=>void}){
  const c=useBChat();
  const [body,setBody]=useState('');
  const [hours,setHours]=useState(24);
  const [background,setBackground]=useState('blue');
  const [audience,setAudience]=useState(c.data.prefs.statusAudience);
  const [ids,setIds]=useState<string[]>(c.data.prefs.statusContacts);
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  const [valid,setValid]=useState(true);
  const [problem,setProblem]=useState('');
  const [progress,setProgress]=useState(0);

  useEffect(()=>{
    if(!file){setPreview('');setValid(true);return;}
    const url=URL.createObjectURL(file);
    let active=true;
    setPreview(url);setProblem('');setValid(!file.type.startsWith('video/'));

    if(file.size>200*1024*1024){
      setProblem('Choose media smaller than 200 MB.');setValid(false);
    }else if(file.type.startsWith('video/')){
      const video=document.createElement('video');
      video.preload='metadata';
      video.onloadedmetadata=()=>{
        if(!active)return;
        const ok=Number.isFinite(video.duration)&&video.duration>0&&video.duration<=300;
        setValid(ok);
        if(!ok)setProblem('Status videos must be five minutes or shorter.');
      };
      video.onerror=()=>{
        if(active){setValid(false);setProblem('This video could not be read.');}
      };
      video.src=url;
    }

    return()=>{active=false;URL.revokeObjectURL(url);};
  },[file]);

  return <Dialog title="Create status" close={close}>
    <form className="bc-form" onSubmit={e=>{
      e.preventDefault();
      if(!valid)return;
      void c.run(async()=>{
        const assetId=file?await upload(file,setProgress):undefined;
        await api.post(BASE+'/statuses',{
          body,background,expiresHours:hours,audience,audienceIds:ids,
          ...(assetId?{assetId}:{})
        });
        close();
      },'Status published');
    }}>
      <div className="bm-status-preview" data-background={background}>
        {preview&&file?.type.startsWith('image/')&&<img src={preview} alt="Status preview"/>}
        {preview&&file?.type.startsWith('video/')&&<video src={preview} controls playsInline/>}
        <p>{body||(!file?'What would you like to share?':'')}</p>
      </div>

      <Field label="Status text">
        <textarea maxLength={2000} value={body}
          onChange={e=>setBody(e.target.value)}/>
      </Field>

      <div className="bm-inbox-tools">
        <label className="bm-picker">Photo or video
          <input hidden type="file" accept="image/*,video/*"
            onChange={e=>setFile(e.target.files?.[0]??null)}/>
        </label>
        <label className="bm-picker">Camera
          <input hidden type="file" accept="image/*" capture="environment"
            onChange={e=>setFile(e.target.files?.[0]??null)}/>
        </label>
        {file&&<button type="button" onClick={()=>setFile(null)}>Remove media</button>}
      </div>

      <Field label="Status duration">
        <select value={hours} onChange={e=>setHours(Number(e.target.value))}>
          {[6,12,24,48].map(h=><option key={h} value={h}>{h} hours</option>)}
        </select>
      </Field>
      <Field label="Audience">
        <select value={audience} onChange={e=>setAudience(e.target.value as typeof audience)}>
          <option value="contacts">My contacts</option>
          <option value="except">My contacts except…</option>
          <option value="only">Only selected contacts</option>
        </select>
      </Field>
      {audience!=='contacts'&&c.data.contacts.filter(x=>x.userId).map(contact=>
        <label className="bm-row" key={contact.id}>
          <span>{contact.name}</span>
          <input type="checkbox" checked={ids.includes(contact.userId!)}
            onChange={e=>setIds(e.target.checked
              ?[...ids,contact.userId!]:ids.filter(id=>id!==contact.userId))}/>
        </label>
      )}
      <Field label="Background">
        <select value={background} onChange={e=>setBackground(e.target.value)}>
          {['blue','violet','mint','sand','plain'].map(v=><option key={v}>{v}</option>)}
        </select>
      </Field>

      {problem&&<p role="alert">{problem}</p>}
      {progress>0&&<progress value={progress} max={100}/>}
      <button className="bc-primary"
        disabled={c.busy||!valid||(!body.trim()&&!file)}>
        {c.busy?'Publishing…':'Publish status'}
      </button>
    </form>
  </Dialog>;
}

export function CommunityWizard({close}:{close:()=>void}){
  const c=useBChat();
  const [step,setStep]=useState(0);
  const [name,setName]=useState('');
  const [description,setDescription]=useState('');
  const [groups,setGroups]=useState<string[]>([]);

  const available=c.conversations.filter(x=>
    x.info?.type==='group'&&x.info.admins.includes(c.user.id)&&!x.info.communityId
  );

  return <Dialog title="Create a community" close={close}>
    <div className="bm-steps" aria-label="Creation progress">
      {['Details','Groups','Review'].map((label,index)=>
        <span className={step===index?'is-current':''} key={label}>
          {index+1}. {label}
        </span>
      )}
    </div>

    <form className="bc-form" onSubmit={e=>{
      e.preventDefault();
      if(step<2){setStep(step+1);return;}
      void c.run(async()=>{
        const result=await api.post<{community:{id:string}}>(BASE+'/communities',{
          name:name.trim(),description,groupIds:groups
        });
        c.go({tab:'communities',community:result.community.id});
        close();
      },'Community created');
    }}>
      {step===0&&<>
        <Field label="Community name">
          <input required maxLength={100} value={name}
            onChange={e=>setName(e.target.value)}/>
        </Field>
        <Field label="Description">
          <textarea maxLength={1000} value={description}
            onChange={e=>setDescription(e.target.value)}/>
        </Field>
      </>}

      {step===1&&<>
        <h2>Add existing groups</h2>
        {available.map(group=><label className="bm-row" key={group.id}>
          <span>{group.info!.name}</span>
          <input type="checkbox" checked={groups.includes(group.id)}
            onChange={e=>setGroups(e.target.checked
              ?[...groups,group.id]:groups.filter(id=>id!==group.id))}/>
        </label>)}
        {!available.length&&<p>You can create the community and add groups later.</p>}
      </>}

      {step===2&&<div className="bm-card">
        <h2>{name}</h2><p>{description}</p>
        <p>{groups.length} existing groups selected.</p>
        <p>An announcement group will be created automatically.</p>
      </div>}

      <div className="bc-actions">
        {step>0&&<button type="button" onClick={()=>setStep(step-1)}>Back</button>}
        <button className="bc-primary" disabled={c.busy||!name.trim()}>
          {step===2?'Create community':'Continue'}
        </button>
      </div>
    </form>
  </Dialog>;
}

export function DemoChat(){
  const c=useBChat();
  const [text,setText]=useState('');
  const [messages,setMessages]=useState([
    {own:false,text:'Welcome to your BChat demo conversation.'},
    {own:false,text:'Try sending a message. This demo stays on this screen.'}
  ]);

  return <section className="bm-demo">
    <header className="bc-thread-header">
      <button onClick={()=>c.go({tab:'chats'})}>←</button>
      <Avatar name="BChat Demo"/>
      <span><strong>BChat Demo</strong><small>Demo conversation</small></span>
    </header>
    <div className="bm-demo-messages">
      {messages.map((m,index)=><div key={index}
        className={'bm-demo-message'+(m.own?' is-own':'')}>{m.text}</div>)}
    </div>
    <form className="bm-demo-compose" onSubmit={e=>{
      e.preventDefault();
      if(!text.trim())return;
      setMessages(previous=>[
        ...previous,{own:true,text:text.trim()},
        {own:false,text:'Your demo message appeared successfully.'}
      ]);
      setText('');
    }}>
      <input value={text} onChange={e=>setText(e.target.value)}
        placeholder="Write a demo message" maxLength={4000}/>
      <button className="bc-primary" disabled={!text.trim()}>Send</button>
    </form>
  </section>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
