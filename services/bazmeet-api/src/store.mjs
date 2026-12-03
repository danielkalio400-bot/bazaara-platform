import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';
export const failure = (message, status = 400) => Object.assign(new Error(message), { status });
const clean = (v,n=200)=>typeof v==='string'?v.trim().replace(/\u0000/g,'').slice(0,n):'';
const now = ()=>new Date().toISOString();
function object(input) {
 if(!input||typeof input!=='object'||Array.isArray(input))throw failure('Send a JSON object.');
 return input;
}
function optionalBoolean(input,key,fallback) {
 if(input[key]===undefined)return fallback;
 if(typeof input[key]!=='boolean')throw failure(key+' must be true or false.');
 return input[key];
}
export function normalizeCode(value) {
  let code=clean(value);
  if(/^https?:\/\//.test(code)){let url;try{url=new URL(code);}catch{throw failure('Enter a valid meeting code.');}
    if(url.protocol!=='https:'||url.hostname!=='meet.bazaara.com'||url.search||url.hash)throw failure('Use a meet.bazaara.com link or a meeting code.');code=url.pathname.slice(1);}
  code=code.toLowerCase();if(!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code))throw failure('Meeting codes use abc-defg-hjk.');return code;
}
export function newMeetingCode(){const v=Array.from({length:10},()=>String.fromCharCode(97+randomInt(26))).join('');return v.slice(0,3)+'-'+v.slice(3,7)+'-'+v.slice(7);}
const parse=row=>row?{...row,settings:JSON.parse(row.settings),locked:Boolean(row.locked)}:null;
const member=row=>row?{...row,handRaised:Boolean(row.handRaised),microphone:Boolean(row.microphone),camera:Boolean(row.camera),recordingConsent:Boolean(row.recordingConsent),transcriptionConsent:Boolean(row.transcriptionConsent)}:null;
export class MeetingStore{
 constructor(file=resolve(process.env.DATA_DIR||'.data','meetings.sqlite')){
  mkdirSync(dirname(file),{recursive:true});this.database=new DatabaseSync(file);
  this.database.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS meetings(id TEXT PRIMARY KEY,code TEXT UNIQUE NOT NULL,ownerId TEXT NOT NULL,title TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'SCHEDULED',locked INTEGER NOT NULL DEFAULT 0,settings TEXT NOT NULL,createdAt TEXT NOT NULL,endedAt TEXT);
CREATE TABLE IF NOT EXISTS participants(id TEXT PRIMARY KEY,meetingId TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,userId TEXT NOT NULL,displayName TEXT NOT NULL,role TEXT NOT NULL,status TEXT NOT NULL,handRaised INTEGER NOT NULL DEFAULT 0,microphone INTEGER NOT NULL DEFAULT 0,camera INTEGER NOT NULL DEFAULT 0,recordingConsent INTEGER NOT NULL DEFAULT 0,transcriptionConsent INTEGER NOT NULL DEFAULT 0,joinedAt TEXT NOT NULL,leftAt TEXT,UNIQUE(meetingId,userId));
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,meetingId TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,participantId TEXT NOT NULL REFERENCES participants(id),body TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reactions(id TEXT PRIMARY KEY,meetingId TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,participantId TEXT NOT NULL REFERENCES participants(id),emoji TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,meetingId TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,actorId TEXT NOT NULL,kind TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS participants_meeting ON participants(meetingId,status);
CREATE INDEX IF NOT EXISTS reactions_meeting ON reactions(meetingId,createdAt);`);
 }
 close(){this.database.close();}
 atomic(fn){this.database.exec('BEGIN IMMEDIATE');try{const result=fn();this.database.exec('COMMIT');return result;}catch(e){this.database.exec('ROLLBACK');throw e;}}
 event(meetingId,actorId,kind){this.database.prepare('INSERT INTO events VALUES(?,?,?,?,?)').run(randomUUID(),meetingId,actorId,kind,now());}
 meeting(code){const row=parse(this.database.prepare('SELECT * FROM meetings WHERE code=?').get(normalizeCode(code)));if(!row)throw failure('Meeting not found.',404);return row;}
 member(meeting,userId,active=true){const row=member(this.database.prepare('SELECT * FROM participants WHERE meetingId=? AND userId=?').get(meeting.id,userId));if(!row||active&&row.status!=='ADMITTED')throw failure('Join and be admitted before accessing this meeting.',403);return row;}
 host(meeting,userId,ownerOnly=false){const row=this.member(meeting,userId);if(ownerOnly?row.role!=='HOST':!['HOST','CO_HOST'].includes(row.role))throw failure('Only a meeting host can do this.',403);return row;}
 list(userId){return this.database.prepare('SELECT * FROM meetings WHERE ownerId=? ORDER BY createdAt DESC LIMIT 100').all(userId).map(parse);}
 create(userId,input){
  object(input);
  if(userId.startsWith('guest:'))throw failure('Sign in with BazID to create a meeting.',401);
  const title=clean(input.title);if(!title)throw failure('Give your meeting a title.');
  if(input.sharePolicy!==undefined&&!['HOSTS','PRESENTERS','ALL'].includes(input.sharePolicy))throw failure('Choose a valid screen-sharing policy.');
  const settings={waitingRoom:optionalBoolean(input,'waitingRoom',true),chatEnabled:optionalBoolean(input,'chatEnabled',true),sharePolicy:input.sharePolicy||'PRESENTERS',scheduledAt:clean(input.scheduledAt,40)||null};
  if(settings.scheduledAt&&!Number.isFinite(Date.parse(settings.scheduledAt)))throw failure('Choose a valid meeting time.');
  const id=randomUUID();let code=newMeetingCode();while(this.database.prepare('SELECT 1 FROM meetings WHERE code=?').get(code))code=newMeetingCode();
  return this.atomic(()=>{this.database.prepare('INSERT INTO meetings(id,code,ownerId,title,settings,createdAt) VALUES(?,?,?,?,?,?)').run(id,code,userId,title,JSON.stringify(settings),now());this.event(id,userId,'meeting.created');return this.meeting(code);});
 }
 preview(code){const m=this.meeting(code);return{code:m.code,title:m.title,status:m.status,locked:m.locked,waitingRoom:m.settings.waitingRoom,scheduledAt:m.settings.scheduledAt,link:'https://meet.bazaara.com/'+m.code};}
 join(code,userId,input){return this.atomic(()=>{
  object(input);
  const m=this.meeting(code);if(m.status==='ENDED')throw failure('This meeting has ended.',410);
  const prior=member(this.database.prepare('SELECT * FROM participants WHERE meetingId=? AND userId=?').get(m.id,userId));
  if(prior?.status==='REMOVED')throw failure('You were removed from this meeting.',403);
  if(m.locked&&userId!==m.ownerId&&prior?.status!=='ADMITTED')throw failure('The host has locked this meeting.',403);
  const name=clean(input.displayName,80);if(!name)throw failure('Enter your name before joining.');
  const role=userId===m.ownerId?'HOST':prior?.role||(userId.startsWith('guest:')?'GUEST':'PARTICIPANT');
  const status=role==='HOST'||prior?.status==='ADMITTED'||!m.settings.waitingRoom?'ADMITTED':'WAITING';
  this.database.prepare(`INSERT INTO participants(id,meetingId,userId,displayName,role,status,microphone,camera,recordingConsent,transcriptionConsent,joinedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(meetingId,userId) DO UPDATE SET displayName=excluded.displayName,status=excluded.status,microphone=excluded.microphone,camera=excluded.camera,recordingConsent=excluded.recordingConsent,transcriptionConsent=excluded.transcriptionConsent,handRaised=0,joinedAt=excluded.joinedAt,leftAt=NULL`).run(prior?.id||randomUUID(),m.id,userId,name,role,status,optionalBoolean(input,'microphone',false)?1:0,optionalBoolean(input,'camera',false)?1:0,optionalBoolean(input,'recordingConsent',false)?1:0,optionalBoolean(input,'transcriptionConsent',false)?1:0,now());
  if(role==='HOST')this.database.prepare("UPDATE meetings SET status='LIVE' WHERE id=?").run(m.id);
  this.event(m.id,userId,status==='WAITING'?'participant.waiting':'participant.joined');return this.snapshot(code,userId);
 });}
 snapshot(code,userId){
  const m=this.meeting(code),self=this.member(m,userId,false),admitted=self.status==='ADMITTED',host=admitted&&['HOST','CO_HOST'].includes(self.role);
  const rows=admitted?this.database.prepare("SELECT * FROM participants WHERE meetingId=? AND status IN ('ADMITTED'"+(host?",'WAITING'":"")+") ORDER BY joinedAt").all(m.id).map(member):[self];
  return{meeting:{...this.preview(code),settings:m.settings},self:{...self,userId:undefined},participants:rows.map(({userId:_u,...p})=>p),messages:admitted&&m.settings.chatEnabled?this.database.prepare('SELECT m.id,m.body,m.createdAt,p.displayName FROM messages m JOIN participants p ON p.id=m.participantId WHERE m.meetingId=? ORDER BY m.createdAt DESC LIMIT 100').all(m.id).reverse():[],reactions:admitted?this.database.prepare('SELECT r.id,r.emoji,r.createdAt,p.displayName FROM reactions r JOIN participants p ON p.id=r.participantId WHERE r.meetingId=? AND r.createdAt>? ORDER BY r.createdAt DESC LIMIT 20').all(m.id,new Date(Date.now()-15000).toISOString()).reverse():[],permissions:{host,owner:host&&self.role==='HOST',share:admitted&&(m.settings.sharePolicy==='ALL'||['HOST','CO_HOST'].includes(self.role)||m.settings.sharePolicy==='PRESENTERS'&&self.role==='PRESENTER')},recording:{state:'UNAVAILABLE',reason:'A recording pipeline and Bazaara Cloud connection are required.',allConsented:admitted&&rows.filter(p=>p.status==='ADMITTED').every(p=>p.recordingConsent)},transcription:{state:'UNAVAILABLE',allConsented:admitted&&rows.filter(p=>p.status==='ADMITTED').every(p=>p.transcriptionConsent)}};
 }
 action(code,userId,input){return this.atomic(()=>{
  object(input);
  const m=this.meeting(code),self=this.member(m,userId,false),action=input.action;
  if(action==='leave'){
   // Leaving must never erase a removal ban or reactivate a closed participant.
   if(['WAITING','ADMITTED'].includes(self.status)){this.database.prepare("UPDATE participants SET status='LEFT',leftAt=?,microphone=0,camera=0,handRaised=0 WHERE id=?").run(now(),self.id);this.event(m.id,userId,'participant.left');}
   return this.snapshot(code,userId);
  }
  if(m.status==='ENDED')throw failure('This meeting has ended.',410);
  if(['media','consent','hand'].includes(action)){
   if(action==='hand')this.member(m,userId);
   else if(!['WAITING','ADMITTED'].includes(self.status))throw failure('Join before changing your devices or consent.',403);
   if(action==='media')this.database.prepare('UPDATE participants SET microphone=?,camera=? WHERE id=?').run(optionalBoolean(input,'microphone',self.microphone)?1:0,optionalBoolean(input,'camera',self.camera)?1:0,self.id);
   if(action==='hand')this.database.prepare('UPDATE participants SET handRaised=? WHERE id=?').run(optionalBoolean(input,'raised',self.handRaised)?1:0,self.id);
   if(action==='consent'){this.database.prepare('UPDATE participants SET recordingConsent=?,transcriptionConsent=? WHERE id=?').run(optionalBoolean(input,'recordingConsent',self.recordingConsent)?1:0,optionalBoolean(input,'transcriptionConsent',self.transcriptionConsent)?1:0,self.id);this.event(m.id,userId,'participant.consent.changed');}
  }else if(action==='reaction'){
   this.member(m,userId);if(!['👍','👏','❤️','💡'].includes(input.emoji))throw failure('Choose a supported reaction.');
   this.database.prepare('DELETE FROM reactions WHERE createdAt<?').run(new Date(Date.now()-30000).toISOString());
   this.database.prepare('INSERT INTO reactions VALUES(?,?,?,?,?)').run(randomUUID(),m.id,self.id,input.emoji,now());
  }else if(action==='chat'){
   this.member(m,userId);if(!m.settings.chatEnabled)throw failure('Chat is disabled by the host.',403);const message=clean(input.message,2000);if(!message)throw failure('Write a message.');this.database.prepare('INSERT INTO messages VALUES(?,?,?,?,?)').run(randomUUID(),m.id,self.id,message,now());
  }else{
   this.host(m,userId,action==='role'||action==='end');
   if(action==='lock')this.database.prepare('UPDATE meetings SET locked=? WHERE id=?').run(optionalBoolean(input,'locked',m.locked)?1:0,m.id);
   else if(action==='settings'){
    if(input.sharePolicy!==undefined&&!['HOSTS','PRESENTERS','ALL'].includes(input.sharePolicy))throw failure('Choose a valid screen-sharing policy.');
    const settings={...m.settings,waitingRoom:optionalBoolean(input,'waitingRoom',m.settings.waitingRoom),chatEnabled:optionalBoolean(input,'chatEnabled',m.settings.chatEnabled),sharePolicy:input.sharePolicy||m.settings.sharePolicy};this.database.prepare('UPDATE meetings SET settings=? WHERE id=?').run(JSON.stringify(settings),m.id);
   }
   else if(action==='end'){this.database.prepare("UPDATE meetings SET status='ENDED',endedAt=? WHERE id=?").run(now(),m.id);this.database.prepare("UPDATE participants SET status='LEFT',leftAt=?,microphone=0,camera=0,handRaised=0 WHERE meetingId=? AND status IN ('WAITING','ADMITTED')").run(now(),m.id);}
   else if(['admit','remove','role'].includes(action)){
    const target=member(this.database.prepare('SELECT * FROM participants WHERE id=? AND meetingId=?').get(clean(input.participantId,100),m.id));if(!target)throw failure('Participant not found.',404);if(target.role==='HOST')throw failure('The meeting owner cannot be removed or demoted.',403);
    if(action==='admit'){if(target.status!=='WAITING')throw failure('This participant is not waiting.',409);this.database.prepare("UPDATE participants SET status='ADMITTED' WHERE id=?").run(target.id);}
    if(action==='remove')this.database.prepare("UPDATE participants SET status='REMOVED',leftAt=?,microphone=0,camera=0,handRaised=0 WHERE id=?").run(now(),target.id);
    if(action==='role'){if(target.status!=='ADMITTED'||!['CO_HOST','PRESENTER','PARTICIPANT'].includes(input.role))throw failure('Choose an admitted participant and a valid role.');this.database.prepare('UPDATE participants SET role=? WHERE id=?').run(input.role,target.id);}
   }else if(['recording','transcription'].includes(action))throw failure('A connected media processing provider is required. No recording or transcript was started.',503);
   else throw failure('Unknown meeting action.');
   this.event(m.id,userId,'host.'+action);
  }
  return this.snapshot(code,userId);
 });}
}
