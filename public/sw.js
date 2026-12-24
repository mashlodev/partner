// Keeps the app's own files on the phone so it opens with no connection, and shows reminders.
// People's data never passes through here: requests to the database go straight past.
const CACHE = 'partner-app-1';
const HOME = self.registration.scope;
// A server may say a file varies by who asks. These never do.
const ANY = { ignoreVary: true };

/** The files the page needs, from its own HTML. */
const filesIn = (html) =>
  [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => new URL(match[1], HOME).href)
    .filter((url) => url.startsWith(HOME));

/** An icon opened by itself is a page to the browser, but it isn't the app. */
const isPage = (response) =>
  response.ok && (response.headers.get('content-type') ?? '').startsWith('text/html');

/** Saves a page with its files, and drops the ones no longer used. */
async function keep(response) {
  const cache = await caches.open(CACHE);
  const files = filesIn(await response.clone().text());
  const have = new Set((await cache.keys()).map((request) => request.url));
  // Built files get a new name when they change. The manifest and icons don't, so those are fetched
  // again each time.
  const isBuilt = (url) => url.includes('/assets/');
  await cache.addAll(files.filter((url) => !have.has(url) || !isBuilt(url)));
  // Last, so the kept page never points at a file that isn't there.
  await cache.put(HOME, response);
  for (const url of have) if (url !== HOME && !files.includes(url)) await cache.delete(url);
}

self.addEventListener('install', (event) => {
  event.waitUntil(fetch(HOME, { cache: 'no-cache' }).then(keep));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return;
  if (request.mode === 'navigate') {
    const fresh = fetch(request);
    event.waitUntil(
      fresh.then((r) => (isPage(r) ? keep(r.clone()) : undefined)).catch(() => undefined),
    );
    event.respondWith(fresh.catch(async () => (await caches.match(HOME, ANY)) ?? Response.error()));
  } else {
    event.respondWith(caches.match(request, ANY).then((kept) => kept ?? fetch(request)));
  }
});

self.addEventListener('push', (event) => {
  const { title, body, path } = event.data?.json() ?? {};
  if (!title) return;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: `${HOME}icon-192.png`,
      data: { path },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.path ?? '', HOME).href;
  // Only ever this app, whatever the message says.
  if (!url.startsWith(HOME)) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async ([open]) => {
      if (!open) return self.clients.openWindow(url);
      await open.navigate(url);
      return open.focus();
    }),
  );
});
