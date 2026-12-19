import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createWholesaleServer } from './index.mjs';

const fixedDate = () => '2026-12-13T01:00:00.000Z';
const hira = 'himalayan';

async function fixture(t, dbPath = ':memory:', appDist, now = fixedDate) {
  const { server, service } = createWholesaleServer({ dbPath, appDist, now });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = () => server.listening ? new Promise(resolve => server.close(resolve)) : Promise.resolve();
  t.after(close);
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, { method = 'GET', body, key } = {}) => fetch(base + '/api' + path, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(key ? { 'idempotency-key': key } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  async function json(path, options, status = 200) {
    const response = await request(path, options);
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value;
  }
  const quote = lines => json('/quote', { method: 'POST', body: { lines } });
  async function order(lines, key = 'checkout-1') {
    const result = await quote(lines);
    const body = {
      lines: result.lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })),
      reference: 'PO-TEST'
    };
    return json('/orders', { method: 'POST', key, body }, 201);
  }
  return { base, json, order, quote, request, service, close };
}

test('5,244 realistic SKUs with alias, typo, brand, package and SKU lookups', async t => {
  const { json } = await fixture(t);
  const initial = await json('/products?limit=24');
  assert.equal(initial.total, 5244);
  assert.equal(initial.categories.length, 9);
  assert.equal(initial.products.length, 24);
  assert.equal(initial.products[0].sku, 'TIL-BAS-5');
  const cases = [
    ['TIL-BAS-5', 'p0001'], ['tilbas5', 'p0001'], ['tilda basmti 5kg', 'p0001'],
    ['TRS rahar dal 2 kg', 'p0004'], ['Wai Wai piro chau chau', null], ['chiura 1kg', 'p0012'],
    ['aashirvaad chakki atta 5 kilograms', 'p0005'], ['Wai Wai 30x75g', 'p0003']
  ];
  for (const [query, id] of cases) {
    const { products } = await json('/products?q=' + encodeURIComponent(query));
    assert.ok(products.length, query);
    if (id) assert.equal(products[0].id, id, query);
  }
  const next = await json('/products?page=2&limit=24');
  assert.ok(!next.products.some(product => initial.products.some(first => first.id === product.id)));
  const sorted = await json('/products?sort=price-desc');
  assert.deepEqual(sorted.products.map(item => item.price), sorted.products.map(item => item.price).sort((a, b) => b - a));
  const out = await json('/products?q=nonexistentxz');
  assert.equal(out.total, 0);
  const store = await json('/products?category=' + encodeURIComponent('Lentils & Pulses'));
  assert.ok(store.products.every(item => item.category === 'Lentils & Pulses'));
});

test('admin overview reconciles pickup demand, FIFO shortages, stockouts and invoice balances', async t => {
  const { json, order } = await fixture(t);
  const initial = await json('/seller/overview');
  assert.equal(initial.catalogue.active, 5244);
  assert.deepEqual(initial.pending, { orders: 2, cases: 12, atRisk: 0 });
  assert.equal(initial.activity.length, 30);
  const { order: first } = await order([{ productId: 'p0001', qty: 2 }], 'first-admin-pick');
  const { order: second } = await order([{ productId: 'p0001', qty: 2 }], 'second-admin-pick');
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ id: 'p0001', stock: 3 }] } });
  const overview = await json('/seller/overview');
  assert.deepEqual(overview.pending, { orders: 4, cases: 16, atRisk: 1 });
  assert.equal(overview.orders.find(entry => entry.id === first.id).missingCases, 0);
  assert.equal(overview.orders.find(entry => entry.id === second.id).missingCases, 1);
  const stock = await json('/seller/products?stock=out&q=TIL-BAS-5');
  assert.equal(stock.products[0].availableStock, 0);
  assert.equal(overview.catalogue.stockouts, initial.catalogue.stockouts + 1);
  const { invoices } = await json('/seller/invoices');
  assert.equal(overview.receivables.balance, invoices.reduce((total, invoice) => total + invoice.balance, 0));
  assert.deepEqual(overview.receivables.invoices.map(entry => entry.id), invoices.filter(invoice => invoice.overdue)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt)).map(invoice => invoice.id));
  await json('/overview', undefined, 404);
});

