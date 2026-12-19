import { createHash, randomUUID } from 'node:crypto';
import { indexProducts, rankProducts } from './search.mjs';
import { pasteRows } from './quick-order.mjs';
import { decodeProductPhoto } from './product-photo.mjs';
import { defaultReorderPoint, inventoryDetail, recordStockMovement } from './inventory.mjs';
import { invoiceSnapshot, serial, tax, totals, transaction } from './store.mjs';

const MAX_PRICE = 100_000_000;
const MAX_CASES = 100_000;
const MAX_ORDER_LINES = 250;
const sydneyDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
const parse = row => JSON.parse(row.data);
const stringify = value => JSON.stringify(value);
const findById = (items, id) => items.find(item => item.id === id);

export class RequestError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function requireThat(condition, message, status = 400, details) {
  if (!condition) throw new RequestError(status, message, details);
}

function integer(value, min, max, label) {
  requireThat(Number.isSafeInteger(value) && value >= min && value <= max, `${label} must be a whole number from ${min} to ${max}.`);
  return value;
}

function string(value, max, label, optional = false) {
  requireThat((optional && value === undefined) || (typeof value === 'string' && value.trim().length <= max && (optional || value.trim())), `${label} is required and must be at most ${max} characters.`);
  return value?.trim() ?? '';
}

function list(value, label, limit = MAX_ORDER_LINES) {
  requireThat(Array.isArray(value) && value.length <= limit, `${label} must contain at most ${limit} entries.`);
  requireThat(value.every(entry => entry && typeof entry === 'object' && !Array.isArray(entry)), `${label} contains an invalid entry.`);
  return value;
}

function distinctIds(entries, key = 'productId') {
  requireThat(new Set(entries.map(entry => entry[key])).size === entries.length, 'A product appears more than once.');
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return stringify(value);
}

const percent = (amount, discountBps) => Math.floor((amount * (10_000 - discountBps) + 5_000) / 10_000);
const casePrice = (product, qty) => product.tiers.findLast(tier => qty >= tier.min)?.price ?? product.price;

export class WholesaleService {
  constructor(db, now = () => new Date().toISOString(), onOrderPlaced = () => {}) {
    this.db = db;
    this.now = now;
    this.onOrderPlaced = onOrderPlaced;
    this.refreshCatalogue();
  }

  refreshCatalogue() {
    const { db } = this;
    this.metadata = db.prepare('SELECT data FROM products ORDER BY id').all().map(parse);
    this.metadataById = new Map(this.metadata.map(product => [product.id, product]));
    this.metadataBySku = new Map(this.metadata.map(product => [product.sku.toUpperCase(), product]));
    this.index = indexProducts(this.metadata);
  }

  customer(id, withPrices = false) {
    const row = this.db.prepare('SELECT data FROM customers WHERE id = ?').get(id);
    requireThat(row, 'Customer account not found.', 404);
    const customer = parse(row);
    if (withPrices) {
      const prices = this.db.prepare('SELECT product_id AS productId, price FROM prices WHERE customer_id = ? ORDER BY product_id').all(id);
      customer.prices = prices.map(price => {
        const { name, brand, sku } = this.metadataById.get(price.productId);
        return { ...price, name, brand, sku };
      });
    }
    return customer;
  }

  customerPricing(id) {
    const customer = this.customer(id);
    const prices = this.db.prepare('SELECT product_id AS productId, price FROM prices WHERE customer_id = ?').all(id);
    return { customer, prices: new Map(prices.map(row => [row.productId, row.price])) };
  }

  reservations(beforeOrderId = undefined) {
    const sql = `SELECT l.product_id AS id, SUM(l.qty) AS qty FROM order_lines l
      JOIN orders o ON l.order_id = o.id WHERE o.status = 'submitted'${beforeOrderId === undefined ? '' : ' AND o.id < ?'} GROUP BY l.product_id`;
    const statement = this.db.prepare(sql);
    const rows = beforeOrderId === undefined ? statement.all() : statement.all(beforeOrderId);
    return new Map(rows.map(row => [row.id, row.qty]));
  }

  productInfo(row, pricing, reservations = new Map()) {
    const product = this.metadataById.get(row.id);
    const contract = pricing?.prices.get(row.id);
    const price = contract ?? (pricing ? percent(row.price, pricing.customer.discountBps) : row.price);
    const reserved = reservations.get(row.id) ?? 0;
    const availableStock = Math.max(0, row.stock - reserved);
    return {
      ...product, basePrice: row.price, price, active: Boolean(row.active), taxable: Boolean(row.taxable),
      stock: pricing ? availableStock : row.stock, availableStock, ...(pricing ? {} : { reserved }),
      personalized: price !== row.price,
      tiers: [{ min: 4, price: percent(price, 300) }, { min: 8, price: percent(price, 600) }]
    };
  }

  product(id, pricing = undefined, reservations = undefined) {
    const row = this.db.prepare('SELECT id, stock, price, active, taxable FROM products WHERE id = ?').get(id);
    requireThat(row, 'A product could not be found.', 404, { productId: id });
    return this.productInfo(row, pricing, reservations);
  }

