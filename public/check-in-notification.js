self.addEventListener('notificationclick', (event) => {
  const href = event.notification.data?.lifeGalaxyHref;
  if (event.notification.tag !== 'daily-check-in' || !/^#\/galaxy\?checkIn=\d{4}-\d{2}-\d{2}$/.test(href)) return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL(href, self.registration.scope).href));
});
