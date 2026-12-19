import { rankProducts } from './search.mjs';
import { serial } from './store.mjs';

export const defaultReorderPoint = 5;

export function inventoryPosition(stock, reserved, reorderPoint) {
  const available = Math.max(0, stock - reserved);
  return { stock, reserved, available, shortage: Math.max(0, reserved - stock), reorderPoint,
    low: available > 0 && available <= reorderPoint };
}

export function inventoryList(service, { query, filter, page, limit }) {
  const rows = service.db.prepare(`SELECT p.id, p.stock, p.active, s.reorder_point AS reorderPoint
    FROM products p LEFT JOIN inventory_settings s ON s.product_id = p.id`).all();
  const commitments = service.reservations();
  const stock = new Map(rows.map(row => [row.id, {
    active: Boolean(row.active),
    ...inventoryPosition(row.stock, commitments.get(row.id) ?? 0, row.reorderPoint ?? defaultReorderPoint)
  }]));
  const summary = { active: 0, low: 0, out: 0, short: 0 };
  for (const position of stock.values()) {
    if (position.shortage) summary.short++;
    if (!position.active) continue;
    summary.active++;
    if (position.low) summary.low++;
    if (position.available === 0) summary.out++;
  }

  const bin = query ? service.metadata.filter(product => product.location?.toLowerCase() === query.toLowerCase()) : [];
  const catalogue = query
    ? [...new Map([...bin, ...rankProducts(service.index, query, '', true)].map(product => [product.id, product])).values()]
    : service.metadata;
  const matching = catalogue.filter(({ id }) => {
    const position = stock.get(id);
    if (filter === 'short') return position.shortage > 0;
    if (filter === 'low') return position.active && position.low;
    if (filter === 'out') return position.active && position.available === 0;
    return true;
  });
  if (!query && filter === 'low') matching.sort((a, b) => stock.get(a.id).available - stock.get(b.id).available);
  if (!query && filter === 'short') matching.sort((a, b) => stock.get(b.id).shortage - stock.get(a.id).shortage);
  const offset = (page - 1) * limit;
  const items = matching.slice(offset, offset + limit).map(({ id, name, sku, brand, pack, location, image }) =>
    ({ id, name, sku, brand, pack, location, image, ...stock.get(id) }));
  return { items, total: matching.length, summary, page, limit, defaultReorderPoint };
}

export function inventoryDetail(service, id) {
  const product = service.product(id);
  const settings = service.db.prepare('SELECT reorder_point AS reorderPoint FROM inventory_settings WHERE product_id = ?').get(id);
  const allocations = service.db.prepare(`SELECT o.id, o.created_at AS createdAt, json_extract(o.data, '$.customerName') AS customerName, l.qty
    FROM order_lines l JOIN orders o ON o.id = l.order_id
    WHERE l.product_id = ? AND o.status = 'submitted' ORDER BY o.id`).all(id);
  let reserved = 0;
  const commitments = allocations.map(order => {
    const supplied = Math.min(order.qty, Math.max(0, product.stock - reserved));
    reserved += order.qty;
    return { ...order, number: serial('ORD', order.id), allocated: supplied, shortage: order.qty - supplied };
  });
  const movements = service.db.prepare(`SELECT id, change, on_hand AS onHand, kind, note, order_id AS orderId, created_at AS createdAt
    FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 30`).all(id);
  const position = inventoryPosition(product.stock, reserved, settings?.reorderPoint ?? defaultReorderPoint);
  return { product: { ...product, reserved: position.reserved, availableStock: position.available }, position, commitments, movements };
}

export function recordStockMovement(db, { productId, change, onHand, kind, at, note = '', orderId = null }) {
  if (change === 0 && kind !== 'count') return;
  db.prepare(`INSERT INTO stock_movements (product_id, change, on_hand, kind, note, order_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(productId, change, onHand, kind, note, orderId, at);
}
