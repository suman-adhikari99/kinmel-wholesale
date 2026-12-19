import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { createWholesaleServer } from './index.mjs';

const device = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/test-device',
  keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) }
};

async function start(t, sendPush, sendOrderEmail = null) {
  const { server, service } = createWholesaleServer({ dbPath: ':memory:', sendPush, sendOrderEmail });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function api(path, method = 'GET', body, options = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...options.headers }, body: JSON.stringify(body)
    });
    const data = await response.json();
    assert.equal(response.status, options.status ?? 200, JSON.stringify(data));
    return data;
  }
  const place = async (key, price) => {
    const lines = [{ productId: 'p0001', qty: 1 }];
    const quote = service.quote('himalayan', lines);
    lines[0].unitPrice = price ?? quote.lines[0].unitPrice;
    return api('/orders', 'POST', { lines }, { headers: { 'Idempotency-Key': key }, status: price === undefined ? 201 : 409 });
  };
  return { api, place, db: service.db };
}

async function until(check) {
  for (let tries = 0; tries < 100; tries++) {
    if (check()) return;
    await delay(10);
  }
  assert.fail('The alert did not reach its expected queue state.');
}

test('checkout sends one alert per enabled device and one email copy, including on a buyer retry', async t => {
  const pushes = [];
  const emails = [];
  const { api, place, db } = await start(t, async (target, message, options) => {
    pushes.push({ target, content: JSON.parse(message), topic: options.topic });
  }, async message => { emails.push(message); });
  const settings = '/seller/order-alerts';
  const config = await api(settings);
  assert.equal(config.emailBackup, true);
  assert.equal((await api(settings)).publicKey, config.publicKey);
  await api(settings, 'PUT', device);
  const secondDevice = { ...device, endpoint: device.endpoint + '-second' };
  await api(settings, 'PUT', secondDevice);
  await api(settings + '/test', 'POST', { endpoint: device.endpoint });
  assert.equal(pushes.shift().content.title, 'Kinmel order alerts');
  const { order } = await place('one-order');
  await place('stale-quote', 0);
  assert.equal((await place('one-order')).order.id, order.id);
  await until(() => pushes.length === 2 && emails.length === 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM order_alerts').get().count, 0);
  assert.deepEqual(pushes.map(item => item.topic), [`pickup-${order.id}`, `pickup-${order.id}`]);
  assert.deepEqual(pushes.map(item => item.content), [emails[0], emails[0]]);
  assert.equal(emails[0].orderId, order.id);
  assert.match(emails[0].body, /1 case across 1 product/);

  await api(settings, 'DELETE', { endpoint: device.endpoint });
  assert.deepEqual(await api(settings + '/status', 'POST', { endpoint: device.endpoint }), { enabled: false });
  await api(settings + '/test', 'POST', { endpoint: device.endpoint }, { status: 404 });
});

test('transient push errors stay queued and expired devices stop receiving orders', async t => {
  const expired = { ...device, endpoint: device.endpoint + '-expired' };
  const { api, place, db } = await start(t, async target => {
    if (target.endpoint === expired.endpoint) throw Object.assign(new Error(), { statusCode: 410 });
    throw Object.assign(new Error(), { statusCode: 503 });
  });
  const settings = '/seller/order-alerts';
  await api(settings, 'PUT', { ...device, endpoint: 'https://example.com/ineligible' }, { status: 400 });
  await api(settings, 'PUT', { ...device, endpoint: 'https://fcm.googleapis.com:8080/not-a-push-endpoint' }, { status: 400 });
  await api(settings, 'PUT', device);
  await api(settings, 'PUT', expired);
  const { order } = await place('needs-retry');
  const readRows = () => db.prepare('SELECT order_id, endpoint, attempts, next_at FROM order_alerts').all();
  await until(() => readRows().length === 1 && readRows()[0].attempts === 1);
  assert.equal(readRows()[0].order_id, order.id);
  assert.ok(readRows()[0].next_at > Date.now());
  assert.deepEqual(await api(settings + '/status', 'POST', { endpoint: expired.endpoint }), { enabled: false });
});

test('the notification click opens the exact order without replacing a buyer tab', async () => {
  const listen = new Map();
  const opened = [];
  const focused = [];
  const windows = [{ url: 'https://wholesale.example/#/buyer/catalogue' }];
  const source = await readFile(new URL('../public/order-alert-worker.js', import.meta.url), 'utf8');
  runInNewContext(source, {
    URL,
    self: {
      addEventListener: (type, handler) => listen.set(type, handler),
      clients: { matchAll: async () => windows, openWindow: async path => opened.push(path) }
    }
  });
  let done;
  const click = id => {
    listen.get('notificationclick')({ notification: { close() {}, data: { orderId: id } }, waitUntil: pending => { done = pending; } });
    return done;
  };
  await click(42);
  assert.deepEqual(opened, ['/#/seller/orders?id=42']);
  windows.push({
    url: 'https://wholesale.example/#/seller/inventory',
    navigate: async path => ({ focus: async () => focused.push(path) })
  });
  await click(43);
  assert.deepEqual(focused, ['/#/seller/orders?id=43']);
});