  adjustInventory(id, body, key) {
    requireThat(key, 'An Idempotency-Key is required to save a stock adjustment.');
    return this.operation(`stock:${id}`, key, body, () => {
      const product = this.product(id);
      const { mode } = body;
      requireThat(['receive', 'count', 'remove'].includes(mode), 'Choose how to adjust stock.');
      const quantity = integer(body.quantity, mode === 'count' ? 0 : 1, MAX_CASES, 'Case quantity');
      const note = string(body.note, 180, 'Reason or reference', true);
      if (mode === 'remove') requireThat(note, 'Enter a reason for removing cases.');
      if (mode === 'count') {
        requireThat(integer(body.expectedOnHand, 0, MAX_CASES, 'Previous case count') === product.stock,
          'Stock changed. Review the current count before applying the stocktake.', 409);
      }
      const next = mode === 'count' ? quantity : product.stock + (mode === 'receive' ? quantity : -quantity);
      requireThat(next >= 0 && next <= MAX_CASES, 'The resulting on-hand count must be between 0 and 100,000 cases.');
      this.db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(next, id);
      recordStockMovement(this.db, { productId: id, change: next - product.stock, onHand: next, kind: mode, note, at: this.now() });
      return inventoryDetail(this, id);
    });
  }

  setReorderPoint(id, body) {
    this.product(id);
    const value = integer(body.reorderPoint, 0, MAX_CASES, 'Reorder point');
    if (value === defaultReorderPoint) this.db.prepare('DELETE FROM inventory_settings WHERE product_id = ?').run(id);
    else this.db.prepare(`INSERT INTO inventory_settings VALUES (?, ?) ON CONFLICT(product_id)
      DO UPDATE SET reorder_point = excluded.reorder_point`).run(id, value);
    return inventoryDetail(this, id);
  }

  categoryNames() {
    return this.db.prepare('SELECT name FROM categories ORDER BY rowid').all().map(row => row.name);
  }

  categoryDirectory(seller = false) {
    const counts = this.db.prepare(`SELECT json_extract(data, '$.category') AS name, COUNT(*) AS count
      FROM products ${seller ? '' : 'WHERE active = 1'} GROUP BY name`).all();
    const byName = new Map(counts.map(({ name, count }) => [name, count]));
    const categories = this.categoryNames().map(name => ({ name, count: byName.get(name) ?? 0 }));
    return { categories: seller ? categories : categories.filter(category => category.count > 0) };
  }

  createCategory(value) {
    const name = string(value, 64, 'Category name').replace(/\s+/g, ' ');
    const result = this.db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run(name);
    requireThat(result.changes, 'A category with that name already exists.', 409);
    return { category: { name, count: 0 } };
  }