test('GST review and ledger use Sydney transaction dates for issues, credits and payments', async t => {
  let clock = '2026-12-30T14:00:00.000Z';
  const { json, order, request } = await fixture(t, ':memory:', undefined, () => clock);
  const { order: placed } = await order([{ productId: 'p0001', qty: 2 }, { productId: 'p0010', qty: 2 }]);
  const { invoice } = await json(`/seller/orders/${placed.id}/confirm`, { method: 'POST', body: {
    lines: [{ productId: 'p0001', qty: 2 }, { productId: 'p0010', qty: 1 }]
  } });
  clock = '2026-12-31T14:00:00.000Z';
  await json(`/seller/invoices/${invoice.id}/payments`, { method: 'POST', body: { amount: 2000, reference: 'JAN-PAY' } });
  await json(`/seller/invoices/${invoice.id}/credits`, { method: 'POST', body: { productId: 'p0010', qty: 1, reason: 'JAN-CREDIT' } });
  const dec = await json('/seller/tax-report?from=2026-12-31&to=2026-12-31');
  assert.deepEqual([dec.invoiceCount, dec.taxableSales, dec.gstFreeSales, dec.invoiceGst, dec.creditGst, dec.payments],
    [1, 2750, 15300, 275, 0, 0]);
  assert.equal(dec.issuer.mode, 'specimen');
  const jan = await json('/seller/tax-report');
  assert.equal(jan.from, '2027-01-01');
  assert.deepEqual([jan.invoiceCount, jan.invoiceGst, jan.creditGst, jan.payments], [0, 0, 275, 2000]);
  const csv = await (await request('/seller/accounting.csv?from=2027-01-01&to=2027-01-01')).text();
  assert.match(csv, /JAN-PAY/);
  assert.match(csv, /JAN-CREDIT/);
  assert.doesNotMatch(csv, /^"Invoice",/m);
  await json('/seller/tax-report?from=2026-02-30&to=2026-03-03', undefined, 400);
  await json('/seller/tax-report?from=2027-01-02&to=2027-01-01', undefined, 400);
});

test('contract prices and volume tiers feed live mixed-GST totals, with integer cents', async t => {
  const { json, quote } = await fixture(t);
  const home = await json('/buyer');
  assert.equal(home.customer.name, 'Himalayan Grocers');
  assert.equal(home.draft.lines.length, 3);
  const lines = [{ productId: 'p0001', qty: 4 }, { productId: 'p0011', qty: 2 }];
  const result = await quote(lines);
  assert.equal(result.lines[0].unitPrice, 7421);
  assert.equal(result.lines[0].gst, 0);
  assert.equal(result.lines[1].unitPrice, 4085);
  assert.equal(result.lines[1].gst, 817);
  assert.equal(result.subtotal, 37854);
  assert.equal(result.total, 38671);
  const customer = await json('/seller/customers/himalayan');
  assert.equal(customer.customer.prices[0].sku, 'TIL-BAS-5');
  const other = await json('/products?q=TIL-BAS-5&customer=annapurna');
  assert.equal(other.products[0].price, 7998);
});

