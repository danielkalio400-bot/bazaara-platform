import {DEFAULT_PROFILE,validators,mergeData} from './booking.mjs';

export const emptyData=()=>({favorites:[],reservations:[],preferences:{...DEFAULT_PROFILE},notes:[]});
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validData(value){
  if(!value||!Object.entries(validators).every(([key,check])=>check(value[key])))throw Error('Booking records are invalid. The original data has been kept.');
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>2_800_000)throw Error('Booking records exceed the 2.8 MB synchronization limit. Export your data before reducing it.');
  return {favorites:value.favorites,reservations:value.reservations,preferences:value.preferences,notes:value.notes};
}
export function validSnapshot(value){
  if(!value||!Number.isSafeInteger(value.revision)||value.revision<0)throw Error('Invalid Booking synchronization revision.');
  return {revision:value.revision,data:validData(value.data)};
}
// Changes to different records merge. Concurrent edits, including edit/delete, require a choice.
export function mergeSnapshots(base,local,remote){
  [base,local,remote].forEach(validData);
  const data=emptyData(),conflicts=[];
  data.favorites=[...new Set([...base.favorites,...local.favorites,...remote.favorites])].filter(id=>{
    const b=base.favorites.includes(id),l=local.favorites.includes(id),r=remote.favorites.includes(id);
    return l===b?r:l;
  });
  for(const kind of ['notes','reservations']){
    const maps=[base,local,remote].map(s=>new Map(s[kind].map(item=>[item.id,item])));
    for(const id of new Set([...maps[1].keys(),...maps[2].keys(),...maps[0].keys()])){
      const [b,l,r]=maps.map(m=>m.get(id)??null);
      let chosen=l;
      if(equal(l,b))chosen=r;
      else if(!equal(r,b)&&!equal(l,r))conflicts.push({key:kind+':'+id,kind,id,local:l,remote:r});
      if(chosen)data[kind].push(chosen);
    }
  }
  for(const key of ['name','email','notifications']){
    const b=base.preferences[key],l=local.preferences[key],r=remote.preferences[key];
    data.preferences[key]=equal(l,b)?r:l;
    if(!equal(l,b)&&!equal(r,b)&&!equal(l,r))conflicts.push({key:'preferences:'+key,kind:'preferences',id:key,local:l,remote:r});
  }
  return {data:validData(data),conflicts};
}
export function resolveConflict(data,conflict,choice){
  if(!['local','remote'].includes(choice))throw Error('Choose this device or the server.');
  const next=structuredClone(data),value=conflict[choice];
  if(conflict.kind==='preferences'&&['name','email','notifications'].includes(conflict.id))next.preferences[conflict.id]=value;
  else if(['notes','reservations'].includes(conflict.kind)&&typeof conflict.id==='string'&&(!value||value.id===conflict.id))next[conflict.kind]=[...next[conflict.kind].filter(r=>r.id!==conflict.id),...(value?[value]:[])];
  else throw Error('Invalid conflict.');
  return validData(next);
}
export function importDeviceData(account,device){return mergeData(validData(account),validData(device));}
export function validCache(value){
  const snapshot=validSnapshot(value);
  const base=validData(value.base);
  const conflicts=value.conflicts??[];
  if(!Array.isArray(conflicts)||conflicts.length>1100||new Set(conflicts.map(c=>c?.key)).size!==conflicts.length)throw Error('Invalid saved synchronization review.');
  for(const c of conflicts){
    if(!c||c.key!==c.kind+':'+c.id)throw Error('Invalid saved synchronization review.');
    resolveConflict(snapshot.data,c,'local');resolveConflict(snapshot.data,c,'remote');
  }
  return {...snapshot,base,conflicts};
}
