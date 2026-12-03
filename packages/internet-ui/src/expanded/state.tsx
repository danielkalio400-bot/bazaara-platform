'use client';
import {useEffect,useState,useCallback} from 'react';
import {parseRecords,mergeRecords,type RecordItem} from './core.mjs';
export function useVault(product:string){
 const key='bazaara.internet.expanded.v1.'+product;
 const [items,setItems]=useState<RecordItem[]>([]),[ready,setReady]=useState(false),[error,setError]=useState('');
 const read=useCallback(()=>{const raw=localStorage.getItem(key);return raw?parseRecords(raw):[];},[key]);
 useEffect(()=>{const load=()=>{try{setItems(read());setError('');}catch(e){setError(e instanceof Error?e.message:'Saved data could not be loaded.');}finally{setReady(true);}};setReady(false);load();const onStorage=(e:StorageEvent)=>{if(e.key===key)load();};window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage);},[key,read]);
 const mutate=useCallback((fn:(list:RecordItem[])=>RecordItem[])=>{if(!ready)return false;try{const current=read(),next=fn(current);const text=JSON.stringify({version:1,items:next});parseRecords(text);localStorage.setItem(key,text);setItems(next);setError('');return true;}catch(e){setError(e instanceof Error?e.message:'Browser storage unavailable. Your original data was preserved.');return false;}},[key,read,ready]);
 const put=(record:RecordItem)=>mutate(list=>[record,...list.filter(x=>x.id!==record.id)]);
 const putMany=(records:RecordItem[])=>mutate(list=>{const next=new Map(records.map(r=>[r.id,r]));return [...next.values(),...list.filter(r=>!next.has(r.id))];});
 const removeMany=(ids:string[])=>mutate(list=>{const selected=new Set(ids);return list.filter(r=>!selected.has(r.id));});
 return {items,ready,error,put,putMany,removeMany,remove:(id:string)=>mutate(list=>list.filter(x=>x.id!==id)),importItems:(list:RecordItem[])=>mutate(current=>mergeRecords(current,list)),clear:()=>mutate(()=>[])};
}
export type Vault=ReturnType<typeof useVault>;
export function newRecord(title:string,detail='',extra:Partial<RecordItem>={}):RecordItem{return{id:crypto.randomUUID(),title:title.slice(0,300),detail:detail.slice(0,20000),createdAt:new Date().toISOString(),...extra};}
