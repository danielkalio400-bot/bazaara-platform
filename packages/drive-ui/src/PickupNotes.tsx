'use client';
import {useState} from 'react';
import type {Settings} from './model';
import {AccountHeader} from './account-ui';
import {Button,Notice} from './ui';
import {useProgramAction} from './program-client';
export default function PickupNotes({settings,save,onExit}:{settings:Settings|null;save:(changes:Partial<Settings>)=>Promise<void>;onExit:()=>void}){
 const [mode,setMode]=useState<'ASK'|'DEFAULT'|'NONE'>(settings?.pickupNoteMode??(settings?.pickupNotes?'DEFAULT':'ASK')),[notes,setNotes]=useState(settings?.pickupNotes??'');
 const action=useProgramAction();
 return <section className="da-page"><AccountHeader title="Pickup notes" onBack={()=>{if(!action.busy)onExit();}}/><div className="da-body">{action.error&&<Notice error>{action.error}</Notice>}{action.notice&&<Notice>{action.notice}</Notice>}<p className="da-intro">Help your driver find you. Choose when to send a pickup note.</p><form className="da-card da-program-form dx-compact-notes" onSubmit={e=>{e.preventDefault();void action.run(async()=>{await save({pickupNoteMode:mode,pickupNotes:notes.trim()});if(action.alive.current)action.setNotice('Pickup notes saved.');});}}><fieldset disabled={action.busy||!settings}><legend>Pickup note preference</legend>{([{id:'ASK',title:'Ask when booking',text:'Add an optional note while confirming each ride.'},{id:'DEFAULT',title:'Default',text:'Start each booking with your saved pickup note.'},{id:'NONE',title:'No pickup note',text:'Book without sending a pickup note.'}] as const).map(item=><label className="da-radio-row" key={item.id}><span><strong>{item.title}</strong><small>{item.text}</small></span><input type="radio" name="pickup-note-mode" value={item.id} checked={mode===item.id} onChange={()=>setMode(item.id)}/></label>)}</fieldset>{mode==='DEFAULT'&&<label>Default pickup note<textarea required maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)} rows={3} placeholder="For example: Meet me by the main gate."/><small>{notes.length}/500</small></label>}<Button type="submit" disabled={action.busy||!settings||mode==='DEFAULT'&&!notes.trim()}>{action.busy?'Saving…':'Save pickup notes'}</Button></form></div></section>;
}
