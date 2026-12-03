import {randomUUID} from 'node:crypto';
import {fail} from './store.mjs';
import {mediaState,validCommand} from '../../../packages/media-bridge/protocol.mjs';

/** Approvals belong to a verified BazID owner, never to a browser session. */
export function createAppLinks(store,clock=Date.now){
 store.db.exec('CREATE TABLE IF NOT EXISTS app_links(owner TEXT NOT NULL, app TEXT NOT NULL, enabled INTEGER NOT NULL, revision INTEGER NOT NULL, changed INTEGER NOT NULL, PRIMARY KEY(owner,app));');
 const media=new Map();
 function link(owner,app){
  if(!['btune','bchat'].includes(app))throw fail('Unknown connected app.',404);
  const row=store.db.prepare('SELECT enabled,revision,changed FROM app_links WHERE owner=? AND app=?').get(owner,app);
  return {app,enabled:row?.enabled===1,revision:row?.revision||0,changedAt:row?new Date(row.changed).toISOString():null};
 }
 function update(owner,app,input){
  if(!input||typeof input.enabled!=='boolean'||!Number.isSafeInteger(input.revision)||input.revision<0)throw fail('Choose a valid app connection.');
  return store.transaction(()=>{
   const old=link(owner,app);
   if(old.revision!==input.revision)throw fail('This connection changed elsewhere. Refresh before changing it.',409);
   store.db.prepare('INSERT INTO app_links VALUES(?,?,?,?,?) ON CONFLICT(owner,app) DO UPDATE SET enabled=excluded.enabled,revision=excluded.revision,changed=excluded.changed').run(owner,app,input.enabled?1:0,old.revision+1,clock());
   if(!input.enabled&&app==='btune')media.delete(owner);
   return link(owner,app);
  });
 }
 function allow(owner,app){if(!link(owner,app).enabled)throw fail('Connect '+app+' before using this service.',403);}
 function status(owner){
  const grant=link(owner,'btune'),session=media.get(owner);
  if(!grant.enabled||!session||clock()-session.at>15000)return {link:grant,active:false,state:null};
  return {link:grant,active:true,state:session.state};
 }
 function exchange(owner,input){
  allow(owner,'btune');
  if(typeof input?.instance!=='string'||!/^[-a-f0-9]{36}$/.test(input.instance))throw fail('Invalid BTune playback session.');
  if(input.release===true){if(media.get(owner)?.instance===input.instance)media.delete(owner);return {released:true,commands:[]};}
  const state=mediaState(input?.state);
  if(!state)throw fail('Invalid BTune playback session.');
  for(const [key,value]of media)if(clock()-value.at>60000)media.delete(key);
  let session=media.get(owner);
  if(session&&session.instance!==input.instance&&clock()-session.at<15000)throw fail('Another BTune player is active. Close it before continuing.',409);
  if(!session||session.instance!==input.instance){if(media.size>=1000&&!media.has(owner))throw fail('Media service is busy.',503);session={instance:input.instance,at:clock(),state,commands:[]};media.set(owner,session);}
  session.at=clock();session.state=state;
  const commands=session.commands.splice(0);
  return {link:link(owner,'btune'),commands};
 }
 function command(owner,input){
  allow(owner,'btune');
  if(!validCommand(input)||['disconnect','state'].includes(input.action))throw fail('Invalid playback control.');
  const session=media.get(owner);
  if(!session||clock()-session.at>15000)throw fail('Open BTune to resume your saved connection.',409);
  // Coalesce continuous sliders/focus so slow or suspended tabs cannot build
  // an unbounded queue or replay stale guidance/call audio focus.
  session.commands=session.commands.filter(c=>!['seek','volume','focus'].includes(input.action)||c.action!==input.action);
  if(session.commands.length>=30)throw fail('BTune is catching up. Try again shortly.',429);
  session.commands.push({id:randomUUID(),action:input.action,...(input.value!==undefined?{value:input.value}:{}),at:clock()});
  return {queued:true};
 }
 return {link,update,status,exchange,command};
}