test('seller creates a case SKU, adds it at reviewed trade pricing and tracks collection independently of the invoice', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'wholesale-photo-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const dbPath = join(directory, 'orders.sqlite');
  const { json, order, request, close } = await fixture(t, dbPath);
  const jpeg = readFileSync(new URL('../public/kinmel-logo.jpg', import.meta.url));
  const fields = { sku: 'QA-1KG-6', name: 'Test Masoor', brand: 'Test Pantry', category: 'Lentils & Pulses',
    size: '1 kg', units: 6, stock: 8, price: 1200, taxable: true, active: false, location: 'A10' };
  await json('/seller/products', { method: 'POST', body: fields }, 400);
  await json('/seller/products', { method: 'POST', body: { ...fields, photo: 'bm90LWEtcGhvdG8=' } }, 400);
  const create = { method: 'POST', body: { ...fields, photo: jpeg.toString('base64') }, key: 'new-case' };
  const { product } = await json('/seller/products', create, 201);
  assert.equal(product.pack, '6 × 1 kg');
  assert.equal((await json('/seller/products', create, 201)).product.id, product.id);
  await json('/seller/products', { ...create, key: 'duplicate-case' }, 409);
  assert.equal((await json('/products?q=QA-1KG-6')).total, 0);
  const photoPath = `/product-images/${product.id}`;
  assert.equal((await request(photoPath)).status, 404);
  const hiddenPhoto = await request('/seller' + photoPath);
  assert.equal(hiddenPhoto.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await hiddenPhoto.arrayBuffer()), jpeg);
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ id: product.id, active: true }] } });
  const { order: placed } = await order([{ productId: 'p0001', qty: 1 }], 'place-to-edit');
  const url = `/seller/orders/${placed.id}`;
  await json(url + '/collection', { method: 'POST', body: {} }, 409);
  const { products } = await json(url + '/products?q=QA-1KG-6');
  assert.equal(products[0].price, 1170);
  const add = { method: 'POST', body: { productId: product.id, qty: 2, unitPrice: 1170 }, key: 'add-reviewed' };
  await json(url + '/items', { ...add, body: { ...add.body, unitPrice: 1200 } }, 409);
  const { order: edited } = await json(url + '/items', add);
  assert.equal(edited.lines[0].unitPrice, placed.lines[0].unitPrice);
  assert.equal(edited.lines[1].qty, 2);
  assert.equal((await json(url + '/items', add)).order.lineCount, 2);
  assert.equal((await json('/products?q=QA-1KG-6')).products[0].stock, 6);
  await json(url + '/pick', { method: 'PATCH', body: { productId: product.id, qty: 1 } });
  assert.equal((await json(url)).order.pickProgress[product.id], 1);
  assert.equal((await json(`/orders/${placed.id}`)).order.pickProgress, undefined);
  assert.equal((await json(`/orders/${placed.id}`)).order.contact, undefined);
  const { invoice } = await json(url + '/confirm', { method: 'POST', body: {
    lines: [{ productId: 'p0001', qty: 1 }, { productId: product.id, qty: 1 }]
  } });
  assert.equal(invoice.gst, 117);
  assert.equal((await json('/seller/overview')).readyForPickup, 1);
  await json(url + '/items', { ...add, key: 'after-confirm' }, 409);
  const collect = { method: 'POST', body: {}, key: 'handed-over' };
  const { order: collected } = await json(url + '/collection', collect);
  assert.equal(collected.invoiceId, invoice.id);
  assert.equal((await json(url + '/collection', collect)).order.collectedAt, collected.collectedAt);
  assert.equal((await json('/seller/overview')).readyForPickup, 0);
  await close();
  const restarted = await fixture(t, dbPath);
  const publicPhoto = await restarted.request(photoPath);
  assert.deepEqual(Buffer.from(await publicPhoto.arrayBuffer()), jpeg);
});

test('category directory and search facets reflect active, reservable products and seller assignments', async t => {
  const { json, order } = await fixture(t);
  const name = 'Chef staples';
  const create = { method: 'POST', body: { name } };
  await json('/seller/categories', create, 201);
  await json('/seller/categories', { ...create, body: { name: 'CHEF  staples' } }, 409);
  assert.ok((await json('/seller/categories')).categories.some(entry => entry.name === name && entry.count === 0));
  assert.ok(!(await json('/categories')).categories.some(entry => entry.name === name));

  const assign = updates => ({ method: 'PATCH', body: { updates } });
  await json('/seller/products', assign([{ id: 'p0001', category: 'chef staples', stock: 2 }]));
  await json('/seller/products', assign([{ id: 'p0001', category: 'Typo in category' }]), 400);
  assert.ok((await json('/categories')).categories.some(entry => entry.name === name && entry.count === 1));
  const params = new URLSearchParams({ q: 'Tilda 5 kg', category: name, brand: 'Tilda', inStock: 'true' });
  const before = await json(`/products?${params}`);
  assert.deepEqual(before.products.map(entry => entry.id), ['p0001']);
  assert.deepEqual(before.brands, [{ name: 'Tilda', count: 1 }]);
  assert.deepEqual(before.suggestions.map(entry => entry.sku), ['TIL-BAS-5']);
  assert.ok(before.categoryMatches.some(entry => entry.name === name && entry.count === 1));
  await order([{ productId: 'p0001', qty: 2 }], 'reserve-last-cases');
  assert.equal((await json(`/products?${params}`)).total, 0);
  params.delete('inStock');
  assert.equal((await json(`/products?${params}`)).products[0].stock, 0);
});

