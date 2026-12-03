'use client';
import {useEffect,useRef,useState} from 'react';
import {api,errorText} from './client';
import {Button,Notice} from './ui';
export type Evidence={id:string;name:string};
export function EvidencePicker({items,onChange,disabled,onError,onBusy}:{items:Evidence[];onChange:(items:Evidence[])=>void;disabled:boolean;onError:(value:string)=>void;onBusy:(value:boolean)=>void}){
 const [uploading,setUploading]=useState(false);const input=useRef<HTMLInputElement>(null),pending=useRef<{file:File;uploadId:string}|null>(null);
 async function upload(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4*1024*1024||!file.size){onError('Choose a JPEG, PNG or WebP image up to 4 MB.');return;}
  if(items.length>=3)return;setUploading(true);onBusy(true);onError('');
  try{
   if(pending.current?.file!==file)pending.current={file,uploadId:crypto.randomUUID()};
   const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');reader.onerror=()=>reject(Error('Could not read this image.'));reader.readAsDataURL(file);});
   const result=await api<{attachment:Evidence}>('/v1/drive/support/attachments','POST',{uploadId:pending.current.uploadId,name:file.name.slice(0,120)||'Evidence image',contentType:file.type,data});
   onChange([...items,result.attachment]);pending.current=null;if(input.current)input.current.value='';
  }catch(cause){onError(errorText(cause)+' The photo has not been attached to your report.');}finally{setUploading(false);onBusy(false);}
 }
 return <div className="ds-evidence-picker"><label>Photos or screenshots <span className="ds-muted">(optional)</span><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled||uploading||items.length>=3} onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void upload(file);}}/></label><small>Up to 3 images, 4 MB each. Hide passwords, codes and full bank details. Evidence stays private.</small>{uploading&&<p role="status">Uploading image… Wait before sending.</p>}{pending.current&&!uploading&&<Button secondary disabled={disabled} onClick={()=>{if(pending.current)void upload(pending.current.file);}}>Retry image upload</Button>}{items.map(item=><div className="ds-attached" key={item.id}><span>{item.name}</span><button type="button" className="d-text-button" disabled={disabled||uploading} onClick={()=>onChange(items.filter(x=>x.id!==item.id))} aria-label={'Remove '+item.name}>Remove</button></div>)}<input type="hidden" value={uploading?'uploading':''} data-support-uploading={uploading?'true':'false'}/></div>;
}
export function EvidenceImage({id,index=1}:{id:string;index?:number}){
 const dialog=useRef<HTMLDialogElement>(null),[source,setSource]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>()=>{dialog.current?.close();},[]);
 async function open(){dialog.current?.showModal();if(source)return;setBusy(true);setError('');try{const {attachment}=await api<{attachment:{data:string;contentType:string;name:string}}>('/v1/drive/support/attachments/'+encodeURIComponent(id));if(!['image/png','image/jpeg','image/webp'].includes(attachment.contentType))throw Error('Unsupported image.');setSource('data:'+attachment.contentType+';base64,'+attachment.data);setName(attachment.name);}catch(cause){setError(errorText(cause));}finally{setBusy(false);}}
 return <><button type="button" className="ds-evidence-link" onClick={()=>void open()}>View image {index}</button><dialog className="ds-image-dialog" ref={dialog} aria-label="Private evidence image"><div className="ds-image-header"><strong>{name||'Evidence image'}</strong><button type="button" className="d-text-button" onClick={()=>dialog.current?.close()}>Close image</button></div>{busy&&<p role="status">Loading private image…</p>}{error&&<><Notice error>{error}</Notice><Button secondary onClick={()=>void open()}>Retry image</Button></>}{source&&<img src={source} alt={name||'Attached evidence'}/>}</dialog></>;
}
