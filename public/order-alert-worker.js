self.addEventListener('push', event => {
  if (!event.data) return;
  const { title, body, orderId } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: '/kinmel-logo.jpg', tag: orderId ? 'pickup-' + orderId : 'kinmel-test',
    data: { orderId }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const orderId = Number(event.notification.data?.orderId);
  const path = '/#/seller/orders' + (Number.isSafeInteger(orderId) && orderId > 0 ? '?id=' + orderId : '');
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const seller = windows.find(client => new URL(client.url).hash.startsWith('#/seller/'));
    if (seller) {
      const page = await seller.navigate(path);
      if (page) return page.focus();
    }
    return self.clients.openWindow(path);
  })());
});
