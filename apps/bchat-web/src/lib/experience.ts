'use client';
import {useEffect,useState} from 'react';
import {EXPERIENCE,validateExperience,type Experience} from "./experience-domain";
import {deviceGet} from "./device-store";
export {inWindow} from "./experience-domain";
const key=(u:string)=>'bchat:experience:'+u;
export function readExperience(u:string):Experience{if(typeof window==='undefined')return {...EXPERIENCE};try{return validateExperience(JSON.parse(localStorage.getItem(key(u))||'{}'));}catch{return {...EXPERIENCE};}}
export function writeExperience(u:string,patch:Partial<Experience>){const next=validateExperience({...readExperience(u),...patch});localStorage.setItem(key(u),JSON.stringify(next));window.dispatchEvent(new CustomEvent('bchat:experience',{detail:u}));return next;}
export function useExperience(u:string){const [value,setValue]=useState<Experience>({...EXPERIENCE});useEffect(()=>{const load=()=>setValue(readExperience(u));load();const change=(e:Event)=>{if((e as CustomEvent).detail===u)load();};window.addEventListener('bchat:experience',change);window.addEventListener('storage',load);return()=>{window.removeEventListener('bchat:experience',change);window.removeEventListener('storage',load);};},[u]);return [value,(p:Partial<Experience>)=>setValue(writeExperience(u,p))] as const;}
export function useWallpaper(u:string){const [url,setUrl]=useState('');useEffect(()=>{let alive=true,previous='';const load=async()=>{const file=await deviceGet<Blob>('bchat:wallpaper:'+u);if(!alive)return;if(previous)URL.revokeObjectURL(previous);previous=file instanceof Blob?URL.createObjectURL(file):'';setUrl(previous);};const run=()=>void load().catch(()=>{});run();window.addEventListener('bchat:wallpaper',run);return()=>{alive=false;window.removeEventListener('bchat:wallpaper',run);if(previous)URL.revokeObjectURL(previous);};},[u]);return url;}
