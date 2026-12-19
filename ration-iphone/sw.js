// saved copy first; a new version replaces it as a whole
const CACHE = "ration-iphone-77";
const FILES = ["./","index.html","ai.js","sync.js","zxing.js","recipes.js","recipes.css","wellness.js","wellness.css","journal.css","journal-v75-look.css","journal-v76-shell.css","journal-v77-chat.css","chat-today.js","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache:"reload"})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => /^ration-iphone-\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, {ignoreSearch:true})).then(hit => hit || fetch(e.request)));
});
