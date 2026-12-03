'use client';
import {useRef,useState} from 'react';
import {createApiClient} from '@bazaara/api-client';
const api=createApiClient({baseUrl:process.env.NEXT_PUBLIC_API_BASE_URL??'http://localhost:4000',credentials:'include'});
export function DriveEvidence({attachmentUrls}:{attachmentUrls:unknown}){
 const paths=Array.isArray(attachmentUrls)?attachmentUrls.filter((item):item is string=>typeof item==='string'&&/^\/v1\/drive\/support\/attachments\/[a-zA-Z0-9-]{1,100}$/.test(item)):[];
 const dialog=useRef<HTMLDialogElement>(null),[image,setImage]=useState(''),[name,setName]=useState('Evidence image'),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 async function open(path:string){setImage('');setError('');setLoading(true);dialog.current?.showModal();try{const {attachment}=await api.get<{attachment:{contentType:string;data:string;name:string}}>(path);if(!['image/jpeg','image/png','image/webp'].includes(attachment.contentType))throw Error('Unsupported evidence image.');setImage('data:'+attachment.contentType+';base64,'+attachment.data);setName(attachment.name);}catch(cause){setError(cause instanceof Error?cause.message:'Evidence image unavailable.');}finally{setLoading(false);}}
 if(!paths.length)return null;
 return <div>{paths.map((path,index)=><button key={path} type="button" className="ops-v31-button" onClick={()=>void open(path)}>View private image {index+1}</button>)}<dialog ref={dialog} aria-label="Drive evidence image" style={{width:'min(90vw,900px)',maxHeight:'90dvh',border:'1px solid #d5dce8',borderRadius:18,padding:20}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center'}}><strong>{name}</strong><button type="button" onClick={()=>dialog.current?.close()}>Close image</button></div>{loading&&<p role="status">Loading private evidence…</p>}{error&&<p role="alert">{error}</p>}{image&&<img src={image} alt={name} style={{maxWidth:'100%',maxHeight:'75dvh',objectFit:'contain',display:'block',margin:'15px auto'}}/>}</dialog></div>;
}