test('bulk SKU review merges duplicates, prices the proposed quantities and flags invalid or unavailable lines without saving', async t => {
  const { json } = await fixture(t);
  const { draft } = await json('/draft');
  const text = ['"SKU","Cases"', 'TIL-BAS-5,1', 'til-bas-5\t1', 'MAG-MAS-070,1', 'HEE-MAS-1,5', 'NO-SUCH,1', 'WAI-CHK-075,1.4'].join('\r\n');
  const result = await json('/quick-order/preview', { method: 'POST', body: { text, draft: [{ productId: 'p0001', qty: 2 }] } });
  assert.deepEqual(result.rows.map(row => row.status), ['ready', 'unavailable', 'shortage', 'unknown', 'invalid']);
  assert.deepEqual(result.lines, [{ productId: 'p0001', qty: 4 }]);
  assert.equal(result.rows[0].unitPrice, 7421);
  assert.equal(result.rows[0].row, 2);
  assert.deepEqual((await json('/draft')).draft, draft);
});

test('draft persistence, private saved lists and account-level invoice isolation', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'wholesale-'));
  const dbPath = join(directory, 'orders.sqlite');
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const first = await fixture(t, dbPath);
  const lines = [{ productId: 'p0005', qty: 3 }];
  await first.json('/draft', { method: 'PUT', body: { lines } });
  const { list } = await first.json('/lists', { method: 'POST', body: { name: 'Restaurant essentials', lines } }, 201);
  await first.close();
  const second = await fixture(t, dbPath);
  const buyer = await second.json('/buyer');
  assert.deepEqual(buyer.draft.lines, lines);
  assert.deepEqual(buyer.lists[0], list);
  await second.json(`/lists/${list.id}?customer=annapurna`, { method: 'DELETE' }, 404);
  await second.json('/invoices/1?customer=annapurna', {}, 404);
  await second.json('/orders/1/reorder?customer=annapurna', {}, 404);
  await second.json(`/lists/${list.id}`, { method: 'DELETE' });
  assert.ok(!(await second.json('/buyer')).lists.some(item => item.id === list.id));
});

test('repeat ordering returns only exceptions and re-prices volume when availability falls', async t => {
  const { json } = await fixture(t);
  const reorder = await json('/orders/1/reorder');
  assert.equal(reorder.lines.find(line => line.productId === 'p0009').qty, 3);
  assert.equal(reorder.lines.find(line => line.productId === 'p0009').unitPrice, 4183);
  assert.ok(!reorder.lines.some(line => line.productId === 'p0006'));
  assert.deepEqual(new Set(reorder.exceptions.map(item => item.type)), new Set(['unavailable', 'quantity', 'price']));
  assert.ok(!reorder.exceptions.some(item => item.productId === 'p0004'));
  const quick = await json('/orders/2/reorder');
  assert.deepEqual(quick.exceptions, []);
});

test('checkout rejects stale pricing and shortages; parallel retries reserve stock once', async t => {
  const { json, quote } = await fixture(t);
  const { lines } = await quote([{ productId: 'p0009', qty: 2 }]);
  const body = { lines: lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })) };
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ sku: 'HEE-MAS-1', price: 4490 }] } });
  const before = await json('/orders', { method: 'POST', key: 'stale', body }, 409);
  assert.equal(before.details[0].type, 'price');
  body.lines[0].unitPrice = 4378;
  const attempts = await Promise.all([
    json('/orders', { method: 'POST', key: 'one', body }, 201),
    json('/orders', { method: 'POST', key: 'one', body }, 201)
  ]);
  assert.equal(attempts[0].order.id, attempts[1].order.id);
  assert.equal((await json('/buyer')).draft.lines.length, 0);
  assert.equal((await json('/products?q=HEE-MAS-1')).products[0].stock, 1);
  await json('/orders', { method: 'POST', key: 'one', body: { ...body, reference: 'changed' } }, 409);
  const shortage = await json('/orders', { method: 'POST', key: 'another', body }, 409);
  assert.equal(shortage.details[0].type, 'quantity');
  assert.equal((await json('/seller/orders')).orders.filter(order => order.id === attempts[0].order.id).length, 1);
});

