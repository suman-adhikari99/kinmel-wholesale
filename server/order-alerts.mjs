import { generateVAPIDKeys, sendNotification } from 'web-push';
import { RequestError } from './service.mjs';

function endpoint(value) {
  let url;
  if (typeof value === 'string' && value.length <= 2048) {
    try { url = new URL(value); } catch {}
  }
  const host = url?.hostname;
  const allowed = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(host)
    || host?.endsWith('.push.apple.com') || host?.endsWith('.notify.windows.com');
  if (!allowed || url.protocol !== 'https:' || url.port || url.username || url.password || url.hash)
    throw new RequestError(400, 'Use a supported browser push subscription.');
  return url.href;
}

function configuredEmail(env = process.env) {
  const { ORDER_EMAIL_API_KEY: apiKey, ORDER_EMAIL_FROM: from, ORDER_EMAIL_TO: to, PUBLIC_APP_URL: appUrl } = env;
  if (!apiKey || !from || !to || !appUrl) return null;
  const root = new URL(appUrl);
  if (root.protocol !== 'https:') throw new Error('PUBLIC_APP_URL must use HTTPS for the email backup.');
  return async message => {
    const orderUrl = new URL('/#/seller/orders?id=' + message.orderId, root);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json',
        'Idempotency-Key': `kinmel-pickup/${new URL('/api', root).host}/${message.orderId}`
      },
      body: JSON.stringify({ from, to: [to], subject: message.title, text: `${message.body}\n\nOpen order: ${orderUrl}` }),
      signal: AbortSignal.timeout(8000)
    });
    await response.body?.cancel();
    if (!response.ok) throw Object.assign(new Error('Email provider rejected the order alert.'), { statusCode: response.status });
  };
}

export function orderAlerts(db, send = sendNotification, sendEmail = configuredEmail()) {
  const key = () => {
    const saved = db.prepare('SELECT value FROM push_keys WHERE id = 1').get();
    if (saved) return JSON.parse(saved.value);
    db.prepare('INSERT OR IGNORE INTO push_keys VALUES (1, ?)').run(JSON.stringify(generateVAPIDKeys()));
    return JSON.parse(db.prepare('SELECT value FROM push_keys WHERE id = 1').get().value);
  };
  const options = () => ({ TTL: 3600, timeout: 8000,
    vapidDetails: { subject: process.env.PUSH_SUBJECT || 'mailto:notifications@example.com', ...key() } });
  const get = address => db.prepare('SELECT value FROM push_devices WHERE endpoint = ?').get(address);
  const remove = address => db.prepare('DELETE FROM push_devices WHERE endpoint = ?').run(address);
  let draining = false;
  let closed = false;

  async function deliver(row, sendMessage, finish, retry, onExpired) {
    if (closed) return;
    try {
      await sendMessage();
      if (!closed) finish();
    } catch (error) {
      if (closed) return;
      if (onExpired && [404, 410].includes(error.statusCode)) onExpired();
      else if (row.attempts >= 4 || (error.statusCode && error.statusCode < 500 && error.statusCode !== 429)) {
        finish();
        console.warn('Could not deliver a seller order alert for order %d.', row.order_id);
      } else retry(Date.now() + 30000 * 2 ** row.attempts);
    }
  }

  async function drain() {
    if (draining || closed) return;
    draining = true;
    try {
      const push = db.prepare(`SELECT a.*, d.value FROM order_alerts a JOIN push_devices d USING(endpoint)
        WHERE next_at <= ? ORDER BY next_at LIMIT 10`).all(Date.now());
      const email = sendEmail ? db.prepare('SELECT * FROM order_email_alerts WHERE next_at <= ? ORDER BY next_at LIMIT 5').all(Date.now()) : [];
      const pushJobs = push.map(row => deliver(row,
        () => send(JSON.parse(row.value), row.message, { ...options(), topic: `pickup-${row.order_id}` }),
        () => db.prepare('DELETE FROM order_alerts WHERE order_id = ? AND endpoint = ?').run(row.order_id, row.endpoint),
        next => db.prepare('UPDATE order_alerts SET attempts = attempts + 1, next_at = ? WHERE order_id = ? AND endpoint = ?')
          .run(next, row.order_id, row.endpoint),
        () => remove(row.endpoint)));
      const emailJobs = email.map(row => deliver(row,
        () => sendEmail(JSON.parse(row.message)),
        () => db.prepare('DELETE FROM order_email_alerts WHERE order_id = ?').run(row.order_id),
        next => db.prepare('UPDATE order_email_alerts SET attempts = attempts + 1, next_at = ? WHERE order_id = ?').run(next, row.order_id)));
      await Promise.allSettled([...pushJobs, ...emailJobs]);
    } finally {
      draining = false;
    }
  }

  const timer = setInterval(() => void drain().catch(() => console.error('Order alert queue unavailable.')), 15000);
  timer.unref();
  return {
    publicKey: () => key().publicKey,
    emailBackup: Boolean(sendEmail),
    enqueue(order) {
      const count = (qty, singular) => `${qty} ${singular}${qty === 1 ? '' : 's'}`;
      const message = JSON.stringify({ orderId: order.id, title: `New pickup ${order.number}`,
        body: `${count(order.unitCount, 'case')} across ${count(order.lineCount, 'product')}. Ready to review.` });
      const now = Date.now();
      db.prepare(`INSERT INTO order_alerts (order_id, endpoint, message, next_at)
        SELECT ?, endpoint, ?, ? FROM push_devices`).run(order.id, message, now);
      if (sendEmail) db.prepare('INSERT INTO order_email_alerts (order_id, message, next_at) VALUES (?, ?, ?)').run(order.id, message, now);
    },
    enabled: value => Boolean(get(endpoint(value))),
    save(body) {
      const address = endpoint(body.endpoint);
      const { p256dh, auth } = body.keys ?? {};
      if (typeof p256dh !== 'string' || !/^B[A-Za-z0-9_-]{86}$/.test(p256dh) ||
          typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth))
        throw new RequestError(400, 'This device returned invalid push keys.');
      if (!get(address) && db.prepare('SELECT COUNT(*) AS count FROM push_devices').get().count >= 40)
        throw new RequestError(409, 'The alert device limit has been reached.');
      db.prepare('INSERT INTO push_devices VALUES (?, ?) ON CONFLICT(endpoint) DO UPDATE SET value = excluded.value').run(address, JSON.stringify({ endpoint: address, keys: { p256dh, auth } }));
    },
    remove(value) { remove(endpoint(value)); },
    async test(value) {
      const address = endpoint(value);
      const device = get(address);
      if (!device) throw new RequestError(404, 'Enable alerts on this device first.');
      try {
        await send(JSON.parse(device.value), JSON.stringify({ title: 'Kinmel order alerts', body: 'This device can receive new pickup alerts.' }), options());
      } catch (error) {
        if ([404, 410].includes(error.statusCode)) {
          remove(address);
          throw new RequestError(410, 'This device subscription expired. Enable alerts again.');
        }
        throw new RequestError(502, 'The push provider could not accept the test. Try again shortly.');
      }
    },
    wake() { void drain().catch(() => console.error('Order alert queue unavailable.')); },
    close() { closed = true; clearInterval(timer); }
  };
}
