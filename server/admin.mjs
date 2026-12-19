import { day, serial, supplier } from './store.mjs';

const sydneyCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit'
});
const localDay = value => sydneyCalendar.format(new Date(value));
const shift = (value, amount) => day(value + 'T12:00:00.000Z', amount).slice(0, 10);
const quarterStart = date => {
  const month = Number(date.slice(5, 7));
  return date.slice(0, 5) + String(1 + 3 * Math.floor((month - 1) / 3)).padStart(2, '0') + '-01';
};
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);

export function accountingPeriod(now, from, to) {
  const today = localDay(now);
  const start = from ?? quarterStart(today);
  const end = to ?? today;
  if (!validDate(start) || !validDate(end) || start > end) return null;
  return { from: start, to: end, includes: at => {
    const date = localDay(at);
    return date >= start && date <= end;
  } };
}

export function accountingReport(invoices, period, now) {
  const issued = invoices.filter(invoice => period.includes(invoice.issuedAt))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.id - a.id);
  const credits = invoices.flatMap(invoice => invoice.credits).filter(credit => period.includes(credit.createdAt));
  const payments = invoices.flatMap(invoice => invoice.payments).filter(payment => period.includes(payment.createdAt));
  const lines = issued.flatMap(invoice => invoice.lines);
  const lastMonthEnd = shift(localDay(now).slice(0, 8) + '01', -1);
  const today = localDay(now);
  return {
    from: period.from, to: period.to, today, issuer: { name: supplier.name, abn: supplier.abn, mode: 'specimen' },
    previousMonth: { from: lastMonthEnd.slice(0, 8) + '01', to: lastMonthEnd },
    quarterStart: quarterStart(today),
    invoiceCount: issued.length, creditCount: credits.length, paymentCount: payments.length,
    taxableSales: sum(lines, line => line.taxable ? line.lineTotal : 0),
    gstFreeSales: sum(lines, line => line.taxable ? 0 : line.lineTotal),
    invoiceGst: sum(issued, invoice => invoice.gst), creditGst: sum(credits, credit => credit.gst),
    credits: sum(credits, credit => credit.total), payments: sum(payments, payment => payment.amount),
    invoices: issued.slice(0, 5).map(({ id, number, issuedAt, customerName, gst, total }) => ({ id, number, issuedAt, customerName, gst, total }))
  };
}

export function operationsOverview(service, now) {
  const { db } = service;
  const productStock = new Map(db.prepare('SELECT id, stock, active FROM products').all().map(row => [row.id, row]));
  const queue = new Map();
  const reserved = new Map();
  for (const line of db.prepare(`SELECT o.id, o.created_at AS createdAt, json_extract(o.data, '$.customerName') AS customerName,
    l.product_id AS productId, l.qty FROM orders o JOIN order_lines l ON l.order_id = o.id
    WHERE o.status = 'submitted' ORDER BY o.id, l.product_id`).all()) {
    if (!queue.has(line.id)) queue.set(line.id, {
      id: line.id, number: serial('ORD', line.id), customerName: line.customerName, createdAt: line.createdAt, cases: 0, missingCases: 0
    });
    const row = queue.get(line.id);
    const prior = reserved.get(line.productId) ?? 0;
    const available = Math.max(0, productStock.get(line.productId).stock - prior);
    row.cases += line.qty;
    row.missingCases += Math.max(0, line.qty - available);
    reserved.set(line.productId, prior + line.qty);
  }
  const orders = [...queue.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  const stockouts = [...productStock.values()].filter(product =>
    product.active && product.stock <= (reserved.get(product.id) ?? 0)).length;
  const invoices = service.invoices(undefined, now);
  const open = invoices.filter(invoice => invoice.balance > 0);
  const overdue = open.filter(invoice => invoice.overdue).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id - b.id);
  const today = localDay(now);
  const activity = new Map(Array.from({ length: 30 }, (_, index) => {
    const date = shift(today, index - 29);
    return [date, { date, billed: 0, received: 0 }];
  }));
  for (const invoice of invoices) {
    const date = activity.get(localDay(invoice.issuedAt));
    if (date) date.billed += invoice.total;
    for (const payment of invoice.payments) {
      const date = activity.get(localDay(payment.createdAt));
      if (date) date.received += payment.amount;
    }
  }
  return {
    today, generatedAt: now, orders: orders.slice(0, 5),
    readyForPickup: db.prepare(`SELECT COUNT(*) AS count FROM orders WHERE status = 'invoiced'
      AND json_extract(data, '$.fulfilledAt') IS NOT NULL AND json_extract(data, '$.collectedAt') IS NULL`).get().count,
    pending: { orders: orders.length, cases: sum(orders, order => order.cases), atRisk: orders.filter(order => order.missingCases > 0).length },
    receivables: {
      balance: sum(open, invoice => invoice.balance), overdue: sum(overdue, invoice => invoice.balance), openCount: open.length,
      overdueCount: overdue.length, invoices: overdue.slice(0, 4).map(({ id, number, customerName, dueAt, balance }) => ({ id, number, customerName, dueAt, balance }))
    },
    catalogue: { active: [...productStock.values()].filter(product => product.active).length, stockouts },
    activity: [...activity.values()]
  };
}
