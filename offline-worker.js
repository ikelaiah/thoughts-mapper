// The build injects the list of immutable assets and the entry document.
const prefix = "thoughts-mapper:" + self.registration.scope + ":";
const cacheName = prefix + version;
const root = new URL(self.registration.scope);
const shell = files.map(path => new URL(path, root).href);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  if (url.href === root.href) url.pathname += "index.html";
  if (!shell.includes(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(url.href)) || fetch(event.request)));
});