  browse({ query = '', category = '', brand = '', inStock = false, outOfStock = false, page = 1, limit = 24, sort = '', customerId = 'himalayan', seller = false } = {}) {
    const pricing = seller ? undefined : this.customerPricing(customerId);
    const stock = this.reservations();
    const rows = this.db.prepare('SELECT id, stock, price, active, taxable FROM products').all();
    const rowById = new Map(rows.map(row => [row.id, row]));
    const categoryCounts = new Map();
    const brandCounts = new Map();
    const activeCategories = new Set();
    for (const product of this.metadata) if (seller || rowById.get(product.id).active) activeCategories.add(product.category);
    const matching = query.trim() ? rankProducts(this.index, query, '', true) : this.metadata;
    const ranked = matching.filter(product => {
      const row = rowById.get(product.id);
      if ((!seller && !row.active) || (inStock && (!row.active || row.stock <= (stock.get(product.id) ?? 0)))) return false;
      if (seller && outOfStock && (!row.active || row.stock > (stock.get(product.id) ?? 0))) return false;
      const categoryMatch = !category || category === product.category;
      const brandMatch = !brand || brand === product.brand;
      if (brandMatch) categoryCounts.set(product.category, (categoryCounts.get(product.category) ?? 0) + 1);
      if (categoryMatch) brandCounts.set(product.brand, (brandCounts.get(product.brand) ?? 0) + 1);
      return categoryMatch && brandMatch;
    });
    const expand = product => this.productInfo(rowById.get(product.id), pricing, stock);
    const comparators = {
      name: (a, b) => `${a.name} ${a.brand}`.localeCompare(`${b.name} ${b.brand}`),
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price
    };
    const comparator = Object.hasOwn(comparators, sort) ? comparators[sort] : undefined;
    const offset = (page - 1) * limit;
    const products = comparator ? ranked.map(expand).sort(comparator).slice(offset, offset + limit) : ranked.slice(offset, offset + limit).map(expand);
    const categories = this.categoryNames().filter(name => seller || activeCategories.has(name));
    const categoryMatches = categories.map(name => ({ name, count: categoryCounts.get(name) ?? 0 })).filter(entry => entry.count);
    const brands = [...brandCounts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
    const suggest = !seller && query.trim().length >= 2;
    const suggestions = suggest ? ranked.slice(0, 5).map(expand) : [];
    const suggestedCategories = suggest
      ? categories.filter(name => name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 2).map(name => ({ name }))
      : [];
    return { products, total: ranked.length, page, limit, categories, categoryMatches, brands, suggestions, suggestedCategories };
  }

  previewQuickOrder(customerId, { text, draft = [] }) {
    const input = string(text, 30_000, 'SKU list');
    const entries = pasteRows(input, MAX_ORDER_LINES, MAX_CASES);
    requireThat(entries, `Paste between 1 and ${MAX_ORDER_LINES} SKU lines.`);
    const pricing = this.customerPricing(customerId);
    const reservations = this.reservations();
    const lines = new Map(this.validateLines(draft).map(({ productId, qty }) => [productId, qty]));
    const rows = entries.map(entry => {
      if (entry.status) return entry;
      const item = this.metadataBySku.get(entry.sku);
      if (!item) return { ...entry, status: 'unknown' };
      const product = this.product(item.id, pricing, reservations);
      const existing = lines.get(item.id) ?? 0;
      const proposed = existing + entry.qty;
      const available = product.active ? product.stock : 0;
      const row = { ...entry, sku: product.sku, name: product.name, pack: product.pack, existing, proposed, available };
      if (!available) return { ...row, status: 'unavailable' };
      if (proposed > available) return { ...row, status: 'shortage' };
      if (!existing && lines.size === MAX_ORDER_LINES) return { ...row, status: 'limit' };
      lines.set(item.id, proposed);
      return { ...row, status: 'ready', unitPrice: casePrice(product, proposed) };
    });
    return { rows, lines: [...lines].map(([productId, qty]) => ({ productId, qty })) };
  }

  normaliseLines(lines) {
    return list(lines, 'Product lines').map(({ productId, qty, unitPrice }) => ({
      productId: string(productId, 50, 'Product ID'),
      qty: integer(qty, 1, MAX_CASES, 'Quantity'),
      ...(unitPrice === undefined ? {} : { unitPrice: integer(unitPrice, 0, MAX_PRICE, 'Unit price') })
    }));
  }

  validateLines(lines) {
    const normalised = this.normaliseLines(lines);
    distinctIds(normalised);
    for (const line of normalised) requireThat(this.metadataById.has(line.productId), 'A product could not be found.', 404, { productId: line.productId });
    return normalised;
  }

  quote(customerId, input) {
    const pricing = this.customerPricing(customerId);
    const reservations = this.reservations();
    const exceptions = [];
    const lines = this.validateLines(input).map(({ productId, qty, unitPrice: previousPrice }) => {
      const product = this.product(productId, pricing, reservations);
      const unitPrice = casePrice(product, qty);
      const available = product.active ? product.stock : 0;
      const exception = { productId, name: product.name, requested: qty, available, previousPrice, unitPrice };
      if (!available) exceptions.push({ type: 'unavailable', ...exception });
      else if (qty > available) exceptions.push({ type: 'quantity', ...exception });
      if (available && previousPrice !== undefined && unitPrice !== previousPrice) exceptions.push({ type: 'price', ...exception });
      const lineTotal = unitPrice * qty;
      return { ...product, productId, qty, unitPrice, lineTotal, available, gst: tax(lineTotal, product.taxable) };
    });
    return { lines, ...totals(lines), exceptions };
  }

  draft(customerId) {
    this.customer(customerId);
    const row = this.db.prepare('SELECT data FROM drafts WHERE customer_id = ?').get(customerId);
    return row ? parse(row) : { lines: [], updatedAt: null };
  }

  saveDraft(customerId, requested) {
    this.customer(customerId);
    const lines = this.validateLines(requested).map(({ productId, qty }) => ({ productId, qty }));
    const draft = { lines, updatedAt: this.now() };
    this.db.prepare('INSERT INTO drafts VALUES (?, ?) ON CONFLICT(customer_id) DO UPDATE SET data = excluded.data').run(customerId, stringify(draft));
    return { draft };
  }

  savedLists(customerId) {
    return this.db.prepare('SELECT id, data FROM lists WHERE customer_id = ? ORDER BY rowid DESC').all(customerId)
      .map(row => ({ id: row.id, ...parse(row) }));
  }

  saveList(customerId, body, id = randomUUID()) {
    this.customer(customerId);
    const existing = this.db.prepare('SELECT customer_id AS customerId FROM lists WHERE id = ?').get(id);
    requireThat(!existing || existing.customerId === customerId, 'Saved list not found.', 404);
    const name = string(body.name, 80, 'List name');
    const lines = this.validateLines(body.lines).map(({ productId, qty }) => ({ productId, qty }));
    requireThat(lines.length, 'Add a product before saving a list.');
    const entry = { name, lines, updatedAt: this.now() };
    this.db.prepare('INSERT INTO lists VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').run(id, customerId, stringify(entry));
    return { list: { id, ...entry } };
  }

  deleteList(customerId, id) {
    this.customer(customerId);
    const result = this.db.prepare('DELETE FROM lists WHERE customer_id = ? AND id = ?').run(customerId, id);
    requireThat(result.changes, 'Saved list not found.', 404);
    return { deleted: id };
  }

  checkout(customerId, body, key) {
    requireThat(key, 'An Idempotency-Key is required to submit an order.');
    return this.operation(`checkout:${customerId}`, key, body, () => {
      const orderQuote = this.quote(customerId, body.lines);
      requireThat(orderQuote.lines.length, 'Add at least one case to your draft.');
      requireThat(body.lines.every(line => line.unitPrice !== undefined), 'Review the latest quote before submitting.', 409);
      requireThat(!orderQuote.exceptions.length, 'Your draft has changes to review.', 409, orderQuote.exceptions);
      const customer = this.customer(customerId);
      const lines = orderQuote.lines.map(({ productId, name, brand, sku, pack, qty, unitPrice, taxable, lineTotal, gst, image, location }) => ({
        productId, name, brand, sku, pack, qty, unitPrice, taxable, lineTotal, gst, image, location
      }));
      const orderData = { customerName: customer.name, reference: string(body.reference, 80, 'Purchase reference', true), lines, ...totals(lines) };
      const orderId = Number(this.db.prepare('INSERT INTO orders (customer_id, created_at, status, data) VALUES (?, ?, ?, ?)')
        .run(customerId, this.now(), 'submitted', stringify(orderData)).lastInsertRowid);
      const insertLine = this.db.prepare('INSERT INTO order_lines VALUES (?, ?, ?)');
      for (const line of lines) insertLine.run(orderId, line.productId, line.qty);
      this.db.prepare('DELETE FROM drafts WHERE customer_id = ?').run(customerId);
      const order = this.order(orderId, customerId);
      this.onOrderPlaced(order);
      return { order };
    });
  }

  orderRow(row, { prior, stocks, includeProgress = false } = {}) {
    const { pickProgress, ...snapshot } = parse(row);
    const reserved = row.status === 'submitted' ? prior ?? this.reservations(row.id) : null;
    const lines = snapshot.lines.map(line => {
      const available = reserved ? Math.max(0, (stocks?.get(line.productId) ?? this.product(line.productId).stock) - (reserved.get(line.productId) ?? 0)) : null;
      return { ...line, suppliedQty: line.suppliedQty ?? null, available };
    });
    return {
      ...snapshot, lines, id: row.id, number: serial('ORD', row.id), customerId: row.customer_id,
      createdAt: row.created_at, status: row.status, invoiceId: row.invoice_id ?? null, lineCount: lines.length,
      unitCount: lines.reduce((sum, line) => sum + line.qty, 0),
      ...(includeProgress && row.status === 'submitted' ? {
        checkedCount: lines.filter(line => Object.hasOwn(pickProgress ?? {}, line.productId)
          && pickProgress[line.productId] <= Math.min(line.available, line.qty)).length
      } : {})
    };
  }

  order(id, customerId = undefined) {
    const row = this.db.prepare('SELECT o.*, i.id AS invoice_id FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.id = ?').get(Number(id));
    requireThat(row && (!customerId || row.customer_id === customerId), 'Order not found.', 404);
    return this.orderRow(row);
  }

  sellerOrder(id) {
    const order = this.order(id);
    const { pickProgress = {} } = parse(this.db.prepare('SELECT data FROM orders WHERE id = ?').get(order.id));
    const { name, email, phone } = this.customer(order.customerId);
    return { ...order, pickProgress, contact: { name, email, phone: phone ?? '' },
      invoiceIssuedAt: order.invoiceId ? order.fulfilledAt ?? this.invoice(order.invoiceId).issuedAt : null };
  }

  updatePick(id, body) {
    return transaction(this.db, () => {
      const order = this.sellerOrder(id);
      requireThat(order.status === 'submitted', 'This order has already been confirmed.', 409);
      const line = order.lines.find(entry => entry.productId === body.productId);
      requireThat(line, 'Select a line on this order.', 404);
      const progress = order.pickProgress;
      if (body.qty === null) {
        delete progress[line.productId];
      } else {
        const qty = integer(body.qty, 0, line.qty, 'Checked cases');
        requireThat(qty <= line.available, `${line.name} has only ${line.available} cases remaining for this order.`, 409);
        progress[line.productId] = qty;
      }
      const record = parse(this.db.prepare('SELECT data FROM orders WHERE id = ?').get(order.id));
      this.db.prepare('UPDATE orders SET data = ? WHERE id = ?').run(stringify({ ...record, pickProgress: progress }), order.id);
      return { order: this.sellerOrder(id) };
    });
  }

  addOrderItem(id, body, key) {
    const orderId = Number(id);
    return this.operation(`order-item:${orderId}`, key, body, () => {
      const order = this.order(orderId);
      requireThat(order.status === 'submitted', 'Items can only be added before invoicing.', 409);
      const productId = string(body.productId, 50, 'Product ID');
      requireThat(order.lines.length < MAX_ORDER_LINES, 'This order is at its line limit.');
      requireThat(!order.lines.some(line => line.productId === productId), 'This SKU is already on this order.', 409);
      const qty = integer(body.qty, 1, MAX_CASES, 'Case quantity');
      const quote = this.quote(order.customerId, [{ productId, qty, unitPrice: integer(body.unitPrice, 0, MAX_PRICE, 'Reviewed case price') }]);
      requireThat(!quote.exceptions.length, 'Price or availability changed. Review the item again.', 409);
      const [{ name, brand, sku, pack, unitPrice, taxable, lineTotal, gst, image, location }] = quote.lines;
      const record = parse(this.db.prepare('SELECT data FROM orders WHERE id = ?').get(order.id));
      const lines = [...record.lines, { productId, name, brand, sku, pack, qty, unitPrice, taxable, lineTotal, gst, image, location }];
      this.db.prepare('INSERT INTO order_lines (order_id, product_id, qty) VALUES (?, ?, ?)').run(order.id, productId, qty);
      this.db.prepare('UPDATE orders SET data = ? WHERE id = ?').run(stringify({ ...record, lines, ...totals(lines) }), order.id);
      return { order: this.sellerOrder(orderId) };
    });
  }

  markCollected(id, key) {
    const orderId = Number(id);
    return this.operation(`collection:${orderId}`, key, {}, () => {
      const order = this.order(orderId);
      requireThat(order.status === 'invoiced', 'Confirm the supplied cases before marking collection.', 409);
      if (!order.collectedAt) {
        const record = parse(this.db.prepare('SELECT data FROM orders WHERE id = ?').get(order.id));
        this.db.prepare('UPDATE orders SET data = ? WHERE id = ?').run(stringify({ ...record, collectedAt: this.now() }), order.id);
      }
      return { order: this.sellerOrder(orderId) };
    });
  }

  orders(customerId = undefined) {
    const sql = `SELECT o.*, i.id AS invoice_id FROM orders o LEFT JOIN invoices i ON i.order_id = o.id
      ${customerId ? 'WHERE o.customer_id = ?' : ''} ORDER BY o.created_at DESC, o.id DESC`;
    const statement = this.db.prepare(sql);
    if (customerId) return statement.all(customerId).map(row => this.orderRow(row));
    const rows = statement.all();
    const stocks = new Map(this.db.prepare('SELECT id, stock FROM products').all().map(row => [row.id, row.stock]));
    const prior = new Map();
    const queue = new Map();
    for (const row of [...rows].sort((a, b) => a.id - b.id)) {
      const order = this.orderRow(row, { prior, stocks, includeProgress: true });
      queue.set(row.id, order);
      if (row.status === 'submitted') {
        for (const { productId, qty } of order.lines) prior.set(productId, (prior.get(productId) ?? 0) + qty);
      }
    }
    return rows.map(row => queue.get(row.id));
  }

  reorder(customerId, id) {
    const order = this.order(id, customerId);
    const chosen = order.lines.map(line => ({ productId: line.productId, qty: line.suppliedQty ?? line.qty, unitPrice: line.unitPrice })).filter(line => line.qty > 0);
    const current = this.quote(customerId, chosen);
    const adjusted = current.lines.map(line => ({ productId: line.productId, qty: Math.min(line.qty, line.available) })).filter(line => line.qty > 0);
    const accepted = this.quote(customerId, adjusted);
    // Compare the price at accepted quantity, since capping a line can remove a volume tier.
    const previous = new Map(chosen.map(line => [line.productId, line.unitPrice]));
    const exceptions = current.exceptions.filter(exception => exception.type !== 'price');
    for (const line of accepted.lines) {
      const previousPrice = previous.get(line.productId);
      if (previousPrice !== line.unitPrice) {
        const requested = current.lines.find(item => item.productId === line.productId).qty;
        const { name, available, productId, unitPrice } = line;
        exceptions.push({ type: 'price', productId, name, requested, available, previousPrice, unitPrice });
      }
    }
    return { lines: accepted.lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })), exceptions };
  }

  buyer(customerId) {
    const pricing = this.customerPricing(customerId);
    const orders = this.orders(customerId);
    const counts = new Map();
    for (const order of orders) {
      for (const line of order.lines) {
        const qty = line.suppliedQty ?? line.qty;
        if (qty > 0) counts.set(line.productId, (counts.get(line.productId) ?? 0) + qty);
      }
    }
    const reservations = this.reservations();
    const frequent = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12)
      .map(([id]) => this.product(id, pricing, reservations)).filter(product => product.active);
    return {
      customer: pricing.customer, draft: this.draft(customerId), lists: this.savedLists(customerId),
      orders, invoices: this.invoices(customerId), frequent
    };
  }

  picking(id) {
    const order = this.order(id);
    const bins = new Intl.Collator('en-AU', { numeric: true });
    const lines = [...order.lines].sort((a, b) => {
      const assignedFirst = Number(!a.location) - Number(!b.location);
      return assignedFirst || bins.compare(a.location ?? '', b.location ?? '') || a.sku.localeCompare(b.sku);
    });
    return { order, lines };
  }

  confirm(id, body, key) {
    const orderId = Number(id);
    return this.operation(`confirm:${orderId}`, key, body, () => {
      const order = this.order(orderId);
      const confirmed = list(body.lines, 'Supplied lines').map(line => ({
        productId: string(line.productId, 50, 'Product ID'),
        qty: integer(line.qty, 0, MAX_CASES, 'Supplied quantity')
      }));
      distinctIds(confirmed);
      const byId = new Map(confirmed.map(line => [line.productId, line.qty]));
      requireThat(byId.size === order.lines.length && order.lines.every(line => byId.has(line.productId)),
        'The items on this order changed. Review every line before confirming.', 409);
      if (order.status !== 'submitted') {
        requireThat(order.lines.every(line => byId.get(line.productId) === line.suppliedQty), 'An order has already been confirmed with different quantities.', 409);
        return { order, invoice: order.invoiceId === null ? null : this.invoice(order.invoiceId) };
      }
      const lines = order.lines.map(({ available, ...line }) => {
        const suppliedQty = byId.get(line.productId);
        requireThat(suppliedQty <= line.qty, `Review the supplied quantity for ${line.name}.`);
        requireThat(suppliedQty <= available, `${line.name} has only ${available} cases remaining for this order.`, 409);
        return { ...line, suppliedQty };
      });
      const fulfilledAt = this.now();
      const decrement = this.db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ? RETURNING stock');
      for (const line of lines) {
        if (!line.suppliedQty) continue;
        const changed = decrement.get(line.suppliedQty, line.productId, line.suppliedQty);
        requireThat(changed, 'Stock changed while confirming the order.', 409);
        recordStockMovement(this.db, { productId: line.productId, change: -line.suppliedQty, onHand: changed.stock,
          kind: 'picked', orderId: order.id, at: fulfilledAt });
      }
      const supplied = lines.filter(line => line.suppliedQty > 0).map(line => {
        const lineTotal = line.unitPrice * line.suppliedQty;
        return { ...line, qty: line.suppliedQty, lineTotal, gst: tax(lineTotal, line.taxable) };
      });
      const snapshot = parse(this.db.prepare('SELECT data FROM orders WHERE id = ?').get(order.id));
      this.db.prepare('UPDATE orders SET status = ?, data = ? WHERE id = ?').run(supplied.length ? 'invoiced' : 'closed', stringify({ ...snapshot, lines, fulfilledAt }), order.id);
      if (!supplied.length) return { order: this.order(orderId), invoice: null };
      const customer = this.customer(order.customerId);
      const record = invoiceSnapshot(order, customer, supplied, fulfilledAt);
      const invoiceId = Number(this.db.prepare('INSERT INTO invoices (order_id, customer_id, data) VALUES (?, ?, ?)')
        .run(order.id, order.customerId, stringify(record)).lastInsertRowid);
      return { order: this.order(orderId), invoice: this.invoice(invoiceId) };
    });
  }

  createProduct(body, key) {
    const { photo, ...fields } = body;
    const photoBytes = decodeProductPhoto(photo);
    requireThat(photoBytes, 'Add a valid product photo before saving.');
    const photoHash = createHash('sha256').update(photoBytes).digest('hex');
    const result = this.operation('product:create', key, { ...fields, photoHash }, () => {
      const sku = string(body.sku, 40, 'SKU').toUpperCase();
      requireThat(/^[A-Z0-9][A-Z0-9._-]*$/.test(sku), 'Use letters, numbers, dots, dashes or underscores in the SKU.');
      requireThat(!this.db.prepare('SELECT id FROM products WHERE sku = ?').get(sku), 'This SKU already exists.', 409);
      const category = this.db.prepare('SELECT name FROM categories WHERE name = ?').get(string(body.category, 64, 'Category'))?.name;
      requireThat(category, 'Select an existing category.');
      requireThat(typeof body.taxable === 'boolean' && typeof body.active === 'boolean', 'Review GST and catalogue visibility.');
      const id = randomUUID();
      const size = string(body.size, 45, 'Unit size');
      const units = integer(body.units, 1, 10_000, 'Units per case');
      const price = integer(body.price, 0, MAX_PRICE, 'Case price');
      const stock = integer(body.stock, 0, MAX_CASES, 'Opening stock');
      const aliases = string(body.aliases, 160, 'Alternative names', true).split(',').map(alias => alias.trim()).filter(Boolean);
      const product = {
        id, sku, name: string(body.name, 100, 'Product name'), brand: string(body.brand, 70, 'Brand'),
        category, size, units, pack: `${units} × ${size}`, price, stock, active: body.active, taxable: body.taxable,
        image: `/api/product-images/${id}`, aliases, location: string(body.location, 32, 'Picking location', true)
      };
      this.db.prepare('INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, sku, stock, price, +product.active, +product.taxable, stringify(product));
      this.db.prepare('INSERT INTO product_images (product_id, data) VALUES (?, ?)').run(id, photoBytes);
      recordStockMovement(this.db, { productId: id, change: stock, onHand: stock, kind: 'opening', at: this.now() });
      return { product };
    });
    if (!this.metadataById.has(result.product.id)) this.refreshCatalogue();
    return result;
  }

  productPhoto(id, seller) {
    const row = this.db.prepare(`SELECT i.data FROM product_images i JOIN products p ON p.id = i.product_id
      WHERE p.id = ? AND (p.active = 1 OR ? = 1)`).get(id, Number(seller));
    requireThat(row, 'Product photo not found.', 404);
    return row.data;
  }

  patchProducts(updates) {
    const { ids, categoryChanged } = transaction(this.db, () => {
      const patch = this.db.prepare('UPDATE products SET stock = ?, price = ?, active = ?, taxable = ?, data = ? WHERE id = ?');
      const find = this.db.prepare('SELECT id FROM products WHERE sku = ?');
      const findCategory = this.db.prepare('SELECT name FROM categories WHERE name = ?');
      const resolved = list(updates, 'Product updates', 5500).map(entry => {
        const providedId = entry.id == null ? undefined : string(entry.id, 50, 'Product ID');
        const id = providedId ?? (typeof entry.sku === 'string' ? find.get(entry.sku.trim())?.id : undefined);
        requireThat(id, 'A product ID or recognised SKU is required.');
        return { ...entry, id };
      });
      requireThat(resolved.length, 'Provide at least one product update.');
      distinctIds(resolved, 'id');
      let categoryChanged = false;
      for (const update of resolved) {
        const product = this.product(update.id);
        if (update.stock !== undefined && update.expectedOnHand !== undefined) {
          requireThat(integer(update.expectedOnHand, 0, MAX_CASES, 'Previous case count') === product.stock,
            'Stock changed. Review the current count before updating on-hand stock.', 409);
        }
        const stock = update.stock === undefined ? product.stock : integer(update.stock, 0, MAX_CASES, 'On-hand stock');
        const price = update.price === undefined ? product.price : integer(update.price, 0, MAX_PRICE, 'Price in cents');
        const active = update.active ?? product.active;
        const taxable = update.taxable ?? product.taxable;
        requireThat(typeof active === 'boolean' && typeof taxable === 'boolean', 'Active and taxable must be true or false.');
        const metadata = this.metadataById.get(product.id);
        const category = update.category === undefined ? metadata.category : findCategory.get(string(update.category, 64, 'Category'))?.name;
        requireThat(category, 'Select an existing category.');
        if (category !== metadata.category) categoryChanged = true;
        patch.run(stock, price, +active, +taxable, stringify({ ...metadata, category }), product.id);
        recordStockMovement(this.db, { productId: product.id, change: stock - product.stock, onHand: stock, kind: 'catalogue', at: this.now() });
      }
      return { ids: resolved.map(entry => entry.id), categoryChanged };
    });
    if (categoryChanged) this.refreshCatalogue();
    const reservations = this.reservations();
    return { products: ids.map(id => this.product(id, undefined, reservations)) };
  }

  customers() {
    return this.db.prepare('SELECT id FROM customers ORDER BY rowid').all().map(row => this.customer(row.id, true));
  }

  saveCustomer(body, id) {
    const existing = id ? this.customer(id) : { id: randomUUID(), terms: 14, discountBps: 0, abn: '', email: '' };
    const customer = {
      id: existing.id,
      name: string(body.name ?? existing.name, 100, 'Business name'),
      email: string(body.email ?? existing.email, 160, 'Email', true),
      phone: string(body.phone ?? existing.phone, 30, 'Pickup phone', true),
      abn: string(body.abn ?? existing.abn, 20, 'ABN', true),
      terms: integer(body.terms ?? existing.terms, 0, 365, 'Payment terms'),
      discountBps: integer(body.discountBps ?? existing.discountBps, 0, 5000, 'Discount')
    };
    requireThat(!customer.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email), 'Enter a valid accounts email.');
    requireThat(!customer.phone || (/^\+?[\d() -]+$/.test(customer.phone) && /^\d{7,15}$/.test(customer.phone.replace(/\D/g, ''))), 'Enter a valid pickup phone number.');
    requireThat(!customer.abn || /^\d{11}$/.test(customer.abn.replaceAll(' ', '')), 'An ABN has 11 digits.');
    this.db.prepare('INSERT INTO customers VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').run(customer.id, stringify(customer));
    return { customer: this.customer(customer.id, true) };
  }

  savePrices(id, input) {
    this.customer(id);
    return transaction(this.db, () => {
      const prices = list(input, 'Contract prices', 5500);
      distinctIds(prices);
      const remove = this.db.prepare('DELETE FROM prices WHERE customer_id = ? AND product_id = ?');
      const upsert = this.db.prepare('INSERT INTO prices VALUES (?, ?, ?) ON CONFLICT(customer_id, product_id) DO UPDATE SET price = excluded.price');
      for (const { productId, price } of prices) {
        this.product(productId);
        if (price === null) remove.run(id, productId);
        else upsert.run(id, productId, integer(price, 0, MAX_PRICE, 'Contract price in cents'));
      }
      return { customer: this.customer(id, true) };
    });
  }

  invoiceRow(row, now = this.now()) {
    const invoice = parse(row);
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const credited = invoice.credits.reduce((sum, credit) => sum + credit.total, 0);
    const remaining = invoice.total - paid - credited;
    const balance = Math.max(0, remaining);
    return {
      ...invoice, id: row.id, number: serial('INV', row.id), orderId: row.order_id, customerId: row.customer_id,
      paid, credited, balance, creditBalance: Math.max(0, -remaining),
      status: balance === 0 ? (credited > 0 && paid === 0 ? 'credited' : 'paid') : paid > 0 ? 'partially_paid' : 'unpaid',
      overdue: balance > 0 && sydneyDate.format(new Date(invoice.dueAt)) < sydneyDate.format(new Date(now))
    };
  }

  invoice(id, customerId = undefined) {
    const row = this.db.prepare('SELECT * FROM invoices WHERE id = ?').get(Number(id));
    requireThat(row && (!customerId || row.customer_id === customerId), 'Invoice not found.', 404);
    return this.invoiceRow(row);
  }

  invoices(customerId = undefined, now = this.now()) {
    const statement = this.db.prepare(customerId ? 'SELECT * FROM invoices WHERE customer_id = ? ORDER BY id DESC' : 'SELECT * FROM invoices ORDER BY id DESC');
    return (customerId ? statement.all(customerId) : statement.all()).map(row => this.invoiceRow(row, now));
  }

  updateInvoice(id, update) {
    const row = this.db.prepare('SELECT * FROM invoices WHERE id = ?').get(Number(id));
    requireThat(row, 'Invoice not found.', 404);
    const invoice = parse(row);
    update(invoice, this.invoiceRow(row));
    this.db.prepare('UPDATE invoices SET data = ? WHERE id = ?').run(stringify(invoice), Number(id));
    return { invoice: this.invoice(id) };
  }

  payment(id, body, key) {
    const invoiceId = Number(id);
    return this.operation(`payment:${invoiceId}`, key, body, () => this.updateInvoice(invoiceId, (record, invoice) => {
      const amount = integer(body.amount, 1, Number.MAX_SAFE_INTEGER, 'Payment in cents');
      const reference = string(body.reference, 120, 'Payment reference');
      requireThat(!invoice.payments.some(payment => payment.reference.toLowerCase() === reference.toLowerCase()), 'That payment reference is already recorded for this invoice.', 409);
      requireThat(amount <= invoice.balance, 'Payment exceeds the outstanding balance.', 409);
      record.payments.push({ id: randomUUID(), amount, reference, createdAt: this.now() });
    }));
  }

  credit(id, body, key) {
    const invoiceId = Number(id);
    return this.operation(`credit:${invoiceId}`, key, body, () => this.updateInvoice(invoiceId, (record, invoice) => {
      const productId = string(body.productId, 50, 'Product ID');
      const line = invoice.lines.find(entry => entry.productId === productId);
      requireThat(line, 'Choose an invoice line to credit.');
      const qty = integer(body.qty, 1, line.qty, 'Credit quantity');
      const reason = string(body.reason, 200, 'Reason');
      const previous = invoice.credits.filter(entry => entry.productId === productId).reduce((sum, entry) => sum + entry.qty, 0);
      requireThat(qty + previous <= line.qty, 'Credit quantity exceeds the uncredited invoice quantity.', 409);
      const subtotal = line.unitPrice * qty;
      const gst = tax(line.unitPrice * (line.qty - previous), line.taxable) - tax(line.unitPrice * (line.qty - previous - qty), line.taxable);
      record.credits.push({
        id: randomUUID(), number: `${serial('CN', invoiceId)}-${record.credits.length + 1}`,
        productId, name: line.name, qty, reason, subtotal, gst, total: subtotal + gst, createdAt: this.now()
      });
    }));
  }

  reminder(id, body, key) {
    const invoiceId = Number(id);
    return this.operation(`reminder:${invoiceId}`, key, body, () => this.updateInvoice(invoiceId, (record, invoice) => {
      requireThat(invoice.balance > 0, 'There is no outstanding balance for this invoice.', 409);
      const email = this.customer(invoice.customerId).email || invoice.customerEmail;
      requireThat(email, 'Add an accounts email before queuing a reminder.', 409);
      const createdAt = this.now();
      const today = sydneyDate.format(new Date(createdAt));
      if (record.reminders.some(entry => sydneyDate.format(new Date(entry.createdAt)) === today)) return;
      record.reminders.push({ id: randomUUID(), createdAt, email, status: 'queued', dueAt: invoice.dueAt, balance: invoice.balance });
    }));
  }

  creditNote(invoiceId, creditId, customerId) {
    const invoice = this.invoice(invoiceId, customerId);
    const credit = findById(invoice.credits, creditId);
    requireThat(credit, 'Credit note not found.', 404);
    return { invoice, credit };
  }

  operation(scope, key, body, run) {
    requireThat(!key || (typeof key === 'string' && key.length <= 200), 'Invalid idempotency key.');
    return transaction(this.db, () => {
      if (!key) return run();
      const fingerprint = canonical(body);
      const existing = this.db.prepare('SELECT body, response FROM operations WHERE scope = ? AND key = ?').get(scope, key);
      if (existing) {
        requireThat(existing.body === fingerprint, 'This request key was already used with different data.', 409);
        return JSON.parse(existing.response);
      }
      const result = run();
      this.db.prepare('INSERT INTO operations VALUES (?, ?, ?, ?)').run(scope, key, fingerprint, stringify(result));
      return result;
    });
  }
}
