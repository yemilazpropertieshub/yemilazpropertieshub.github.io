const VERSION='yemilaz-shell-v1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Network-only requests keep private account data out of the browser cache.
self.addEventListener('fetch',()=>{});
