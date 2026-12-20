const CACHE = 'bombi-chel-v1.2.0';
self.addEventListener('install', (event) => {
  // свежую сборку кладём в кэш мимо HTTP-кэша браузера (GitHub Pages держит страницу 10 минут)
  const fresh = (url) => new Request(url, { cache: 'reload' });
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([fresh('./'), fresh('./index.html')])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith('http')) return;
  // network-first, но с проверкой у сервера: без no-cache fetch молча брал бы старую страницу из HTTP-кэша
  event.respondWith(fetch(event.request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request).then((response) => response || caches.match('./index.html'))));
});
