const PREFIX='em-moloko:'+new URL('./',self.location).pathname+':';
const CACHE=PREFIX+'68611d43cf17';
const FILES=["./app-qr.svg","./index.html","./styles.css","./app.js","./core.js","./storage.js","./recipes.js","./manifest.webmanifest","./assets/author.webp","./assets/taplink-qr.png","./family-ui.css","./family-about.js","./family-reaction.css","./family-reaction.js","./family-data.js","./update-check.js","./assets/step-products.webp","./family-header.css","./family-header.js","./family-author.css","./family-controls.css","./family-calendar.css","./family-calendar.js","./family-patients.css","./family-patients.js","./assets/family-192.png","./assets/family-512.png","./assets/family-maskable-512.png","./assets/family-180.png"];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(FILES.map(file=>new Request(new URL(file,self.location),{cache:'reload'})));})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim();})()));
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE')self.skipWaiting();});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url),base=new URL('./',self.location);
 if(event.request.method!=='GET'||url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
 const relative=url.pathname.slice(base.pathname.length);
 if(!FILES.includes('./'+relative)&&relative!=='')return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);const key=new URL(relative===''?'./index.html':'./'+relative,self.location);const hit=await cache.match(key);return hit||fetch(event.request);})());
});