test('atomic bulk update, customer-specific pricing and duplicate line rejection', async t => {
  const { json } = await fixture(t);
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ id: 'p0001', stock: 3 }, { sku: 'WAI-CHK-075', price: -1 }] } }, 400);
  assert.equal((await json('/seller/products?q=TIL-BAS-5')).products[0].stock, 62);
  const { customer } = await json('/seller/customers', { method: 'POST', body: { name: 'Test Grocer', email: 'test@example.test', terms: 30, discountBps: 500 } }, 201);
  await json(`/seller/customers/${customer.id}/prices`, { method: 'PATCH', body: { prices: [{ productId: 'p0001', price: 6000 }] } });
  assert.equal((await json(`/products?q=TIL-BAS-5&customer=${customer.id}`)).products[0].price, 6000);
  await json(`/seller/customers/${customer.id}/prices`, { method: 'PATCH', body: { prices: [{ productId: 'p0001', price: null }] } });
  assert.equal((await json(`/products?q=TIL-BAS-5&customer=${customer.id}`)).products[0].price, 7714);
  const lines = [{ productId: 'p0001', qty: 1 }, { productId: 'p0001', qty: 2 }];
  await json('/quote', { method: 'POST', body: { lines } }, 400);
});

test('confirmation bills actual supply, protects FIFO stock and issues exactly one invoice', async t => {
  const { json, order } = await fixture(t);
  const original = await order([{ productId: 'p0001', qty: 2 }, { productId: 'p0010', qty: 3 }]);
  const orderId = original.order.id;
  const picking = await json(`/seller/orders/${orderId}/picking-list`);
  assert.equal(picking.lines.length, 2);
  assert.ok(picking.lines[0].location < picking.lines[1].location);
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ id: 'p0010', stock: 1 }] } });
  const lines = [{ productId: 'p0001', qty: 2 }, { productId: 'p0010', qty: 3 }];
  await json(`/seller/orders/${orderId}/confirm`, { method: 'POST', body: { lines } }, 409);
  lines[0].qty = 1;
  lines[1].qty = 1;
  const opts = { method: 'POST', key: 'confirmation-key', body: { lines } };
  const result = await json(`/seller/orders/${orderId}/confirm`, opts);
  const again = await json(`/seller/orders/${orderId}/confirm`, { ...opts, key: 'another-key' });
  assert.equal(result.invoice.id, again.invoice.id);
  assert.equal(result.invoice.subtotal, 10400);
  assert.equal(result.invoice.gst, 275);
  assert.equal(result.invoice.total, 10675);
  assert.equal(result.invoice.lines[0].qty, 1);
  assert.equal(result.invoice.dueAt, '2026-12-27T01:00:00.000Z');
  assert.equal((await json('/seller/products?q=TIL-BAS-5')).products[0].stock, 61);
  assert.equal((await json('/seller/products?q=FRO-MAN-250')).products[0].stock, 0);
  assert.equal((await json('/seller/invoices')).invoices.filter(invoice => invoice.orderId === orderId).length, 1);
  lines[0].qty = 0;
  await json(`/seller/orders/${orderId}/confirm`, { ...opts, key: 'mismatch' }, 409);
});

