import {useState,type FormEvent} from 'react';
import {Plus,MapPin,CalendarDays,ExternalLink,Pencil,Trash2,Check,X} from 'lucide-react';
import {dateOffset,validDate,validNote,safeURL,calendarFor,type BookingNote} from '../lib/booking.mjs';
import {download} from '../lib/download';

export default function BookingNotes({notes,onChange,account=false}:{notes:BookingNote[];onChange:(fn:(previous:BookingNote[])=>BookingNote[])=>boolean;account?:boolean}){
  const [editing,setEditing]=useState<string|null>(null),[error,setError]=useState(''),[deleting,setDeleting]=useState<string|null>(null);
  const empty=():BookingNote=>({id:crypto.randomUUID(),title:'',destination:'',date:dateOffset(1),end:'',detail:'',reference:'',url:'',createdAt:new Date().toISOString()});
  const [draft,setDraft]=useState<BookingNote>(empty);
  function start(note?:BookingNote){setDraft(note?{...note}:empty());setEditing(note?.id||'new');setError('');}
  function save(event:FormEvent){
    event.preventDefault();
    const record={...draft,title:draft.title.trim(),destination:draft.destination.trim(),detail:draft.detail.trim(),url:draft.url.trim(),reference:draft.reference.trim()};
    if(!validDate(record.date)||record.end&&(!validDate(record.end)||record.end<record.date)){setError('Choose a valid date and an end date on or after it.');return;}
    if(record.url&&!safeURL(record.url)){setError('Use an http or https provider link without embedded credentials.');return;}
    if(!validNote(record)){setError('Add a title and check the field lengths.');return;}
    if(onChange(previous=>editing==='new'?[record,...previous]:previous.map(n=>n.id===editing?record:n)))setEditing(null);
  }
  const field=(key:keyof BookingNote,label:string,type='text',maxLength=200)=> <label>{label}<input type={type} required={key==='title'||key==='date'} value={draft[key]} maxLength={maxLength} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>;
  return <section className="reservation-notes" aria-labelledby="notes-heading">
    <div className="inner-toolbar"><div><h2 id="notes-heading">Existing reservations</h2><p>Add details of a booking you made elsewhere. These notes do not verify, change or cancel a provider reservation.</p></div><button type="button" className="secondary-btn" onClick={()=>start()}><Plus size={16}/> Add reservation note</button></div>
    {editing&&<form className="note-form" onSubmit={save}>
      <h3>{editing==='new'?'Add a reservation note':'Edit reservation note'}</h3>
      <div className="note-fields">{field('title','Booking or provider name','text',160)}{field('destination','Destination','text',200)}{field('date','Start date','date')}{field('end','End date (optional)','date')}{field('reference','Reference (optional)','text',200)}{field('url','Provider link (optional)','url',2048)}</div>
      <label>Notes<textarea value={draft.detail} maxLength={20000} onChange={e=>setDraft({...draft,detail:e.target.value})} placeholder="Arrival details or things to remember"/></label>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <div className="note-actions"><button type="button" className="secondary-btn" onClick={()=>setEditing(null)}>Close <X size={15}/></button><button type="submit" className="primary-btn">Save note <Check size={16}/></button></div>
      <p className="note-privacy">{account?'Saved with this account’s plans; check synchronization in your profile.':'Saved on this device.'} Keep passwords, card details and identity documents out of these notes.</p>
    </form>}
    {!notes.length&&!editing&&<p className="notes-empty">Your saved reservation notes will appear here. Workspace notes can also be imported from a JSON export.</p>}
    <div className="notes-grid">{notes.map(note=><article className="reservation-note" key={note.id}>
      <span className="status-pill note-status">User-entered · unverified</span><h3>{note.title}</h3>
      {note.destination&&<p><MapPin size={14}/>{note.destination}</p>}<p><CalendarDays size={14}/>{note.date}{note.end?' – '+note.end:''}</p>
      {note.reference&&<p className="note-ref">Reference: {note.reference}</p>}{note.detail&&<p className="note-detail">{note.detail}</p>}
      <div className="note-actions">{note.url&&<a href={safeURL(note.url)||undefined} target="_blank" rel="noopener noreferrer" className="note-link">Provider <ExternalLink size={14}/></a>}
        <button type="button" aria-label={'Export calendar for '+note.title} onClick={()=>download(calendarFor([{id:note.id,title:note.title,start:note.date,end:note.end,location:note.destination,description:'User-entered reservation note. Check with your provider.\n'+note.detail}]),'bazaara-booking-note.ics','text/calendar')}><CalendarDays size={15}/> Calendar</button>
        <button type="button" aria-label={'Edit '+note.title} onClick={()=>start(note)}><Pencil size={15}/> Edit</button>
        <button type="button" aria-label={'Delete '+note.title} onClick={()=>setDeleting(note.id)}><Trash2 size={15}/> Delete note</button>
      </div>
      {deleting===note.id&&<div className="note-delete" role="group" aria-label="Delete note confirmation"><p>Delete this reservation note?</p><button type="button" onClick={()=>setDeleting(null)}>Keep note</button><button type="button" onClick={()=>{if(onChange(previous=>previous.filter(n=>n.id!==note.id)))setDeleting(null);}}>Yes, delete note</button></div>}
    </article>)}</div>
  </section>;
}
