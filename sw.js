// Network first, so a new version shows up at once; the cached copy is only for offline use.
// no-cache: ask the server every time, or files of two versions could mix for 10 minutes
const C='myway';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(C).then(k=>k.put(e.request,c)))}return r}).catch(()=>caches.match(e.request).then(r=>r||Response.error())));
});