test('payments, credit adjustment documents, local reminders and accounting ledger', async t => {
  const { json, request } = await fixture(t);
  const before = (await json('/seller/invoices/1')).invoice;
  assert.equal(before.status, 'partially_paid');
  assert.equal(before.overdue, true);
  const remind = { method: 'POST', body: {} };
  await json('/seller/invoices/1/reminders', remind);
  const { invoice: reminded } = await json('/seller/invoices/1/reminders', remind);
  assert.equal(reminded.reminders.length, 1);
  assert.equal(reminded.reminders[0].status, 'queued');
  const payment = { method: 'POST', key: 'payment-one', body: { amount: 1200, reference: 'TX-560' } };
  const { invoice: paid } = await json('/seller/invoices/1/payments', payment);
  const retry = await json('/seller/invoices/1/payments', payment);
  assert.equal(paid.balance, before.balance - 1200);
  assert.equal(retry.invoice.balance, paid.balance);
  await json('/seller/invoices/1/payments', { ...payment, key: 'distinct' }, 409);
  const creditBody = { productId: 'p0010', qty: 1, reason: 'Returned sealed case' };
  const { invoice: credited } = await json('/seller/invoices/1/credits', { method: 'POST', key: 'credit-one', body: creditBody });
  assert.equal(credited.credits[0].gst, 275);
  assert.equal(credited.balance, paid.balance - 3025);
  await json('/seller/invoices/1/credits', { method: 'POST', key: 'credit-two', body: creditBody }, 409);
  const pdf = await request('/invoices/1/pdf');
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-type'), /pdf/);
  const decoded = await pdf.text();
  assert.match(decoded, /^%PDF-1.4/);
  assert.match(decoded, /GST-free/);
  assert.match(decoded, /KINMEL BAZAAR WHOLESALE/);
  assert.match(decoded, /\/Logo Do/);
  assert.match(decoded, /Himalayan Grocers/);
  const credit = await (await request(`/seller/invoices/1/credits/${credited.credits[0].id}/pdf`)).text();
  assert.match(credit, /Adjustment note/);
  assert.match(credit, /INV-0001/);
  const csvResponse = await request('/seller/accounting.csv');
  assert.match(csvResponse.headers.get('content-type'), /text\/csv/);
  const csv = await csvResponse.text();
  assert.match(csv, /Credit note/);
  assert.match(csv, /TX-560/);
  assert.match(csv, /Invoice/);
});

test('all-zero supply closes without a tax invoice and releases reservations', async t => {
  const { json, order } = await fixture(t);
  const { order: submitted } = await order([{ productId: 'p0009', qty: 3 }]);
  assert.equal((await json('/products?q=HEE-MAS-1')).products[0].stock, 0);
  const { order: closed, invoice } = await json(`/seller/orders/${submitted.id}/confirm`, {
    method: 'POST', body: { lines: [{ productId: 'p0009', qty: 0 }] }
  });
  assert.equal(closed.status, 'closed');
  assert.equal(invoice, null);
  assert.equal((await json('/products?q=HEE-MAS-1')).products[0].stock, 3);
});

test('independent checkouts cannot oversell and an inventory audit preserves FIFO reservations', async t => {
  const { json } = await fixture(t);
  const lines = [{ productId: 'p0009', qty: 2 }];
  async function quoteFor(customer) {
    const quote = await json('/quote?customer=' + customer, { method: 'POST', body: { lines } });
    return { lines: quote.lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })) };
  }
  const buyerOne = await quoteFor(hira);
  const buyerTwo = await quoteFor('annapurna');
  const { order: first } = await json('/orders', { method: 'POST', key: 'race-1', body: buyerOne }, 201);
  await json('/orders?customer=annapurna', { method: 'POST', key: 'race-2', body: buyerTwo }, 409);
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ id: 'p0009', stock: 4 }] } });
  const { order: second } = await json('/orders?customer=annapurna', { method: 'POST', key: 'race-2', body: buyerTwo }, 201);
  await json('/seller/products', { method: 'PATCH', body: { updates: [{ id: 'p0009', stock: 3 }] } });
  const { order: pickingFirst } = await json(`/seller/orders/${first.id}`);
  const { order: pickingSecond } = await json(`/seller/orders/${second.id}`);
  assert.equal(pickingFirst.lines[0].available, 3);
  assert.equal(pickingSecond.lines[0].available, 1);
  assert.equal((await json('/seller/products?q=HEE-MAS-1')).products[0].reserved, 4);
  assert.equal((await json('/products?q=HEE-MAS-1')).products[0].stock, 0);
  await json(`/seller/orders/${second.id}/confirm`, { method: 'POST', body: buyerTwo }, 409);
  await json(`/seller/orders/${first.id}/confirm`, { method: 'POST', body: buyerOne });
  await json(`/seller/orders/${second.id}/confirm`, { method: 'POST', body: { lines: [{ productId: 'p0009', qty: 1 }] } });
  assert.equal((await json('/seller/products?q=HEE-MAS-1')).products[0].stock, 0);
});

