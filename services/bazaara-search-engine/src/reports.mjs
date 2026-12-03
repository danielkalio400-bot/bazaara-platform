import crypto from 'node:crypto';
import net from 'node:net';
import { isPrivateIp, normalizeUrl, nowIso } from './util.mjs';
const REASONS=new Set(['inaccurate','unsafe','spam','broken','outdated','copyright','privacy']);
const STATUSES=new Set(['received','reviewing','closed','dismissed']);
export class ResultReports {
  constructor(db,{retentionDays=30}={}){this.db=db;this.retentionDays=Math.max(1,Math.min(365,Number(retentionDays)||30));}
  purge(){this.db.db.prepare('DELETE FROM result_reports WHERE created_at<?').run(new Date(Date.now()-this.retentionDays*86400000).toISOString());}
  submit({url:raw,reason,notes=''}={}){
    const url=normalizeUrl(raw);
    if(!url||url.length>4000)throw Object.assign(new Error('A valid public result URL is required'),{statusCode:400});
    const host=new URL(url).hostname.replace(/^\[|\]$/g,'');
    if((net.isIP(host)&&isPrivateIp(host))||!host.includes('.')||/\.(?:localhost|local|internal)$/.test(host))throw Object.assign(new Error('Private network URLs cannot be reported as public search results'),{statusCode:400});
    if(!REASONS.has(reason))throw Object.assign(new Error('Choose a supported report reason'),{statusCode:400});
    if(typeof notes!=='string'||notes.length>2000)throw Object.assign(new Error('Report notes must be at most 2000 characters'),{statusCode:400});
    this.purge();
    const reportId=crypto.randomUUID(),createdAt=nowIso();
    this.db.db.prepare('INSERT INTO result_reports(id,url,reason,notes,created_at) VALUES(?,?,?,?,?)').run(reportId,url,reason,notes.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,''),createdAt);
    return {reportId,status:'received',createdAt,message:'Your report was recorded for review. Submission does not guarantee removal or a review deadline.'};
  }
  list({status,limit=50}={}){this.purge();return this.db.db.prepare(`SELECT * FROM result_reports ${STATUSES.has(status)?'WHERE status=?':''} ORDER BY created_at DESC LIMIT ?`).all(...(STATUSES.has(status)?[status]:[]),Math.max(1,Math.min(100,Number(limit)||50)));}
  review(id,{status,reviewNote=''}={}){
    if(!STATUSES.has(status))throw Object.assign(new Error('Invalid report status'),{statusCode:400});
    const record=this.db.db.prepare('SELECT id FROM result_reports WHERE id=?').get(id);
    if(!record)throw Object.assign(new Error('Report not found'),{statusCode:404});
    const reviewedAt=nowIso();this.db.db.prepare('UPDATE result_reports SET status=?,review_note=?,reviewed_at=? WHERE id=?').run(status,String(reviewNote).slice(0,2000),reviewedAt,id);
    return {reportId:id,status,reviewedAt,resultAutomaticallyRemoved:false};
  }
}
