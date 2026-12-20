import { orderAlerts } from './order-alerts.mjs';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { accountingCsv, creditPdf, invoicePdf } from './documents.mjs';
import { RequestError, WholesaleService } from './service.mjs';
import { openStore } from './store.mjs';
import { accountingPeriod, accountingReport, operationsOverview } from './admin.mjs';
import { inventoryDetail, inventoryList } from './inventory.mjs';

const defaultDb = fileURLToPath(new URL('../.data/mandi-demo.sqlite', import.meta.url));
const defaultWhatsappNumber = '+61411162827';
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json'
};

async function frontend(res, dist, pathname, method) {
  if (!dist || (method !== 'GET' && method !== 'HEAD')) return false;
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new RequestError(400, 'Invalid page path.');
  }
  if (decoded.includes('\0') || decoded.includes('\\')) throw new RequestError(400, 'Invalid page path.');
  const name = resolve(dist, '.' + decoded);
  const child = relative(dist, name);
  if (child === '..' || child.startsWith('..' + sep)) throw new RequestError(404, 'Page not found.');
  const extension = extname(name);
  const file = extension ? name : resolve(dist, 'index.html');
  try {
    const content = await readFile(file);
    res.writeHead(200, {
      'content-type': mime[extname(file)] ?? 'application/octet-stream',
      'content-length': content.length,
      'cache-control': child.startsWith('assets' + sep) ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff'
    });
    res.end(method === 'HEAD' ? undefined : content);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EISDIR') return false;
    throw error;
  }
}

function sendJson(res, status, response) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(response));
}

function download(res, type, filename, response) {
  res.writeHead(200, {
    'content-type': type,
    'content-disposition': `attachment; filename="${filename}"`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  res.end(response);
}

async function requestBody(req) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 2_000_000) throw new RequestError(413, 'The request is too large.');
    chunks.push(chunk);
  }
  try {
    const body = bytes ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new SyntaxError();
    return body;
  } catch {
    throw new RequestError(400, 'The request must contain a JSON object.');
  }
}

