import { test, expect } from '@playwright/test';

test('seller can enable, test and turn off pickup alerts on a phone', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    let subscription = null;
    const endpoint = 'https://fcm.googleapis.com/fcm/send/browser-test';
    PushManager.prototype.getSubscription = async () => subscription;
    PushManager.prototype.subscribe = async options => {
      subscription = {
        endpoint,
        options,
        toJSON: () => ({ endpoint, keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) } }),
        unsubscribe: async () => { subscription = null; return true; }
      };
      return subscription;
    };
  });
  let tested = 0;
  await page.route('**/api/seller/order-alerts/test', async route => {
    expect(route.request().postDataJSON().endpoint).toContain('browser-test');
    tested++;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto('/#/seller/orders');
  const open = page.getByRole('button', { name: 'Order alerts' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Order alerts' });
  await dialog.getByRole('button', { name: 'Enable on this device' }).click();
  await expect(dialog.getByText('Alerts are on for this device')).toBeVisible();
  await dialog.getByRole('button', { name: 'Send test alert' }).click();
  await expect(dialog.getByRole('status')).toContainText('Test sent');
  expect(tested).toBe(1);
  await page.keyboard.press('Escape');
  await open.click();
  await expect(dialog.getByText('Alerts are on for this device')).toBeVisible();
  await dialog.getByRole('button', { name: 'Turn off on this device' }).click();
  await expect(dialog.getByText('Alerts are off for this device')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('the registered service worker renders a pickup push as a system notification', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications']);
  const devTools = await context.newCDPSession(page);
  const registered = new Map();
  devTools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    for (const registration of registrations) registered.set(registration.scopeURL, registration.registrationId);
  });
  await devTools.send('ServiceWorker.enable');
  await page.goto('/#/seller/orders');
  await page.getByRole('button', { name: 'Order alerts' }).click();
  await expect(page.getByRole('button', { name: 'Enable on this device' })).toBeVisible();
  await expect.poll(() => registered.get(baseURL + '/')).toBeTruthy();
  await devTools.send('ServiceWorker.deliverPushMessage', {
    origin: baseURL, registrationId: registered.get(baseURL + '/'),
    data: JSON.stringify({ orderId: 42, title: 'New pickup ORD-0042', body: '8 cases across 4 products.' })
  });
  await expect.poll(() => page.evaluate(async () => {
    const worker = await navigator.serviceWorker.ready;
    const [notice] = await worker.getNotifications({ tag: 'pickup-42' });
    return notice && { title: notice.title, orderId: notice.data.orderId };
  })).toEqual({ title: 'New pickup ORD-0042', orderId: 42 });
});
