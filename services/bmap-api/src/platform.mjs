import crypto from 'node:crypto';
import { bad, bounds } from './place-index.mjs';

const clean = (value, limit = 120) => {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\u0000-\u001f\u007f]/u.test(value)) throw bad('Invalid map account text.');
  return value.trim();
};
const scopes = ['places:read', 'routes:read', 'geocode:read'];
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const sourceUrl = value => {
  const url = new URL(clean(value, 2048));
  if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) throw bad('Map layer sources must use credential-free HTTPS or loopback HTTP.');
  return url.href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
};

/** Operator-published layer URLs are deliberately public. Never put provider secrets in this setting. */
export function mapLayers(env = process.env) {
  const layers = [
    ['default','Default','https://tiles.openfreemap.org/styles/liberty'],
    ['bright','Daylight','https://tiles.openfreemap.org/styles/bright'],
    ['dark','Dark','https://tiles.openfreemap.org/styles/dark'],
    ['minimal','Minimal','https://tiles.openfreemap.org/styles/positron'],
  ].map(([id, name, url]) => ({ id, name, kind: 'style', url, available: true, attribution: '© OpenStreetMap contributors · OpenFreeMap', license: 'ODbL-1.0', offlineAllowed: false, provider: 'OpenFreeMap' }));
  const configured = env.BMAP_LAYERS_JSON ? JSON.parse(env.BMAP_LAYERS_JSON) : [];
  if (!Array.isArray(configured) || configured.length > 20) throw bad('BMAP_LAYERS_JSON must contain at most 20 licensed layers.', 503);
  for (const row of configured) {
    if (!row || !/^[a-z][a-z0-9_-]{0,40}$/.test(row.id) || layers.some(layer => layer.id === row.id) || !['style','satellite','terrain','transit','traffic'].includes(row.kind) || row.permission !== true) throw bad('Every configured map layer needs a unique ID, supported kind and explicit permission.', 503);
    const layer = { id: row.id, name: clean(row.name), kind: row.kind, url: sourceUrl(row.url), attribution: clean(row.attribution, 320), license: clean(row.license, 200), provider: clean(row.provider), available: true, offlineAllowed: row.offlineAllowed === true, tileSize: row.tileSize === 256 ? 256 : 512 };
    if (row.kind === 'terrain') { if (!['mapbox','terrarium'].includes(row.encoding)) throw bad('Terrain requires a supported DEM encoding.',503); layer.encoding = row.encoding; }
    if (row.kind === 'traffic' || row.kind === 'transit') {
      if (!Number.isFinite(Date.parse(row.updatedAt))) throw bad('Transit and traffic require a source timestamp.',503);
      layer.updatedAt = row.updatedAt;
      if (row.kind === 'traffic') { layer.maxAgeSeconds = Math.min(900, Math.max(30, Number(row.maxAgeSeconds) || 300)); layer.available = Date.now() - Date.parse(row.updatedAt) <= layer.maxAgeSeconds * 1000 && Date.parse(row.updatedAt) <= Date.now() + 60000; }
    }
    layers.push(layer);
  }
  for (const kind of ['satellite','terrain','transit','traffic']) if (!layers.some(layer => layer.kind === kind)) layers.push({ id: kind, name: kind[0].toUpperCase() + kind.slice(1), kind, available: false, reason: `Connect a licensed ${kind} data source to enable this layer.`, offlineAllowed: false });
  return layers;
}