function boundedParam(input, fallback, min, max) {
  const number = Number(input ?? fallback);
  if (!Number.isSafeInteger(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export function createWholesaleServer({
  dbPath = process.env.DB_PATH || defaultDb,
  appDist = process.env.APP_DIST,
  sendPush,
  sendOrderEmail,
  now = () => new Date().toISOString()
} = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const dist = appDist ? resolve(appDist) : undefined;
  const db = openStore(dbPath, now());
  const alerts = orderAlerts(db, sendPush, sendOrderEmail);
  const service = new WholesaleService(db, now, alerts.enqueue);
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname.split('/').filter(Boolean);
      const method = req.method;
      const query = url.searchParams;
      const customer = query.get('customer') || 'himalayan';
      const key = req.headers['idempotency-key'];
      const seller = path[1] === 'seller';
      const [resource, id, action, subId, file] = path.slice(seller ? 2 : 1);
      if (path[0] !== 'api') {
        if (await frontend(res, dist, url.pathname, method)) return;
        throw new RequestError(404, 'Page not found.');
      }
      if (method === 'GET' && resource === 'health' && !seller && !id) {
        return sendJson(res, 200, { status: 'ok', productCount: service.metadata.length });
      }
      if ((method === 'GET' || method === 'HEAD') && resource === 'product-images' && id && !action) {
        const photo = service.productPhoto(id, seller);
        res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': photo.length,
          'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' });
        return res.end(method === 'HEAD' ? undefined : photo);
      }
      if (method === 'GET' && resource === 'products' && !id) {
        const result = service.browse({
          query: (query.get('q') ?? '').slice(0, 120),
          category: query.get('category') ?? '',
          brand: query.get('brand') ?? '',
          inStock: query.get('inStock') === 'true',
          outOfStock: query.get('stock') === 'out',
          page: boundedParam(query.get('page'), 1, 1, 5500),
          limit: boundedParam(query.get('limit'), 24, 1, 100),
          sort: query.get('sort') ?? '',
          customerId: customer,
          seller
        });
        return sendJson(res, 200, result);
      }
      if (resource === 'categories' && !id) {
        if (method === 'GET') return sendJson(res, 200, service.categoryDirectory(seller));
        if (seller && method === 'POST') return sendJson(res, 201, service.createCategory((await requestBody(req)).name));
      }
      if (method === 'GET' && resource === 'invoices' && id && action === 'pdf' && !subId) {
        const invoice = service.invoice(id, seller ? undefined : customer);
        return download(res, 'application/pdf', `${invoice.number}.pdf`, invoicePdf(invoice));
      }
      if (method === 'GET' && resource === 'invoices' && id && action === 'credits' && subId && file === 'pdf') {
        const { invoice, credit } = service.creditNote(id, subId, seller ? undefined : customer);
        return download(res, 'application/pdf', `${credit.number}.pdf`, creditPdf(invoice, credit));
      }
      if (seller) {
        if (resource === 'order-alerts' && !action) {
          if (req.headers['sec-fetch-site'] === 'cross-site') throw new RequestError(403, 'Open alerts from the seller workspace.');
          if (method === 'GET' && !id) return sendJson(res, 200, { publicKey: alerts.publicKey(), emailBackup: alerts.emailBackup });
          if (method === 'PUT' && !id) alerts.save(await requestBody(req));
          else if (method === 'DELETE' && !id) alerts.remove((await requestBody(req)).endpoint);
          else if (method === 'POST' && id === 'status') return sendJson(res, 200, { enabled: alerts.enabled((await requestBody(req)).endpoint) });
          else if (method === 'POST' && id === 'test') await alerts.test((await requestBody(req)).endpoint);
          else throw new RequestError(404, 'Alert action not found.');
          return sendJson(res, 200, { ok: true });
        }
        if (resource === 'inventory') {
          if (method === 'GET' && !id) return sendJson(res, 200, inventoryList(service, {
            query: (query.get('q') ?? '').trim().slice(0, 120), filter: query.get('filter'),
            page: boundedParam(query.get('page'), 1, 1, 5500), limit: boundedParam(query.get('limit'), 18, 1, 100)
          }));
          if (method === 'GET' && id && !action) return sendJson(res, 200, inventoryDetail(service, id));
          if (method === 'POST' && id && action === 'adjust') return sendJson(res, 200, service.adjustInventory(id, await requestBody(req), key));
          if (method === 'PATCH' && id && action === 'reorder-point') return sendJson(res, 200, service.setReorderPoint(id, await requestBody(req)));
        }
        if (method === 'GET' && !id && resource === 'overview') {
          return sendJson(res, 200, operationsOverview(service, service.now()));
        }
        if (method === 'GET' && !id && (resource === 'tax-report' || resource === 'accounting.csv')) {
          const now = service.now();
          const from = query.get('from');
          const to = query.get('to');
          const period = resource === 'tax-report' || from !== null || to !== null ? accountingPeriod(now, from, to) : undefined;
          if (period === null) throw new RequestError(400, 'Enter a valid start date and end date in order.');
          const invoices = service.invoices(undefined, now);
          if (resource === 'tax-report') return sendJson(res, 200, accountingReport(invoices, period, now));
          const filename = period ? `kinmel-ledger-${period.from}-${period.to}.csv` : 'kinmel-accounting.csv';
          return download(res, 'text/csv; charset=utf-8', filename, accountingCsv(invoices, period?.includes));
        }
        if (resource === 'orders') {
          if (method === 'GET' && !id) return sendJson(res, 200, { orders: service.orders() });
          if (method === 'GET' && id && !action) return sendJson(res, 200, { order: service.sellerOrder(id) });
          if (method === 'GET' && id && action === 'picking-list') return sendJson(res, 200, service.picking(id));
          if (method === 'POST' && id && action === 'confirm') return sendJson(res, 200, service.confirm(id, await requestBody(req), key));
          if (method === 'PATCH' && id && action === 'pick') return sendJson(res, 200, service.updatePick(id, await requestBody(req)));
          if (method === 'POST' && id && action === 'items') return sendJson(res, 200, service.addOrderItem(id, await requestBody(req), key));
          if (method === 'POST' && id && action === 'collection') return sendJson(res, 200, service.markCollected(id, key));
          if (method === 'GET' && id && action === 'products') {
            const { customerId } = service.order(id);
            return sendJson(res, 200, service.browse({ customerId, query: (query.get('q') ?? '').slice(0, 120), inStock: true, limit: 10 }));
          }
        }
        if (resource === 'products' && method === 'POST' && !id) {
          return sendJson(res, 201, service.createProduct(await requestBody(req), key));
        }
        if (resource === 'products' && method === 'PATCH' && !id) {
          return sendJson(res, 200, service.patchProducts((await requestBody(req)).updates));
        }
        if (resource === 'customers') {
          if (method === 'GET' && !id) return sendJson(res, 200, { customers: service.customers() });
          if (method === 'GET' && id && !action) return sendJson(res, 200, { customer: service.customer(id, true) });
          if (method === 'POST' && !id) {
            const body = await requestBody(req);
            return sendJson(res, 201, service.operation('customer:create', key, body, () => service.saveCustomer(body)));
          }
          if (method === 'PATCH' && id && !action) return sendJson(res, 200, service.saveCustomer(await requestBody(req), id));
          if (method === 'PATCH' && id && action === 'prices') return sendJson(res, 200, service.savePrices(id, (await requestBody(req)).prices));
        }
        if (resource === 'invoices') {
          if (method === 'GET' && !id) return sendJson(res, 200, { invoices: service.invoices() });
          if (method === 'GET' && id && !action) return sendJson(res, 200, { invoice: service.invoice(id) });
          if (method === 'POST' && id && action === 'payments') return sendJson(res, 200, service.payment(id, await requestBody(req), key));
          if (method === 'POST' && id && action === 'credits') return sendJson(res, 200, service.credit(id, await requestBody(req), key));
          if (method === 'POST' && id && action === 'reminders') return sendJson(res, 200, service.reminder(id, await requestBody(req), key));
        }
      } else {
        if (method === 'POST' && resource === 'quick-order' && id === 'preview' && !action) {
          return sendJson(res, 200, service.previewQuickOrder(customer, await requestBody(req)));
        }
        if (method === 'GET' && resource === 'buyer' && !id) {
          const profile = service.buyer(customer);
          return sendJson(res, 200, { ...profile, whatsappNumber: process.env.KINMEL_WHATSAPP_NUMBER?.trim() || defaultWhatsappNumber });
        }
        if (method === 'GET' && resource === 'draft' && !id) return sendJson(res, 200, { draft: service.draft(customer) });
        if (method === 'PUT' && resource === 'draft' && !id) return sendJson(res, 200, service.saveDraft(customer, (await requestBody(req)).lines));
        if (method === 'POST' && resource === 'quote' && !id) return sendJson(res, 200, service.quote(customer, (await requestBody(req)).lines));
        if (resource === 'orders') {
          if (method === 'POST' && !id) {
            const result = service.checkout(customer, await requestBody(req), key);
            sendJson(res, 201, result);
            alerts.wake();
            return;
          }
          if (method === 'GET' && id && action === 'reorder') return sendJson(res, 200, service.reorder(customer, id));
          if (method === 'GET' && id && !action) return sendJson(res, 200, { order: service.order(id, customer) });
        }
        if (resource === 'lists' && method === 'POST' && !id) return sendJson(res, 201, service.saveList(customer, await requestBody(req)));
        if (resource === 'lists' && method === 'PUT' && id) return sendJson(res, 200, service.saveList(customer, await requestBody(req), id));
        if (resource === 'lists' && method === 'DELETE' && id) return sendJson(res, 200, service.deleteList(customer, id));
        if (resource === 'invoices' && method === 'GET' && !id) return sendJson(res, 200, { invoices: service.invoices(customer) });
        if (resource === 'invoices' && method === 'GET' && id && !action) return sendJson(res, 200, { invoice: service.invoice(id, customer) });
      }
      throw new RequestError(404, 'This API endpoint does not exist.');
    } catch (error) {
      if (error instanceof RequestError) {
        return sendJson(res, error.status, { error: error.message, details: error.details });
      }
      console.error(error);
      return sendJson(res, 500, { error: 'An unexpected error interrupted this request.' });
    }
  });
  server.once('close', () => { alerts.close(); db.close(); });
  return { server, service };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 4174);
  const { server } = createWholesaleServer();
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Wholesale API listening at http://127.0.0.1:${server.address().port}`));
}
