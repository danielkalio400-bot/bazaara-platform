import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {emptyData,validData,equal} from '../../../apps/booking-web/lib/sync.mjs';

export const fail=(message,status=400)=>Object.assign(Error(message),{status});
const validID=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
export class BookingStore {
  constructor(filename){
    this.db=new DatabaseSync(filename);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS vaults(owner TEXT PRIMARY KEY,revision INTEGER NOT NULL,data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reminders(owner TEXT NOT NULL,id TEXT NOT NULL,title TEXT NOT NULL,at INTEGER NOT NULL,created INTEGER NOT NULL,fired INTEGER,paused INTEGER NOT NULL DEFAULT 0,read INTEGER,PRIMARY KEY(owner,id));
      CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS deliveries(owner TEXT NOT NULL,reminder TEXT NOT NULL,endpoint TEXT NOT NULL,state TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,reminder,endpoint));`);
  }
  transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(error){this.db.exec('ROLLBACK');throw error;}}
  snapshot(owner){const row=this.db.prepare('SELECT revision,data FROM vaults WHERE owner=?').get(owner);return row?{revision:row.revision,data:JSON.parse(row.data)}:{revision:0,data:emptyData()};}
  save(owner,revision,input){
    let data;try{data=validData(input);}catch(error){throw fail(error.message);}
    if(!Number.isSafeInteger(revision)||revision<0)throw fail('Invalid synchronization revision.');
    return this.transaction(()=>{
      const previous=this.snapshot(owner);
      if(previous.revision!==revision)throw fail('Another device changed these records. Synchronize again to compare the changes.',409);
      if(equal(previous.data,data))return previous;
      this.db.prepare('INSERT INTO vaults VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,data=excluded.data').run(owner,revision+1,JSON.stringify(data));
      if(!data.preferences.notifications)this.db.prepare("UPDATE deliveries SET state='cancelled' WHERE owner=? AND state IN ('pending','retry','sending')").run(owner);
      return {revision:revision+1,data};
    });
  }
  reminders(owner){return this.db.prepare('SELECT id,title,at,created,fired,paused,read FROM reminders WHERE owner=? ORDER BY at DESC LIMIT 500').all(owner);}
  addReminder(owner,value,now=Date.now()){
    if(!value||!validID(value.id)||typeof value.title!=='string'||!value.title.trim()||value.title.length>160||/[\x00-\x1f]/.test(value.title)||!Number.isSafeInteger(value.at))throw fail('Enter a reminder title and a valid date and time.');
    return this.transaction(()=>{
      const old=this.db.prepare('SELECT id,title,at FROM reminders WHERE owner=? AND id=?').get(owner,value.id);
      if(old){if(old.title!==value.title.trim()||old.at!==value.at)throw fail('This reminder ID is already in use.',409);return {id:old.id};}
      if(value.at<now+1000||value.at>now+366*86400000)throw fail('Choose a reminder between one second and 366 days from now.');
      if(!this.snapshot(owner).data.preferences.notifications)throw fail('Planning reminders are paused. Enable and synchronize your preference first.',409);
      if(this.db.prepare('SELECT COUNT(*) AS n FROM reminders WHERE owner=?').get(owner).n>=500)throw fail('Remove an old reminder before adding another. The account limit is 500.',409);
      this.db.prepare('INSERT INTO reminders(owner,id,title,at,created) VALUES(?,?,?,?,?)').run(owner,value.id,value.title.trim(),value.at,now);
      return {id:value.id};
    });
  }
  deleteReminder(owner,id){if(!validID(id))throw fail('Invalid reminder.');return this.transaction(()=>{this.db.prepare('DELETE FROM reminders WHERE owner=? AND id=?').run(owner,id);this.db.prepare('DELETE FROM deliveries WHERE owner=? AND reminder=?').run(owner,id);return {deleted:true};});}
  markRead(owner,ids,now=Date.now()){
    if(!Array.isArray(ids)||ids.length>100||!ids.every(validID))throw fail('Invalid notification selection.');
    return this.transaction(()=>{for(const id of ids)this.db.prepare('UPDATE reminders SET read=? WHERE owner=? AND id=? AND fired IS NOT NULL').run(now,owner,id);return {read:true};});
  }
  subscribe(owner,input){
    const sub=validateSubscription(input);
    return this.transaction(()=>{
      const old=this.db.prepare('SELECT owner FROM subscriptions WHERE endpoint=?').get(sub.endpoint);
      if(old&&old.owner!==owner)throw fail('This browser subscription belongs to another account. Disable browser push and enable it again.',409);
      if(!old&&this.db.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE owner=?').get(owner).n>=10)throw fail('The account already has 10 subscribed browsers. Remove one first.',409);
      this.db.prepare('INSERT INTO subscriptions VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET data=excluded.data').run(sub.endpoint,owner,JSON.stringify(sub));
      return {subscribed:true};
    });
  }
  unsubscribe(owner,endpoint){if(!allowedPush(endpoint))throw fail('Invalid browser subscription.');return this.transaction(()=>{this.db.prepare('DELETE FROM subscriptions WHERE owner=? AND endpoint=?').run(owner,endpoint);this.db.prepare('DELETE FROM deliveries WHERE owner=? AND endpoint=?').run(owner,endpoint);return {removed:true};});}
  unsubscribeAll(owner){return this.transaction(()=>{this.db.prepare('DELETE FROM subscriptions WHERE owner=?').run(owner);this.db.prepare('DELETE FROM deliveries WHERE owner=?').run(owner);return {removed:true};});}
  due(now=Date.now()){
    return this.transaction(()=>{
      let count=0;
      for(const reminder of this.db.prepare('SELECT * FROM reminders WHERE fired IS NULL AND at<=? ORDER BY at LIMIT 100').all(now)){
        const enabled=this.snapshot(reminder.owner).data.preferences.notifications;
        this.db.prepare('UPDATE reminders SET fired=?,paused=? WHERE owner=? AND id=?').run(now,enabled?0:1,reminder.owner,reminder.id);
        if(enabled&&reminder.at>now-7*86400000)for(const subscription of this.db.prepare('SELECT endpoint FROM subscriptions WHERE owner=?').all(reminder.owner))this.db.prepare("INSERT OR IGNORE INTO deliveries(owner,reminder,endpoint,state) VALUES(?,?,?,'pending')").run(reminder.owner,reminder.id,subscription.endpoint);
        count++;
      }
      return count;
    });
  }
  close(){this.db.close();}
}
export function allowedPush(endpoint){
  try{const u=new URL(endpoint);return typeof endpoint==='string'&&endpoint.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&(!u.port||u.port==='443')&&(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||/^[a-z0-9.-]+\.notify\.windows\.com$/.test(u.hostname));}catch{return false;}
}
export function validateSubscription(input){
  if(!input||!allowedPush(input.endpoint)||typeof input.keys?.p256dh!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(input.keys.p256dh)||typeof input.keys?.auth!=='string'||!/^[A-Za-z0-9_-]{22}$/.test(input.keys.auth)||Buffer.from(input.keys.p256dh,'base64url')[0]!==4)throw fail('Invalid browser push subscription.');
  return {endpoint:input.endpoint,keys:{p256dh:input.keys.p256dh,auth:input.keys.auth}};
}
export async function deliverPush(store,send,now=Date.now()){
  const db=store.db;
  for(const job of db.prepare("SELECT d.*,s.data FROM deliveries d JOIN subscriptions s ON s.endpoint=d.endpoint AND s.owner=d.owner JOIN reminders r ON r.id=d.reminder AND r.owner=d.owner WHERE d.state IN ('pending','retry','sending') AND d.next<=? AND d.attempts<5 AND r.fired IS NOT NULL AND r.at>? LIMIT 100").all(now,now-7*86400000)){
    if(!store.snapshot(job.owner).data.preferences.notifications){db.prepare("UPDATE deliveries SET state='cancelled' WHERE owner=? AND reminder=? AND endpoint=?").run(job.owner,job.reminder,job.endpoint);continue;}
    const claimed=db.prepare("UPDATE deliveries SET state='sending',attempts=attempts+1,next=? WHERE owner=? AND reminder=? AND endpoint=? AND attempts=? AND next<=? AND state IN ('pending','retry','sending')").run(now+60000,job.owner,job.reminder,job.endpoint,job.attempts,now);if(!claimed.changes)continue;
    try{
      await send(JSON.parse(job.data),JSON.stringify({tag:'booking-'+createHash('sha256').update(job.owner+':'+job.reminder).digest('hex').slice(0,24)}));
      db.prepare("UPDATE deliveries SET state='sent' WHERE owner=? AND reminder=? AND endpoint=?").run(job.owner,job.reminder,job.endpoint);
    }catch(error){
      const dead=[404,410].includes(error.statusCode);
      if(dead)store.unsubscribe(job.owner,job.endpoint);
      else db.prepare('UPDATE deliveries SET state=?,next=? WHERE owner=? AND reminder=? AND endpoint=?').run(job.attempts>=4?'dead':'retry',now+30000*2**job.attempts,job.owner,job.reminder,job.endpoint);
    }
  }
  db.prepare("UPDATE deliveries SET state='expired' WHERE state IN ('pending','retry','sending') AND EXISTS(SELECT 1 FROM reminders r WHERE r.owner=deliveries.owner AND r.id=deliveries.reminder AND r.at<=?)").run(now-7*86400000);
}
