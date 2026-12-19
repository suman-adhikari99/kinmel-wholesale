import { DatabaseSync } from 'node:sqlite';
import { categories, makeCatalog } from './catalog.mjs';

const schema = `
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE COLLATE NOCASE, stock INTEGER NOT NULL CHECK(stock >= 0),
    price INTEGER NOT NULL CHECK(price >= 0), active INTEGER NOT NULL, taxable INTEGER NOT NULL, data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS categories (name TEXT PRIMARY KEY COLLATE NOCASE);
  CREATE TABLE IF NOT EXISTS inventory_settings (
    product_id TEXT PRIMARY KEY REFERENCES products(id), reorder_point INTEGER NOT NULL CHECK(reorder_point >= 0)
  );
  CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
    change INTEGER NOT NULL, on_hand INTEGER NOT NULL CHECK(on_hand >= 0), kind TEXT NOT NULL,
    note TEXT NOT NULL, order_id INTEGER REFERENCES orders(id), created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS stock_movements_product ON stock_movements(product_id, id DESC);
  CREATE TABLE IF NOT EXISTS product_images (
    product_id TEXT PRIMARY KEY REFERENCES products(id), data BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY, data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS prices (
    customer_id TEXT NOT NULL REFERENCES customers(id), product_id TEXT NOT NULL REFERENCES products(id),
    price INTEGER NOT NULL CHECK(price >= 0), PRIMARY KEY(customer_id, product_id)
  );
  CREATE TABLE IF NOT EXISTS drafts (
    customer_id TEXT PRIMARY KEY REFERENCES customers(id), data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lists (
    id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id TEXT NOT NULL REFERENCES customers(id), created_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('submitted','invoiced','closed')), data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS order_lines (
    order_id INTEGER NOT NULL REFERENCES orders(id), product_id TEXT NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty > 0), PRIMARY KEY(order_id, product_id)
  );
  CREATE INDEX IF NOT EXISTS order_lines_product ON order_lines(product_id, order_id);
  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
    customer_id TEXT NOT NULL REFERENCES customers(id), data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS push_devices (endpoint TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS order_alerts (
    order_id INTEGER NOT NULL, endpoint TEXT NOT NULL REFERENCES push_devices(endpoint) ON DELETE CASCADE,
    message TEXT NOT NULL, next_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (order_id, endpoint)
  );
  CREATE TABLE IF NOT EXISTS order_email_alerts (
    order_id INTEGER PRIMARY KEY REFERENCES orders(id), message TEXT NOT NULL,
    next_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS operations (
    scope TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, response TEXT NOT NULL, PRIMARY KEY(scope, key)
  );
`;

export const supplier = {
  name: 'Kinmel Bazaar Wholesale (demo)', abn: '00 000 000 000',
  address: 'Unit 4, 16 Muir Road, Chullora NSW 2190', email: 'accounts@kinmel.example'
};

export const demoAccounts = [
  { id: 'himalayan', name: 'Himalayan Grocers', email: 'orders@himalayan.example', abn: '00 000 000 001', terms: 14, discountBps: 250 },
  { id: 'annapurna', name: 'Annapurna Kitchen', email: 'accounts@annapurna.example', abn: '00 000 000 002', terms: 7, discountBps: 150 },
  { id: 'spice-mart', name: 'Western Spice Mart', email: 'buying@westernspice.example', abn: '00 000 000 003', terms: 30, discountBps: 350 }
];

export const day = (date, delta) => {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + delta);
  return next.toISOString();
};

const localCalendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
const dueDate = (issuedAt, terms) => day(localCalendar.format(new Date(issuedAt)) + 'T01:00:00.000Z', terms);

export const serial = (prefix, id) => `${prefix}-${String(id).padStart(4, '0')}`;
export const tax = (cents, taxable) => taxable ? Math.floor((cents + 5) / 10) : 0;

function historicalLine(product, qty, unitPrice, suppliedQty) {
  const lineTotal = unitPrice * qty;
  return {
    productId: product.id, name: product.name, brand: product.brand, sku: product.sku,
    pack: product.pack, qty, suppliedQty, unitPrice, taxable: product.taxable, lineTotal,
    gst: tax(lineTotal, product.taxable), image: product.image, location: product.location
  };
}

export function totals(lines) {
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const gst = lines.reduce((sum, line) => sum + line.gst, 0);
  return { subtotal, gst, total: subtotal + gst };
}

export function invoiceSnapshot(order, customer, lines, issuedAt) {
  return {
    orderNumber: order.number, customerName: customer.name, customerAbn: customer.abn,
    customerEmail: customer.email, terms: customer.terms, supplier, issuedAt,
    dueAt: dueDate(issuedAt, customer.terms), lines, ...totals(lines), payments: [], credits: [], reminders: []
  };
}

