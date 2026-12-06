/* Offline support. Pages and app files: network first, falling back to the last copy (so an update is picked up as soon as
   there is a connection, and the app still opens offline). Calls to other origins (Supabase, OpenFoodFacts) are never cached.
   Served from the root of food.tdouillard.fr: the worker lives at /sw.js and controls the whole site. */
const CACHE = 'food-tracking-v3';

/* Evening reminder (src/services/reminder.js): a notification from Periodic Background Sync, only when the permission is granted
   and it is after 18:30 here. The text is static; the language is the one the page stored in the cache as `reminder-lang`. */
const REMINDER_TAG = 'evening-reminder';
const REMINDER_MINUTES = 18 * 60 + 30;
const REMINDER_TEXT = {
  en: { title: 'Food Tracking', body: 'Evening check-in: log what you ate today.' },
  fr: { title: 'Food Tracking', body: 'Bilan du soir : notez ce que vous avez mangé aujourd’hui.' },
};

async function reminderLanguage() {
  try {
    const hit = await (await caches.open(CACHE)).match(new URL('reminder-lang', self.registration.scope));
    const lang = hit ? (await hit.text()).trim() : 'en';
    return REMINDER_TEXT[lang] ? lang : 'en';
  } catch {
    return 'en';
  }
}

async function showEveningReminder() {
  /* Where the worker cannot read the permission, showNotification itself refuses without it. */
  if (self.Notification && self.Notification.permission !== 'granted') return;
  const now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < REMINDER_MINUTES) return;
  const text = REMINDER_TEXT[await reminderLanguage()];
  await self.registration.showNotification(text.title, { body: text.body, tag: REMINDER_TAG });
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === REMINDER_TAG) event.waitUntil(showEveningReminder());
});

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
