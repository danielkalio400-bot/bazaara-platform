import {useEffect,type EffectCallback,type DependencyList} from 'react';
import {AppState} from 'react-native';
import {connection,type SyncOptions,type SyncConnection} from './client.mjs';
import {useSyncReload as useSharedReload,useSyncEffect as useSharedEffect} from './react';
export {useSyncGuard} from './react';
const lifecycle=new Map<SyncConnection,{count:number;remove:()=>void}>();
export function useSyncReload(load:()=>unknown,topics:string[],options:SyncOptions={}){useSharedReload(load,topics,options);useEffect(()=>{const c=connection(options);let entry=lifecycle.get(c);if(!entry){c.setForeground(!AppState.currentState||AppState.currentState==='active');const s=AppState.addEventListener('change',state=>c.setForeground(state==='active'));entry={count:0,remove:()=>s.remove()};lifecycle.set(c,entry);}entry.count++;return()=>{if(!--entry!.count){entry!.remove();lifecycle.delete(c);}};},[options.baseUrl,options.key]);}

export function useSyncEffect(effect:EffectCallback,deps:DependencyList,topics:string[],options:SyncOptions={}){useSharedEffect(effect,deps,topics,options,useSyncReload);}