export function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function seed(db, now) {
  const catalogue = makeCatalog();
  const products = new Map(catalogue.map(product => [product.id, product]));
  const insertProduct = db.prepare('INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insertCustomer = db.prepare('INSERT INTO customers VALUES (?, ?)');
  const insertPrice = db.prepare('INSERT INTO prices VALUES (?, ?, ?)');
  const insertDraft = db.prepare('INSERT INTO drafts VALUES (?, ?)');
  const insertList = db.prepare('INSERT INTO lists VALUES (?, ?, ?)');
  const insertOrder = db.prepare('INSERT INTO orders (customer_id, created_at, status, data) VALUES (?, ?, ?, ?)');
  const insertOrderLine = db.prepare('INSERT INTO order_lines VALUES (?, ?, ?)');
  const insertInvoice = db.prepare('INSERT INTO invoices (order_id, customer_id, data) VALUES (?, ?, ?)');
  const draft = [{ productId: 'p0001', qty: 2 }, { productId: 'p0003', qty: 1 }, { productId: 'p0002', qty: 1 }];
  transaction(db, () => {
    if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n) return;
    for (const product of catalogue) insertProduct.run(product.id, product.sku, product.stock, product.price, +product.active, +product.taxable, JSON.stringify(product));
    for (const customer of demoAccounts) insertCustomer.run(customer.id, JSON.stringify(customer));
    insertPrice.run('himalayan', 'p0001', 7650);
    insertPrice.run('himalayan', 'p0004', 5590);
    insertDraft.run('himalayan', JSON.stringify({ lines: draft, updatedAt: now }));
    insertList.run('weekly-staples', 'himalayan', JSON.stringify({ name: 'Weekly staples', lines: draft, updatedAt: day(now, -5) }));
    const addOrder = (customer, status, offset, input, payment = 0) => {
      const createdAt = day(now, offset);
      const lines = input.map(([id, qty, price, supplied]) => historicalLine(products.get(id), qty, price, supplied));
      const snapshot = { customerName: customer.name, reference: '', lines, ...totals(lines) };
      const orderId = Number(insertOrder.run(customer.id, createdAt, status, JSON.stringify(snapshot)).lastInsertRowid);
      for (const line of lines) insertOrderLine.run(orderId, line.productId, line.qty);
      if (status === 'invoiced') {
        const invoiceLines = lines.filter(line => line.suppliedQty > 0).map(line => {
          const lineTotal = line.suppliedQty * line.unitPrice;
          return { ...line, qty: line.suppliedQty, lineTotal, gst: tax(lineTotal, line.taxable) };
        });
        const invoice = invoiceSnapshot({ number: serial('ORD', orderId) }, customer, invoiceLines, day(createdAt, 1));
        if (payment) invoice.payments.push({ id: 'payment-seed', amount: payment, reference: 'Bank transfer · demo', createdAt: day(createdAt, 3) });
        insertInvoice.run(orderId, customer.id, JSON.stringify(invoice));
      }
    };
    addOrder(demoAccounts[0], 'invoiced', -16, [
      ['p0001', 2, 7250, 2], ['p0006', 2, 3559, 2], ['p0009', 6, 4057, 6],
      ['p0010', 1, 2750, 1], ['p0004', 1, 5590, 1]
    ], 12000);
    addOrder(demoAccounts[0], 'invoiced', -24, [
      ['p0001', 3, 7650, 3], ['p0003', 3, 2301, 3], ['p0004', 2, 5590, 2], ['p0002', 1, 3130, 1]
    ], 44163);
    addOrder(demoAccounts[1], 'submitted', 0, [
      ['p0005', 2, 6245], ['p0007', 1, 4905], ['p0011', 3, 4127]
    ]);
    addOrder(demoAccounts[2], 'submitted', -1, [
      ['p0002', 2, 3098], ['p0004', 3, 5838], ['p0008', 1, 7402]
    ]);
    addOrder(demoAccounts[1], 'invoiced', -23, [
      ['p0008', 2, 7555, 2], ['p0011', 2, 4127, 2], ['p0010', 2, 2778, 2]
    ], 7000);
  });
}

export function openStore(path, now = new Date().toISOString()) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(schema);
  seed(db, now);
  const addCategory = db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)');
  for (const name of categories) addCategory.run(name);
  db.exec(`INSERT OR IGNORE INTO categories (name)
    SELECT DISTINCT json_extract(data, '$.category') FROM products WHERE json_type(data, '$.category') = 'text'`);
  return db;
}
