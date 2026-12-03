export function bchatAPIOrigin(raw='http://127.0.0.1:4060') {
 let url;
 try { url=new URL(raw||'http://127.0.0.1:4060'); } catch { throw Error('Invalid BChat API origin.'); }
 const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback))throw Error('BChat requires a bare HTTPS origin or local HTTP origin.');
 if(url.protocol==='http:'&&loopback)url.hostname='127.0.0.1';
 return url.origin;
}
