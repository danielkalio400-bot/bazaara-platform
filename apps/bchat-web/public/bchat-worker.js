/* BChat worker: static shell assets and browser push, never message/API responses. */
const CACHE='bchat-shell-0.8.2';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/bchat.svg'])).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('bchat-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{const u=new URL(event.request.url);if(event.request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/v1/')||u.pathname.startsWith('/api/'))return;
 if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>caches.match('/').then(r=>r||Response.error())));
});
self.addEventListener('push',event=>{let p;try{p=event.data.json();}catch{return;}const url=typeof p.url==='string'&&p.url.startsWith('/#')?p.url:'/#tab=chats';event.waitUntil(self.registration.showNotification('BChat',{body:'You have a new BChat notification',icon:'/bchat.svg',badge:'/bchat.svg',tag:typeof p.tag==='string'?p.tag:'bchat',data:{url}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const target=new URL(event.notification.data?.url||'/#tab=chats',self.location.origin).href;event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{for(const client of clients){if(new URL(client.url).origin===self.location.origin){client.postMessage({type:'bchat:navigate',href:target});return client.focus();}}return self.clients.openWindow(target);}));});
