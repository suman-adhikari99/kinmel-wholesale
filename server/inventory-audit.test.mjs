import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inventoryDetail } from './inventory.mjs';
import { WholesaleService } from './service.mjs';
import { openStore } from './store.mjs';

const now = () => '2026-12-16T01:00:00.000Z';

function fixture(t) {
  const db = openStore(':memory:', now());
  t.after(() => db.close());
  return new WholesaleService(db, now);
}

function place(service, selection) {
  const { lines } = service.quote('himalayan', selection);
  return service.checkout('himalayan', {
    lines: lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice }))
  }, 'inventory-audit').order;
}

test('inventory detail and movement responses reconcile product fields with open-order allocations', t => {
  const service = fixture(t);
  const productId = 'p0009';
  place(service, [{ productId, qty: 2 }]);
  const detail = inventoryDetail(service, productId);
  assert.deepEqual([detail.product.stock, detail.product.reserved, detail.product.availableStock], [3, 2, 1]);
  assert.deepEqual(detail.commitments.map(commitment => commitment.allocated), [2]);

  const lowered = service.adjustInventory(productId, { mode: 'count', expectedOnHand: 3, quantity: 1 }, 'count-shortage');
  assert.deepEqual([lowered.product.stock, lowered.product.reserved, lowered.product.availableStock], [1, 2, 0]);
  assert.equal(lowered.position.shortage, 1);
});

test('catalogue stock updates reject stale edits without undoing receipts or applying the rest of the batch', t => {
  const service = fixture(t);
  const productId = 'p0009';
  const originalPrice = service.product('p0001').price;
  service.adjustInventory(productId, { mode: 'receive', quantity: 4 }, 'supplier-receipt');

  assert.throws(() => service.patchProducts([
    { id: 'p0001', price: originalPrice + 100 },
    { id: productId, stock: 5, expectedOnHand: 3 }
  ]), { status: 409 });
  assert.equal(service.product('p0001').price, originalPrice);
  assert.equal(service.product(productId).stock, 7);
  assert.deepEqual(inventoryDetail(service, productId).movements.map(movement => movement.kind), ['receive']);

  const { products } = service.patchProducts([{ id: productId, stock: 5, expectedOnHand: 7 }]);
  assert.equal(products[0].stock, 5);
  assert.deepEqual(inventoryDetail(service, productId).movements.map(({ kind, change }) => [kind, change]), [['catalogue', -2], ['receive', 4]]);
});

test('catalogue updates validate product IDs before using them in SQLite', t => {
  const service = fixture(t);
  assert.throws(() => service.patchProducts([{ id: { id: 'p0009' }, stock: 4 }]), { status: 400 });
});

test('picking list follows numeric bin order and leaves unassigned products at the end', t => {
  const service = fixture(t);
  const locations = [['p0001', 'A10'], ['p0003', ''], ['p0009', 'A2']];
  const setLocation = service.db.prepare("UPDATE products SET data = json_set(data, '$.location', ?) WHERE id = ?");
  for (const [productId, location] of locations) setLocation.run(location, productId);
  service.refreshCatalogue();

  const order = place(service, locations.map(([productId]) => ({ productId, qty: 1 })));
  assert.deepEqual(service.picking(order.id).lines.map(line => line.location), ['A2', 'A10', '']);
});

test('picking distinguishes an invalid quantity from a shortage after the order was opened', t => {
  const service = fixture(t);
  const productId = 'p0009';
  const order = place(service, [{ productId, qty: 2 }]);
  assert.throws(() => service.updatePick(order.id, { productId, qty: 3 }), { status: 400 });

  service.adjustInventory(productId, { mode: 'count', expectedOnHand: 3, quantity: 1 }, 'picker-stock-changed');
  assert.throws(() => service.updatePick(order.id, { productId, qty: 2 }), { status: 409 });
  assert.deepEqual(service.sellerOrder(order.id).pickProgress, {});

  assert.equal(service.updatePick(order.id, { productId, qty: 1 }).order.pickProgress[productId], 1);
  assert.deepEqual(service.updatePick(order.id, { productId, qty: null }).order.pickProgress, {});
});

test('an order-item retry shares the same key across numeric order ID aliases', t => {
  const service = fixture(t);
  const order = place(service, [{ productId: 'p0001', qty: 1 }]);
  const { lines: [line] } = service.quote(order.customerId, [{ productId: 'p0009', qty: 1 }]);
  const item = { productId: line.productId, qty: line.qty, unitPrice: line.unitPrice };
  const first = service.addOrderItem(order.id, item, 'add-case');
  assert.deepEqual(service.addOrderItem(`0${order.id}`, item, 'add-case'), first);
  assert.throws(() => service.addOrderItem(`0${order.id}`, { ...item, productId: 'p0003' }, 'add-case'),
    { status: 409, message: 'This request key was already used with different data.' });
  assert.equal(service.reservations().get(item.productId), 1);
  assert.equal(service.order(order.id).lineCount, 2);
});

test('confirmation and collection retry aliases return the response saved by the first request', t => {
  const service = fixture(t);
  const lines = [{ productId: 'p0009', qty: 1 }];
  const order = place(service, lines);
  const alias = `0${order.id}`;
  const confirmed = service.confirm(alias, { lines }, 'confirm-case');
  const collected = service.markCollected(order.id, 'collection-case');
  service.saveCustomer({ email: 'updated@example.test' }, order.customerId);

  assert.deepEqual(service.confirm(order.id, { lines }, 'confirm-case'), confirmed);
  assert.deepEqual(service.markCollected(alias, 'collection-case'), collected);
  assert.equal(service.invoices(order.customerId).filter(invoice => invoice.orderId === order.id).length, 1);
});

test('confirmation rejects a stale order after another seller adds an item', t => {
  const service = fixture(t);
  const lines = [{ productId: 'p0001', qty: 1 }];
  const order = place(service, lines);
  const { lines: [line] } = service.quote(order.customerId, [{ productId: 'p0009', qty: 1 }]);
  const { productId, qty, unitPrice } = line;
  service.addOrderItem(order.id, { productId, qty, unitPrice }, 'seller-adds-an-item');

  assert.throws(() => service.confirm(order.id, { lines }, 'stale-confirm'), {
    status: 409, message: 'The items on this order changed. Review every line before confirming.'
  });
  assert.equal(service.order(order.id).status, 'submitted');
  assert.equal(service.order(order.id).invoiceId, null);
  assert.equal(service.confirm(order.id, { lines: [...lines, { productId, qty }] }, 'current-confirm').invoice.lines.length, 2);
});
