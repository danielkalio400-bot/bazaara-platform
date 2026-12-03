// Notification worker only. Account data and API responses are never cached.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>event.waitUntil((async()=>{
  let data={};try{data=event.data.json();}catch{}
  await self.registration.showNotification('Bazaara Booking',{body:'A planning reminder is due. Open Booking and sign in to review.',tag:typeof data.tag==='string'?data.tag.slice(0,100):'booking-reminder',data:{url:'/#profile/stays'}});
})()));
self.addEventListener('notificationclick',event=>{
  event.notification.close();event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(w=>new URL(w.url).origin===self.location.origin);
    if(existing){await existing.navigate('/#profile/stays');return existing.focus();}
    return self.clients.openWindow('/#profile/stays');
  })());
});
