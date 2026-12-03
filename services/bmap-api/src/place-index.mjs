import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const RELEASE = 'bmap-unified-2026';
export function bad(message, status = 400) { return Object.assign(new Error(message), { status }); }
const text = (value, max, required = false) => {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/u.test(value) || value.trim().length > max) {
    if (required || value != null) throw bad(`Invalid text (maximum ${max} characters).`);
    return '';
  }
  const clean = value.trim(); if (required && !clean) throw bad('Required text is empty.'); return clean;
};
export function coordinate(value, bound) {
  if (value == null || value === '' || typeof value === 'boolean') throw bad('Coordinates are required.');
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > bound) throw bad('Coordinates are outside the valid range.');
  return number;
}
export function bounds(value) {
  if (value == null || value === '') return null;
  const values = Array.isArray(value) ? value : String(value).split(',');
  if (values.length !== 4) throw bad('bbox must contain west,south,east,north.');
  const result = [coordinate(values[0], 180), coordinate(values[1], 90), coordinate(values[2], 180), coordinate(values[3], 90)];
  if (result[1] > result[3]) throw bad('bbox south must not exceed north.');
  return result;
}
export function distanceMeters(a, b) {
  const r = Math.PI / 180; const lat = (b.lat-a.lat)*r; const lon = (b.lon-a.lon)*r;
  const h = Math.sin(lat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(lon/2)**2;
  return 6371008.8*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
export function stableId(source, sourceId) {
  return 'plc_' + crypto.createHash('sha256').update(`${source}\0${sourceId}`).digest('hex').slice(0, 28);
}
function safeUrl(value) {
  if (value == null || value === '') return null;
  const url = new URL(text(value, 2048, true));
  if (url.protocol !== 'https:' || url.username || url.password) throw bad('Place websites and provenance URLs must use credential-free HTTPS.');
  return url.href;
}
function normalizePlace(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || input.private === true) throw bad('Only public place records can be imported.');
  const source = text(input.source, 100, true), sourceId = text(input.sourceId, 180, true);
  const license = text(input.license, 200, true), attribution = text(input.attribution, 320, true);
  const aliases = input.aliases == null ? [] : input.aliases;
  if (!Array.isArray(aliases) || aliases.length > 30) throw bad('At most 30 place aliases are allowed.');
  const id = input.id == null ? stableId(source, sourceId) : text(input.id, 64, true);
  if (!/^plc_[a-zA-Z0-9_-]{8,60}$/.test(id)) throw bad('Place IDs must use the plc_ namespace.');
  const status = input.status || 'active'; if (!['active', 'temporarily_closed', 'closed'].includes(status)) throw bad('Invalid place status.');
  const confidence = input.confidence == null ? null : Number(input.confidence);
  if (confidence != null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) throw bad('Confidence must be between zero and one.');
  const lastVerifiedAt = input.lastVerifiedAt == null ? null : text(input.lastVerifiedAt, 40, true);
  if (lastVerifiedAt && (!Number.isFinite(Date.parse(lastVerifiedAt)) || Date.parse(lastVerifiedAt)>Date.now()+60000)) throw bad('Invalid last verification date.');
  return { id, name:text(input.name,180,true), aliases:aliases.map(v=>text(v,180,true)), category:text(input.category,80),
    address:text(input.address,500), lat:coordinate(input.lat,90), lon:coordinate(input.lon ?? input.lng,180), bbox:bounds(input.bbox),
    phone:text(input.phone,80), website:safeUrl(input.website), status, offlineAllowed:input.offlineAllowed===true,
    provenance:{source,sourceId,license,attribution,url:safeUrl(input.sourceUrl),confidence,lastVerifiedAt},
  };
}
function preserveRecoveryFiles(file) {
  if (file === ':memory:' || ![file+'-wal',file+'-shm'].some(fs.existsSync)) return;
  let valid=false, fd;
  try { fd=fs.openSync(file,'r'); const header=Buffer.alloc(16); valid=fs.fstatSync(fd).size>=100&&fs.readSync(fd,header,0,16,0)===16&&header.equals(Buffer.from('SQLite format 3\0')); }
  catch {} finally { if(fd!==undefined)fs.closeSync(fd); }
  if(!valid)throw new Error('BMap index has orphaned SQLite recovery files. Restore the complete index or choose a fresh BMAP_DATA_DIR; preserve the journals.');
}

/** Local canonical place index. No sample or fabricated places are seeded. */
export class PlaceIndex {
  constructor(file = path.join(path.resolve(process.env.BMAP_DATA_DIR || process.env.DATA_DIR || '.data'), 'bmap.sqlite')) {
    preserveRecoveryFiles(file); if(file!==':memory:') fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    this.db=new DatabaseSync(file); this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY,source TEXT NOT NULL,source_id TEXT NOT NULL,name TEXT NOT NULL,category TEXT NOT NULL,lat REAL NOT NULL,lon REAL NOT NULL,status TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(source,source_id));
      CREATE INDEX IF NOT EXISTS places_coordinates ON places(lat,lon); CREATE INDEX IF NOT EXISTS places_category ON places(category,status);
      CREATE TABLE IF NOT EXISTS place_source_aliases(source TEXT NOT NULL,source_id TEXT NOT NULL,place_id TEXT NOT NULL,PRIMARY KEY(source,source_id),FOREIGN KEY(place_id) REFERENCES places(id));
      INSERT OR IGNORE INTO place_source_aliases SELECT source,source_id,id FROM places;
      CREATE VIRTUAL TABLE IF NOT EXISTS place_search USING fts5(id UNINDEXED,name,aliases,address,category,tokenize='unicode61 remove_diacritics 2');
      CREATE TABLE IF NOT EXISTS place_versions(id TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(id,version));
      CREATE TABLE IF NOT EXISTS contributions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,type TEXT NOT NULL,place_id TEXT,data TEXT NOT NULL,status TEXT NOT NULL,reviewer TEXT,created_at TEXT NOT NULL,reviewed_at TEXT);
      CREATE TABLE IF NOT EXISTS saved(user_id TEXT NOT NULL,place_id TEXT NOT NULL,label TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(user_id,place_id),FOREIGN KEY(place_id) REFERENCES places(id));
    `);
  }
  close() { this.db.close(); }
  count() { return Number(this.db.prepare('SELECT COUNT(*) AS count FROM places').get().count); }
  get(id) { const row=this.db.prepare('SELECT data,version,updated_at FROM places WHERE id=?').get(id); return row?{...JSON.parse(row.data),version:row.version,updatedAt:row.updated_at,sourceAliases:this.db.prepare('SELECT source,source_id AS sourceId FROM place_source_aliases WHERE place_id=? ORDER BY source,source_id').all(id)}:null; }
  import(records, actor='operator') {
    if(!Array.isArray(records)||!records.length||records.length>500)throw bad('Import must contain 1–500 licensed public places.');
    const clean=records.map(normalizePlace); const seen=new Set(); for(const place of clean){const alias=place.provenance.source+'\0'+place.provenance.sourceId;if(seen.has(alias))throw bad('Duplicate source alias in import.');seen.add(alias);}
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for(const place of clean){
        const alias=this.db.prepare('SELECT p.id,p.version FROM place_source_aliases a JOIN places p ON p.id=a.place_id WHERE a.source=? AND a.source_id=?').get(place.provenance.source,place.provenance.sourceId);
        if(alias)place.id=alias.id; // A changed source ID/name/location does not change an established canonical ID.
        const current=this.db.prepare('SELECT source,source_id,version FROM places WHERE id=?').get(place.id);
        const version=Number(current?.version||0)+1,now=new Date().toISOString();const data=JSON.stringify({...place,provenance:{...place.provenance,ingestedAt:now}});
        this.db.prepare(`INSERT INTO places VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,category=excluded.category,lat=excluded.lat,lon=excluded.lon,status=excluded.status,version=excluded.version,data=excluded.data,updated_at=excluded.updated_at`).run(place.id,current?.source||place.provenance.source,current?.source_id||place.provenance.sourceId,place.name,place.category,place.lat,place.lon,place.status,version,data,now);
        this.db.prepare('INSERT OR IGNORE INTO place_source_aliases VALUES(?,?,?)').run(place.provenance.source,place.provenance.sourceId,place.id);
        this.db.prepare('DELETE FROM place_search WHERE id=?').run(place.id);
        this.db.prepare('INSERT INTO place_search(id,name,aliases,address,category) VALUES(?,?,?,?,?)').run(place.id,place.name,place.aliases.join(' '),place.address,place.category);
        this.db.prepare('INSERT INTO place_versions VALUES(?,?,?,?,?)').run(place.id,version,data,actor,now);
      }
      this.db.exec('COMMIT'); return clean.map(p=>this.get(p.id));
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  search({q='',bbox=null,lat=null,lon=null,radius=null,category='',limit=20,prefix=false}={}) {
    const query=text(q,160),box=bounds(bbox),cat=text(category,80);const tokens=query.match(/[\p{L}\p{N}]+/gu)||[];
    if(tokens.length>20)throw bad('Search contains too many terms.');
    const hasLat=lat!=null,hasLon=lon!=null;if(hasLat!==hasLon)throw bad('Latitude and longitude must be provided together.');
    const center=hasLat?{lat:coordinate(lat,90),lon:coordinate(lon,180)}:null;
    let radiusMeters=null;if(radius!=null){radiusMeters=Number(radius);if(!center||!Number.isFinite(radiusMeters)||radiusMeters<1||radiusMeters>200000)throw bad('Nearby radius must be 1–200000 metres with a coordinate pair.');}
    const count=Number(limit);if(!Number.isInteger(count)||count<1||count>50)throw bad('limit must be an integer from 1 to 50.');
    const where=['p.status != ?'],args=['closed'];let from='places p',score='0';
    if(tokens.length){from+=' JOIN place_search s ON s.id=p.id';where.push('place_search MATCH ?');args.push(tokens.map(t=>'"'+t.replace(/"/g,'""')+'"'+(prefix?'*':'')).join(' AND '));score='bm25(place_search,0,4,3,1,2)';}
    if(cat){where.push('lower(p.category)=lower(?)');args.push(cat);}
    if(box){where.push('p.lat BETWEEN ? AND ?');args.push(box[1],box[3]);where.push(box[0]<=box[2]?'p.lon BETWEEN ? AND ?':'(p.lon>=? OR p.lon<=?)');args.push(box[0],box[2]);}
    // A finite spatial index window avoids a full-scan nearby search.
    if(center&&radiusMeters){const delta=radiusMeters/110000;where.push('p.lat BETWEEN ? AND ?');args.push(Math.max(-90,center.lat-delta),Math.min(90,center.lat+delta));}
    const rows=this.db.prepare(`SELECT p.id,${score} AS score FROM ${from} WHERE ${where.join(' AND ')} ORDER BY score,p.name LIMIT 10000`).all(...args);
    const matches=rows.map(row=>{const place=this.get(row.id);return {...place,distanceMeters:center?Math.round(distanceMeters(center,place)):null,_score:Number(row.score)};}).filter(p=>radiusMeters==null||p.distanceMeters<=radiusMeters);
    matches.sort((a,b)=>a._score-b._score||(center?(a.distanceMeters-b.distanceMeters):a.name.localeCompare(b.name)));
    return {places:matches.slice(0,count).map(({_score,...place})=>place),total:matches.length,candidateLimitReached:rows.length===10000};
  }
  save(user,id,label='') { if(!this.get(id))throw bad('Place not found.',404);this.db.prepare('INSERT INTO saved VALUES(?,?,?,?) ON CONFLICT(user_id,place_id) DO UPDATE SET label=excluded.label').run(user,id,text(label,120),new Date().toISOString());return this.saved(user); }
  saved(user) { return this.db.prepare('SELECT place_id,label,created_at FROM saved WHERE user_id=? ORDER BY created_at DESC LIMIT 500').all(user).map(row=>({place:this.get(row.place_id),label:row.label,createdAt:row.created_at})); }
  unsave(user,id) { return this.db.prepare('DELETE FROM saved WHERE user_id=? AND place_id=?').run(user,id).changes>0; }
  contribute(user,input) {
    if(!input||typeof input!=='object'||!['add_place','correct_place','closure','claim'].includes(input.type))throw bad('Unknown contribution type.');
    const placeId=input.placeId==null?null:text(input.placeId,64,true);if(input.type!=='add_place'&&(!placeId||!this.get(placeId)))throw bad('An existing place is required.',404);
    const detail=text(input.detail,4000,true);const evidenceUrl=safeUrl(input.evidenceUrl);
    const id='edit_'+crypto.randomUUID();this.db.prepare('INSERT INTO contributions VALUES(?,?,?,?,?,\'pending\',NULL,?,NULL)').run(id,user,input.type,placeId,JSON.stringify({detail,evidenceUrl}),new Date().toISOString());return {id,status:'pending',message:'Received for review. The public map has not changed.'};
  }
  contributions(user) { return this.db.prepare('SELECT id,type,place_id AS placeId,data,status,created_at AS createdAt FROM contributions WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(user).map(row=>({...row,...JSON.parse(row.data),data:undefined})); }
  review(id,{decision,reviewer}) { if(!['accepted','rejected'].includes(decision))throw bad('Review decision must be accepted or rejected.');const changed=this.db.prepare("UPDATE contributions SET status=?,reviewer=?,reviewed_at=? WHERE id=? AND status='pending'").run(decision,reviewer,new Date().toISOString(),id);if(!changed.changes)throw bad('Pending contribution not found.',404);return {id,status:decision,published:false,message:'Decision recorded. Publishing a verified place update requires a separate audited import.'}; }
  versions(id) { return this.db.prepare('SELECT version,data,actor,created_at AS createdAt FROM place_versions WHERE id=? ORDER BY version DESC LIMIT 100').all(id).map(row=>({...row,data:JSON.parse(row.data)})); }
  restore(id,version,actor) { if(!Number.isInteger(version)||version<1)throw bad('A valid prior version is required.');const row=this.db.prepare('SELECT data FROM place_versions WHERE id=? AND version=?').get(id,version);if(!row)throw bad('Place version not found.',404);const prior=JSON.parse(row.data);return this.import([{...prior,...prior.provenance,sourceUrl:prior.provenance.url}],actor)[0]; }
}