test('inventory tracks reasoned movements, open-order shortfalls and stale stocktakes', async t => {
  const { json, order } = await fixture(t);
  const id = 'p0009';
  const path = `/seller/inventory/${id}`;
  const adjust = (body, key, status = 200) => json(path + '/adjust', { method: 'POST', body, key }, status);
  const { order: first } = await order([{ productId: id, qty: 2 }], 'first-stock-pick');
  const receipt = { mode: 'receive', quantity: 3, note: 'Supplier docket 227' };
  const received = await adjust(receipt, 'receive-227');
  assert.deepEqual([received.position.stock, received.position.reserved, received.position.available], [6, 2, 4]);
  assert.equal((await adjust(receipt, 'receive-227')).movements[0].id, received.movements[0].id);
  const { order: second } = await order([{ productId: id, qty: 2 }], 'second-stock-pick');
  await adjust({ mode: 'count', quantity: 3, expectedOnHand: 6 }, 'cycle-count-1');
  await adjust({ mode: 'count', quantity: 5, expectedOnHand: 6 }, 'stale-count', 409);
  await adjust({ mode: 'remove', quantity: 1 }, 'reason-missing', 400);
  const counted = await adjust({ mode: 'count', quantity: 3, expectedOnHand: 3 }, 'cycle-count-2');
  assert.equal(counted.movements[0].change, 0);
  assert.deepEqual(counted.commitments.map(line => [line.id, line.allocated, line.shortage]), [[first.id, 2, 0], [second.id, 1, 1]]);
  assert.deepEqual((await json('/seller/inventory?filter=short&q=HEE-MAS-1')).items.map(item => item.id), [id]);
  const queue = await json('/seller/orders');
  assert.equal(queue.orders.find(entry => entry.id === second.id).lines[0].available, 1);

  await json(`/seller/orders/${first.id}/confirm`, { method: 'POST', key: 'confirm-pick-1', body: { lines: [{ productId: id, qty: 2 }] } });
  const picked = await json(path);
  assert.equal(picked.movements[0].kind, 'picked');
  assert.equal(picked.movements[0].orderId, first.id);
  assert.deepEqual([picked.position.stock, picked.position.reserved, picked.position.available], [1, 2, 0]);
  await adjust({ mode: 'receive', quantity: 4 }, 'recover-shortage');
  await json(path + '/reorder-point', { method: 'PATCH', body: { reorderPoint: 2 } });
  assert.equal((await json('/seller/inventory?filter=low&q=HEE-MAS-1')).total, 0);
  await adjust({ mode: 'remove', quantity: 1, note: 'Damaged carton' }, 'damaged-carton');
  assert.equal((await json('/seller/inventory?filter=low&q=HEE-MAS-1')).items[0].available, 2);
  assert.equal((await json(path)).movements[0].note, 'Damaged carton');
});

test('built application serves SPA routes, typed assets, and API endpoints on the same port', async t => {
  const dist = mkdtempSync(join(tmpdir(), 'mandi-build-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Test trade app</title>');
  writeFileSync(join(dist, 'assets', 'app-123.css'), 'main { display: grid; }');
  const { base, json } = await fixture(t, ':memory:', dist);
  const root = await fetch(base);
  const seller = await fetch(base + '/seller/orders');
  assert.match(root.headers.get('content-type'), /text\/html/);
  assert.equal(await root.text(), await seller.text());
  const asset = await fetch(base + '/assets/app-123.css');
  assert.match(asset.headers.get('content-type'), /text\/css/);
  assert.match(asset.headers.get('cache-control'), /immutable/);
  assert.equal((await fetch(base + '/assets/missing.js')).status, 404);
  assert.equal((await json('/health')).productCount, 5244);
});
