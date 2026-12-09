// Service worker para recibir notificaciones push (enviadas por el script vía Firebase Cloud Messaging).
// Maneja el "push" directamente y SIEMPRE muestra la notificación (en iPhone es obligatorio).
// No intercepta pedidos de red.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { notification: { body: event.data && event.data.text() } }; }
  const n = d.notification || (d.data && { title: d.data.title, body: d.data.body }) || {};
  const link = (d.fcmOptions && d.fcmOptions.link) || (d.data && d.data.link) || '/gastos/';
  event.waitUntil(self.registration.showNotification(n.title || 'Gastos', {
    body: n.body || '',
    icon: '/gastos/icon-180.png',
    badge: '/gastos/icon-180.png',
    data: { link: link }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/gastos/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.includes('/gastos/') && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(link);
  }));
});
