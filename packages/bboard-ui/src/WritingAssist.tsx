'use client';
import { useEffect,useRef,useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, Globe2, Info, Languages, ListChecks, Loader2, MessageCircle, PenLine, RefreshCcw, ShieldCheck, Sparkles, SpellCheck2, WandSparkles, X } from 'lucide-react';
import './writing-assist.css';
import useModalFocus from './useModalFocus';

type Kind = 'grammar' | 'style' | 'composer' | 'translate' | 'summary' | 'reply';
type Tone = 'Professional' | 'Casual' | 'Polite' | 'Social';
const modes:{id:Kind;label:string;description:string;Icon:typeof Sparkles}[]=[
  {id:'grammar',label:'Spelling & grammar',description:'Improve common errors',Icon:SpellCheck2},
  {id:'style',label:'Writing style',description:'Adjust tone and wording',Icon:WandSparkles},
  {id:'composer',label:'Composer',description:'Draft from a topic',Icon:PenLine},
  {id:'translate',label:'Chat translation',description:'Translate a message',Icon:Languages},
  {id:'summary',label:'Summarize',description:'Condense notes',Icon:ListChecks},
  {id:'reply',label:'Suggested replies',description:'Draft a response',Icon:MessageCircle}
];
const mistakes:Record<string,string>={teh:'the',adn:'and',whta:'what',waht:'what',thsi:'this',hte:'the',yuor:'your',dont:"don't",cant:"can't",im:"I'm",ive:"I've",becuase:'because',recieve:'receive',definately:'definitely',helllo:'hello'};
const phrase:Record<string,Record<string,string>>={
  hello:{French:'Bonjour',Spanish:'Hola',Portuguese:'Olá',Yoruba:'Ẹ n lẹ',Hausa:'Sannu',Igbo:'Ndewo'},
  'thank you':{French:'Merci',Spanish:'Gracias',Portuguese:'Obrigado',Yoruba:'Ẹ ṣé',Hausa:'Na gode',Igbo:'Daalụ'},
  'good morning':{French:'Bonjour',Spanish:'Buenos días',Portuguese:'Bom dia',Yoruba:'Ẹ káàárọ̀',Hausa:'Barka da safiya',Igbo:'Ụtụtụ ọma'}
};
const targets:Record<string,string>={French:'fr',Spanish:'es',Portuguese:'pt',Yoruba:'yo',Hausa:'ha',Igbo:'ig'};
function correct(input:string){
  let t=input.trim().replace(/\s{2,}/g,' ').replace(/\s+([,.!?;:])/g,'$1');
  t=t.replace(/\b[A-Za-z]+\b/g,word=>{const v=mistakes[word.toLowerCase()];return !v?word:word[0]===word[0].toUpperCase()?v[0].toUpperCase()+v.slice(1):v;});
  t=t.replace(/(^|[.!?]\s+)([a-z])/g,(_s,begin:string,letter:string)=>begin+letter.toUpperCase());
  t=t.replace(/\bi\b/g,'I');if(t&&!/[.!?]$/.test(t))t+='.';return t;
}
function draft(mode:Kind,input:string,tone:Tone,format:string,length:string){
  const clean=correct(input),topic=input.trim().replace(/[.!?]+$/,'');
  if(mode==='grammar')return clean;
  if(mode==='style')return tone==='Professional'?'Hello,\n\n'+clean+'\n\nThank you for your time.':tone==='Polite'?'Would you mind considering the following?\n\n'+clean+'\n\nThank you.':tone==='Social'?clean.replace(/[.!?]+$/,'')+' ✨':clean.replace(/[.!?]+$/,'')+'!';
  if(mode==='summary')return (input.replace(/\s+/g,' ').match(/[^.!?]+[.!?]?/g)||[]).slice(0,length==='Short'?1:length==='Medium'?2:4).join(' ').trim();
  if(mode==='reply')return tone==='Professional'?'Thank you for your message. I will review the details and respond shortly.':tone==='Polite'?'Thank you for letting me know. I appreciate it.':tone==='Social'?'Thanks for sharing! ✨':'Thanks for the update! I will get back to you.';
  const body=tone==='Professional'?'I would like to share an update about '+topic+'.':tone==='Polite'?'I wanted to reach out regarding '+topic+'.':tone==='Social'?'A little update: '+topic+' ✨':'Hey! Just wanted to share something about '+topic+'.';
  const extra=length==='Short'?'':length==='Medium'?'\n\nI would appreciate your thoughts.':'\n\nI would appreciate your thoughts. Please let me know if any details need clarification.\n\nLooking forward to hearing from you.';
  if(format==='Email')return 'Subject: '+topic+'\n\nHello,\n\n'+body+extra+'\n\nBest regards';
  if(format==='Note')return 'Topic: '+topic+'\n\n• '+body+extra;
  if(format==='Caption')return topic+' ✨'+(length==='Short'?'':' #Update');
  return body+extra;
}
async function browserAI(mode:Kind,content:string,tone:Tone,format:string,length:string){
  const host=window as unknown as {LanguageModel?:{create:()=>Promise<{prompt:(s:string)=>Promise<string>;destroy?:()=>void}>}};
  if(!host.LanguageModel||mode==='translate')return null;
  const directions:Record<string,string>={
    grammar:'Fix spelling and grammar. Keep original meaning. Return corrected text only.',
    style:'Rewrite in '+tone+' tone. Preserve meaning and facts. Return rewritten text only.',
    composer:'Compose a '+length+' '+format+' in '+tone+' style, using this user topic. Avoid invented facts. Return draft only.',
    summary:'Summarize only what is supplied in '+length+' length. Return summary only.',
    reply:'Provide a '+tone+' suggested reply. Do not invent commitments. Return reply only.'
  };
  let session: {prompt:(s:string)=>Promise<string>;destroy?:()=>void}|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  try{session=await host.LanguageModel.create();const result=await Promise.race([session.prompt(directions[mode]+'\n\nUser input:\n'+content),new Promise<string>((_,reject)=>{timer=setTimeout(()=>reject(Error('Model timeout')),20000);})]);return typeof result==='string'&&result.length<=12000?result.trim()||null:null;}catch{return null;}finally{if(timer)clearTimeout(timer);session?.destroy?.();}
}
type Props={value:string;onInsert:(s:string)=>void;onReplace:(s:string)=>void;onClose:()=>void};
export default function WritingAssist({value,onInsert,onReplace,onClose}:Props){
  const [mode,setMode]=useState<Kind|null>(null);
  const [source,setSource]=useState(value);
  const [tone,setTone]=useState<Tone>('Professional');
  const [format,setFormat]=useState('Message');
  const [length,setLength]=useState('Medium');
  const [target,setTarget]=useState('French');
  const [output,setOutput]=useState('');
  const [origin,setOrigin]=useState('Local rules and templates');
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [deviceAI,setDeviceAI]=useState(false),[external,setExternal]=useState(false);
  const focus=useModalFocus(true,onClose),alive=useRef(true);useEffect(()=>()=>{alive.current=false;},[]);
  async function generate(){
    const text=source.trim();if(text.length>6000){setFeedback('Use up to 6,000 characters per writing request.');return;}if(!text){setFeedback('Enter text or an idea to continue.');return;}
    if(!mode)return;setFeedback('');setOutput('');setBusy(true);
    try{
      if(mode==='translate'){
        const known=phrase[text.toLowerCase()]?.[target];
        if(known){setOrigin('Built-in phrase');setOutput(known);return;}
        if(!external){setFeedback('Enable external translation consent below, or use a built-in phrase.');return;}if(text.length>450)throw Error('External translation supports up to 450 characters.');
        const p=new URLSearchParams({q:text,langpair:'en|'+targets[target]});
        const r=await fetch('https://api.mymemory.translated.net/get?'+p,{signal:AbortSignal.timeout(10000),credentials:'omit',referrerPolicy:'no-referrer'});
        if(!r.ok)throw Error('Translation temporarily unavailable.');
        const data=await r.json() as {responseStatus?:number;responseData?:{translatedText?:string}};
        if(data.responseStatus!==200||typeof data.responseData?.translatedText!=='string'||data.responseData.translatedText.length>12000)throw Error('No translation returned.');
        setOrigin('External MyMemory translation');setOutput(data.responseData.translatedText);return;
      }
      const genuine=deviceAI?await browserAI(mode,text,tone,format,length):null;if(!alive.current)return;
      if(genuine){setOrigin('On-device browser language model');setOutput(genuine);}
      else{setOrigin('Local rules and templates');setOutput(draft(mode,text,tone,format,length));}
    }catch(err){setFeedback(err instanceof Error?err.message:'Feature unavailable');}
    finally{setBusy(false);}
  }
  async function copy(){try{await navigator.clipboard.writeText(output);setFeedback('Copied');}catch{setFeedback('Clipboard permission denied');}}
  return <div ref={focus as React.RefObject<HTMLDivElement>} className="bai-shell" role="dialog" aria-modal="true" aria-label="BBoard Writing Assist">
    <button className="bai-scrim" onClick={onClose} aria-label="Close Writing Assist"/>
    <section className="bai-modal">
      <header className="bai-head"><button aria-label="Back" onClick={()=>mode?setMode(null):onClose()}><ArrowLeft size={22}/></button><span className="bai-logo"><Sparkles size={21}/></span><div><b>{modes.find(item=>item.id===mode)?.label||'Writing Assist'}</b><small>BBoard Smart Writing · preview</small></div><button aria-label="Close" onClick={onClose}><X size={21}/></button></header>
      {!mode?<div className="bai-body"><div className="bai-intro"><Sparkles size={28}/><h2>Make your words work harder.</h2><p>Galaxy AI-inspired writing tools. Uses on-device browser AI if available; otherwise displays limited local examples and templates.</p></div><div className="bai-menu">{modes.map(({id,label,description,Icon})=><button key={id} onClick={()=>{setMode(id);setSource(value);setOutput('');setFeedback('');}}><Icon size={22}/><span><b>{label}</b><small>{description}</small></span><ArrowRight size={16}/></button>)}</div><p className="bai-notice"><ShieldCheck size={16}/> Not connected to Samsung services.</p></div>:<div className="bai-body"><div className="bai-field-title">YOUR TEXT {mode==='composer'?'OR TOPIC':''}</div><textarea aria-label="Writing assist text" value={source} maxLength={1200} onChange={e=>setSource(e.target.value)} placeholder="Type or paste your text…"/><small className="bai-count">{source.length}/1200</small>
      {(['style','composer','reply'] as Kind[]).includes(mode)&&<div className="bai-controls"><label>Tone<select aria-label="Writing tone" value={tone} onChange={e=>setTone(e.target.value as Tone)}>{(['Professional','Casual','Polite','Social'] as Tone[]).map(t=><option key={t}>{t}</option>)}</select></label>{mode==='composer'&&<label>Format<select aria-label="Writing format" value={format} onChange={e=>setFormat(e.target.value)}>{['Message','Email','Caption','Note'].map(t=><option key={t}>{t}</option>)}</select></label>}</div>}
      {(['composer','summary'] as Kind[]).includes(mode)&&<div className="bai-controls"><label>Length<select aria-label="Writing length" value={length} onChange={e=>setLength(e.target.value)}>{['Short','Medium','Long'].map(l=><option key={l}>{l}</option>)}</select></label></div>}
      {mode==='translate'&&<div className="bai-controls"><label>English to<select aria-label="Target language" value={target} onChange={e=>setTarget(e.target.value)}>{Object.keys(targets).map(t=><option key={t}>{t}</option>)}</select></label></div>}
      {mode==='translate'?<label className="bai-consent"><input type="checkbox" checked={external} onChange={e=>setExternal(e.target.checked)}/>Allow sending this text to MyMemory for translation. Built-in phrases stay local.</label>:<label className="bai-consent"><input type="checkbox" checked={deviceAI} onChange={e=>setDeviceAI(e.target.checked)}/>Use a compatible on-device browser model when available. Otherwise use local rules and templates.</label>}<button className="bai-generate" disabled={busy} onClick={()=>void generate()}>{busy?<Loader2 size={17}/>:<Sparkles size={17}/>} {busy?'Working…':mode==='grammar'?'Check text':mode==='translate'?'Translate':'Generate suggestion'}</button>
      {output&&<div className="bai-result"><header><span><CheckCircle2 size={16}/> SUGGESTED RESULT</span><small>{origin}</small></header><p>{output}</p><div className="bai-actions"><button onClick={()=>{onReplace(output);onClose();}}><RefreshCcw size={15}/> Replace draft</button><button onClick={()=>{onInsert(output);onClose();}}><ArrowRight size={15}/> Insert</button><button onClick={()=>void copy()}><Copy size={15}/> Copy</button></div></div>}
      <p className="bai-notice"><Info size={15}/> Results must be reviewed. Local templates are not full generative AI.</p>
    </div>}
    {feedback&&<p className="bai-feedback" role="status">{feedback}</p>}
    </section>
  </div>;
}
