/* Offline support. Pages and app files: network first, falling back to the last copy (so an update is picked up as soon as
   there is a connection, and the app still opens offline). Calls to other origins (Supabase, OpenFoodFacts) are never cached. */
const CACHE = 'food-tracking-v2';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  /* The sign-in callback must always hit the network: it carries a one-time code. */
  if (url.pathname.endsWith('/auth/callback.html')) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match(self.registration.scope))),
  );
});
