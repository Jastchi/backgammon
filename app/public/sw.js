// Shows notifications while the app is closed. It keeps no copies of anything, so updates are not held back.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { title, body, path } = event.data.json();
  // The same path replaces the older notification instead of adding to it.
  event.waitUntil(self.registration.showNotification(title, { body, tag: path, renotify: true, icon: '/icon-192.png', badge: '/badge-96.png', data: { path } }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { path } = event.notification.data;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(path);
    // Without a reload: there may be a move laid out.
    open.postMessage({ path });
    return open.focus();
  })());
});
