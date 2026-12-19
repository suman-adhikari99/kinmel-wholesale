import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { accountingCsv, creditPdf, invoicePdf } from './documents.mjs';
import { WholesaleService } from './service.mjs';
import { openStore } from './store.mjs';

const now = '2026-12-13T01:00:00.000Z';

function fixture(t) {
  const db = openStore(':memory:', now);
  t.after(() => db.close());
  return new WholesaleService(db, () => now);
}

function invoiceFor(service, lines) {
  const customer = 'himalayan';
  const quote = service.quote(customer, lines);
  const reviewed = quote.lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice }));
  const { order } = service.checkout(customer, { lines: reviewed }, randomUUID());
  return service.confirm(order.id, { lines }).invoice;
}

test('payment and credit requests share a retry key across aliases of the same invoice ID', t => {
  const service = fixture(t);
  const payment = { amount: 1500, reference: 'FINANCE-ONE' };
  const paid = service.payment('1', payment, 'pay-retry');
  assert.deepEqual(service.payment('01', payment, 'pay-retry'), paid);
  const adjustment = { productId: 'p0001', qty: 1, reason: 'Returned unopened' };
  const credited = service.credit('000001', adjustment, 'credit-retry');
  assert.deepEqual(service.credit('1', adjustment, 'credit-retry'), credited);
  assert.equal(service.invoice(1).credits.length, 1);
  assert.equal(credited.invoice.credits[0].number, 'CN-0001-1');
  assert.throws(() => service.credit('01', { ...adjustment, reason: 'Different' }, 'credit-retry'), { status: 409 });
});

test('a credit-only settlement is credited and a full receipt can exceed a single case price cap', t => {
  const service = fixture(t);
  const returnInvoice = invoiceFor(service, [{ productId: 'p0001', qty: 1 }]);
  const { invoice: credited } = service.credit(returnInvoice.id, { productId: 'p0001', qty: 1, reason: 'Returned in full' });
  assert.deepEqual([credited.status, credited.balance, credited.paid, credited.credited], ['credited', 0, 0, returnInvoice.total]);
  service.savePrices('himalayan', [{ productId: 'p0001', price: 75_000_000 }]);
  const largeInvoice = invoiceFor(service, [{ productId: 'p0001', qty: 2 }]);
  assert.ok(largeInvoice.balance > 100_000_000);
  assert.throws(() => service.payment(largeInvoice.id, { amount: largeInvoice.balance + 1, reference: 'OVER-ONE' }), { status: 409 });
  const { invoice: paid } = service.payment(largeInvoice.id, { amount: largeInvoice.balance, reference: 'LARGE-RECEIPT' });
  assert.deepEqual([paid.status, paid.balance, paid.paid], ['paid', 0, largeInvoice.total]);
});

test('seeded payment documents have unique IDs across invoices in the accounting ledger', t => {
  const service = fixture(t);
  const csv = accountingCsv(service.invoices());
  const ids = [...csv.matchAll(/^"Payment","([^"]+)","([^"]+)"/gm)];
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids.map(([, id]) => id)).size, ids.length);
  for (const [, document, invoice] of ids) assert.equal(document, `${invoice}-PAY-1`);
});

test('PDFs preserve long recipient, line and credit details across wrapped rows and pages', t => {
  const invoice = fixture(t).invoice(1);
  invoice.customerName = 'Western Sydney Himalayan Grocery and Restaurant Supply Commercial Hospitality Pty Ltd';
  invoice.customerEmail = `accounts-${'w'.repeat(104)}@commercial-hospitality.example.au`;
  const line = {
    ...invoice.lines[0], brand: 'Himalayan Harvest Commercial Foodservice Signature Brand',
    name: 'Wholegrain Pantry Yellow Peas Basmati Rice and Flour Premium Family Pack Special Reserve',
    sku: 'QA-CASE-TRACE'
  };
  invoice.lines = Array(20).fill(line);
  const document = invoicePdf(invoice).toString();
  assert.match(document, /Hospitality Pty Ltd/);
  assert.match(document, /example\.au/);
  assert.equal([...document.matchAll(/Special Reserve/g)].length, invoice.lines.length);
  assert.match(document, /\(2 of [2-9]\)/);
  assert.equal([...document.matchAll(/Outstanding balance/g)].length, 1);
  const note = creditPdf(invoice, {
    productId: line.productId, name: line.name, number: 'CN-0001-1', createdAt: now,
    qty: 1, subtotal: line.unitPrice, gst: 0, total: line.unitPrice, reason: 'W'.repeat(199) + 'Q'
  }).toString();
  assert.match(note, /QA-CASE-TRACE/);
  const reasonParts = [...note.matchAll(/\((W+Q?)\) Tj/g)].map(([, value]) => value);
  assert.ok(reasonParts.length > 1);
  assert.equal(reasonParts.join(''), 'W'.repeat(199) + 'Q');
});