/** Private collections and developer credentials share the canonical index's transactional SQLite store. */
export class MapPlatform {
  constructor(index, { env = process.env, now = () => Date.now() } = {}) {
    this.index = index; this.db = index.db; this.env = env; this.now = now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS map_collections(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,title TEXT NOT NULL,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS map_collection_places(collection_id TEXT NOT NULL,place_id TEXT NOT NULL,note TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(collection_id,place_id),FOREIGN KEY(collection_id) REFERENCES map_collections(id) ON DELETE CASCADE,FOREIGN KEY(place_id) REFERENCES places(id));
      CREATE TABLE IF NOT EXISTS map_developer_keys(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,key_hash TEXT NOT NULL UNIQUE,scopes TEXT NOT NULL,daily_quota INTEGER NOT NULL,created_at TEXT NOT NULL,revoked_at TEXT);
      CREATE TABLE IF NOT EXISTS map_developer_usage(key_id TEXT NOT NULL,day TEXT NOT NULL,scope TEXT NOT NULL,requests INTEGER NOT NULL,PRIMARY KEY(key_id,day,scope),FOREIGN KEY(key_id) REFERENCES map_developer_keys(id));
    `);
  }
  collections(user) { return this.db.prepare('SELECT id,title,created_at AS createdAt FROM map_collections WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(user).map(row => ({ ...row, visibility:'private', places:this.db.prepare('SELECT place_id AS placeId,note,created_at AS addedAt FROM map_collection_places WHERE collection_id=? ORDER BY created_at DESC LIMIT 500').all(row.id).map(entry => ({...entry,place:this.index.get(entry.placeId)})) })); }
  collection(user,id) { const row = this.db.prepare('SELECT id FROM map_collections WHERE id=? AND user_id=?').get(id,user); if (!row) throw bad('Collection not found.',404); return row; }
  createCollection(user,input) { if (this.collections(user).length >= 100) throw bad('Collection limit reached.',409); const id='col_'+crypto.randomUUID(); this.db.prepare('INSERT INTO map_collections VALUES(?,?,?,?)').run(id,user,clean(input.title),new Date(this.now()).toISOString()); return this.collections(user).find(row=>row.id===id); }
  addPlace(user,id,input) { this.collection(user,id); if(!this.index.get(input.placeId)) throw bad('Canonical place not found.',404); if(this.db.prepare('SELECT COUNT(*) AS n FROM map_collection_places WHERE collection_id=?').get(id).n>=500&&!this.db.prepare('SELECT 1 FROM map_collection_places WHERE collection_id=? AND place_id=?').get(id,input.placeId)) throw bad('Collection place limit reached.',409); const note=input.note==null||input.note===''?'':clean(input.note,500); this.db.prepare('INSERT INTO map_collection_places VALUES(?,?,?,?) ON CONFLICT(collection_id,place_id) DO UPDATE SET note=excluded.note').run(id,input.placeId,note,new Date(this.now()).toISOString()); return this.collections(user).find(row=>row.id===id); }
  removePlace(user,id,placeId) { this.collection(user,id); return this.db.prepare('DELETE FROM map_collection_places WHERE collection_id=? AND place_id=?').run(id,placeId).changes>0; }
  deleteCollection(user,id) { this.collection(user,id); return this.db.prepare('DELETE FROM map_collections WHERE id=? AND user_id=?').run(id,user).changes>0; }
  keys(user) { return this.db.prepare('SELECT id,name,scopes,daily_quota AS dailyQuota,created_at AS createdAt,revoked_at AS revokedAt FROM map_developer_keys WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(user).map(row=>({...row,scopes:JSON.parse(row.scopes),usage:this.db.prepare('SELECT day,scope,requests FROM map_developer_usage WHERE key_id=? ORDER BY day DESC LIMIT 120').all(row.id)})); }
  createKey(user,input) {
    if(this.keys(user).filter(row=>!row.revokedAt).length>=20)throw bad('Active developer key limit reached.',409);
    if(!Array.isArray(input.scopes)||!input.scopes.length||input.scopes.length>scopes.length||new Set(input.scopes).size!==input.scopes.length||input.scopes.some(scope=>!scopes.includes(scope)))throw bad('Choose supported public map API scopes.');
    const quota=Number(input.dailyQuota??1000),max=Math.min(100000,Number(this.env.BMAP_MAX_KEY_DAILY_QUOTA)||10000); if(!Number.isInteger(quota)||quota<1||quota>max)throw bad(`Daily quota must be 1–${max}.`);
    const id='key_'+crypto.randomUUID(),token='bmap_'+crypto.randomBytes(32).toString('base64url');
    this.db.prepare('INSERT INTO map_developer_keys VALUES(?,?,?,?,?,?,?,NULL)').run(id,user,clean(input.name),digest(token),JSON.stringify(input.scopes),quota,new Date(this.now()).toISOString());
    return {...this.keys(user).find(row=>row.id===id),token,showOnce:true};
  }
  revokeKey(user,id) { const row=this.db.prepare('SELECT id FROM map_developer_keys WHERE id=? AND user_id=?').get(id,user);if(!row)throw bad('Developer key not found.',404);this.db.prepare('UPDATE map_developer_keys SET revoked_at=COALESCE(revoked_at,?) WHERE id=? AND user_id=?').run(new Date(this.now()).toISOString(),id,user);return {revoked:true,id}; }
  consume(token,scope) {
    const row=this.db.prepare('SELECT id,scopes,daily_quota,revoked_at FROM map_developer_keys WHERE key_hash=?').get(digest(token));
    if(!row||row.revoked_at)throw bad('Invalid or revoked developer key.',401);
    if(!JSON.parse(row.scopes).includes(scope))throw bad('Developer key does not permit this API scope.',403);
    const day=new Date(this.now()).toISOString().slice(0,10);this.db.exec('BEGIN IMMEDIATE');
    try {const used=Number(this.db.prepare('SELECT COALESCE(SUM(requests),0) AS n FROM map_developer_usage WHERE key_id=? AND day=?').get(row.id,day).n);if(used>=row.daily_quota)throw bad('Developer key daily quota exceeded.',429);this.db.prepare('INSERT INTO map_developer_usage VALUES(?,?,?,1) ON CONFLICT(key_id,day,scope) DO UPDATE SET requests=requests+1').run(row.id,day,scope);this.db.exec('COMMIT');return {keyId:row.id,remaining:row.daily_quota-used-1};}catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  offlinePack(input) {
    const box=bounds(input.bbox);if(!box)throw bad('Choose a download bounding box.');
    const where=box[0]<=box[2]?'lon BETWEEN ? AND ?':'(lon>=? OR lon<=?)';
    const rows=this.db.prepare(`SELECT id FROM places WHERE lat BETWEEN ? AND ? AND ${where} AND status!='closed' ORDER BY id LIMIT 2001`).all(box[1],box[3],box[0],box[2]);
    if(rows.length>2000)throw bad('Choose a smaller region: offline place snapshots support up to 2000 canonical records.',413);
    const places=rows.map(row=>this.index.get(row.id)).filter(place=>place.offlineAllowed===true);
    const createdAt=new Date(this.now()).toISOString(),expiresAt=new Date(this.now()+7*86400000).toISOString();
    const payload=JSON.stringify({schema:'bmap-offline-places/1',bbox:box,createdAt,expiresAt,places});
    const bytes=Buffer.byteLength(payload);if(bytes>5_000_000)throw bad('Offline snapshot exceeds the 5 MB limit.',413);
    return {id:'pack_'+digest(payload).slice(0,32),kind:'licensed-place-snapshot',createdAt,expiresAt,bbox:box,records:places.length,excludedRecords:rows.length-places.length,bytes,sha256:digest(payload),payload,basemapTiles:false,routingGraph:false,attributions:[...new Set(places.map(place=>place.provenance.attribution))]};
  }
}
