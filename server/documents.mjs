import { readFileSync } from 'node:fs';
import { supplier } from './store.mjs';

const aud = cents => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
const date = value => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', dateStyle: 'medium' }).format(new Date(value));
const displayText = value => String(value ?? '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/×/g, 'x').replace(/[–—]/g, '-').replace(/\s/g, ' ').normalize('NFKD').replace(/\p{Mark}/gu, '').replace(/[^\x20-\x7E]/g, '?');
const ink = '.12 .17 .20';
const muted = '.36 .42 .44';
const accent = '.043 .294 .561';
const border = '.847 .894 .937';
const logo = readFileSync(new URL('../public/kinmel-logo.jpg', import.meta.url)).toString('hex') + '>';

// Standard Type 1 Helvetica advance widths for printable ASCII, from space through tilde.
const regularWidths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
];
const boldWidths = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584
];

function textWidth(text, size, bold) {
  const widths = bold ? boldWidths : regularWidths;
  let units = 0;
  for (const letter of text) units += widths[letter.charCodeAt(0) - 32];
  return units * size / 1000;
}

function wrapped(value, width, size = 10, bold = false) {
  const rows = [];
  let row = '';
  for (const word of displayText(value).trim().split(/ +/)) {
    const next = row ? row + ' ' + word : word;
    if (textWidth(next, size, bold) <= width) {
      row = next;
      continue;
    }
    if (row) rows.push(row);
    row = '';
    for (const letter of word) {
      if (textWidth(row + letter, size, bold) > width) {
        rows.push(row);
        row = '';
      }
      row += letter;
    }
  }
  if (row) rows.push(row);
  return rows;
}

function page() {
  const commands = [];
  return {
    text(x, y, message, { size = 10, color = ink, bold = false } = {}) {
      const escaped = displayText(message).replace(/([\\()])/g, '\\$1');
      commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${escaped}) Tj ET`);
    },
    rightText(x, y, message, width, { size = 10, color = ink, bold = false } = {}) {
      const text = displayText(message);
      const measured = textWidth(text, size, bold);
      const fittedSize = measured > width ? Math.floor(size * width / measured * 100) / 100 : size;
      this.text((x - textWidth(text, fittedSize, bold)).toFixed(2), y, text, { size: fittedSize, color, bold });
    },
    line(x, y, right = 553, color = border) {
      commands.push(`${color} RG .6 w ${x} ${y} m ${right} ${y} l S`);
    },
    logo(x, y, size) {
      commands.push(`q ${size} 0 0 ${size} ${x} ${y} cm /Logo Do Q`);
    },
    stream() { return commands.join('\n'); }
  };
}

function buildPdf(pages) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${6 + index * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Type /XObject /Subtype /Image /Width 633 /Height 633 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${logo.length} >>\nstream\n${logo}\nendstream`
  ];
  for (const [index, sheet] of pages.entries()) {
    const id = 6 + index * 2;
    sheet.text(499, 37, `${index + 1} of ${pages.length}`, { size: 8, color: muted });
    const stream = sheet.stream();
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R >> >> /Contents ${id + 1} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  let file = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(file));
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(file);
  file += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const position of offsets.slice(1)) file += `${String(position).padStart(10, '0')} 00000 n \n`;
  file += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(file);
}

function frame(invoice, title, number) {
  const sheet = page();
  // Present the renamed demo issuer without rewriting historical invoice snapshots.
  const issuer = invoice.supplier.abn === supplier.abn && invoice.supplier.email === 'accounts@mandi.example'
    ? supplier : invoice.supplier;
  sheet.logo(42, 756, 46);
  sheet.text(100, 785, 'KINMEL BAZAAR WHOLESALE', { bold: true, size: 13 });
  sheet.text(100, 767, issuer.name, { size: 10, color: muted });
  sheet.text(42, 744, `ABN ${issuer.abn} (specimen)`, { size: 10, color: muted });
  sheet.text(42, 729, issuer.address, { size: 10, color: muted });
  sheet.text(42, 714, issuer.email, { size: 10, color: muted });
  sheet.text(338, 783, title, { bold: true, size: 22 });
  sheet.text(338, 760, number, { bold: true, size: 13, color: accent });
  sheet.line(42, 701);
  sheet.text(42, 679, 'BILL TO', { bold: true, color: muted, size: 9 });
  let y = 661;
  for (const name of wrapped(invoice.customerName, 280, 11, true)) {
    sheet.text(42, y, name, { bold: true, size: 11 });
    y -= 12;
  }
  if (invoice.customerAbn) {
    sheet.text(42, y - 4, `ABN ${invoice.customerAbn}`, { color: muted });
    y -= 16;
  }
  let emailY = Math.min(629, y - 4);
  for (const email of wrapped(invoice.customerEmail, 511, 9)) {
    sheet.text(42, emailY, email, { color: muted, size: 9 });
    emailY -= 11;
  }
  sheet.line(42, 54);
  sheet.text(42, 37, 'Prototype specimen. Business and tax identifiers are demonstration data.', { size: 8, color: muted });
  return { sheet, contentTop: Math.min(606, emailY - 14) };
}

function headings(sheet, y) {
  sheet.text(42, y, 'PRODUCT / CASE', { bold: true, size: 8, color: muted });
  sheet.rightText(318, y, 'CASES', 31, { bold: true, size: 8, color: muted });
  sheet.rightText(397, y, 'EX GST / CASE', 72, { bold: true, size: 8, color: muted });
  sheet.rightText(472, y, 'GST', 67, { bold: true, size: 8, color: muted });
  sheet.rightText(553, y, 'EX GST TOTAL', 73, { bold: true, size: 8, color: muted });
  sheet.line(42, y - 9);
}

export function invoicePdf(invoice) {
  const pages = [];
  function itemPage() {
    const { sheet, contentTop } = frame(invoice, 'Tax invoice', invoice.number);
    sheet.text(338, 679, `Issued ${date(invoice.issuedAt)}`, { bold: true });
    sheet.text(338, 661, `Payment due ${date(invoice.dueAt)}  /  ${invoice.terms} days`);
    sheet.text(338, 645, `Order ${invoice.orderNumber}  /  AUD`, { color: muted });
    headings(sheet, contentTop);
    pages.push(sheet);
    return { sheet, y: contentTop - 31 };
  }
  let { sheet, y } = itemPage();
  for (const line of invoice.lines) {
    const name = wrapped([line.brand, line.name].filter(Boolean).join(' '), 232, 10, true);
    const details = wrapped(`${line.sku} / ${line.pack}`, 232, 8);
    const height = Math.max(30, 12 * (name.length + details.length) + 6);
    if (y - height < 174) ({ sheet, y } = itemPage());
    let labelY = y;
    for (const title of name) {
      sheet.text(42, labelY, title, { bold: true });
      labelY -= 12;
    }
    for (const detail of details) {
      sheet.text(42, labelY, detail, { size: 8, color: muted });
      labelY -= 12;
    }
    sheet.rightText(318, y, line.qty, 32);
    sheet.rightText(397, y, aud(line.unitPrice), 71);
    sheet.rightText(472, y, line.taxable ? aud(line.gst) : 'GST-free', 67, { size: 9 });
    sheet.rightText(553, y, aud(line.lineTotal), 73);
    sheet.line(42, y - height + 13);
    y -= height;
  }
  const items = [
    ['Subtotal (ex GST)', aud(invoice.subtotal)], ['GST', aud(invoice.gst)], ['Invoice total (inc GST)', aud(invoice.total)],
    ['Less payments', aud(invoice.paid)], ['Less credit notes', aud(invoice.credited)], ['Outstanding balance', aud(invoice.balance)]
  ];
  if (invoice.creditBalance) items.push(['Credit balance', aud(invoice.creditBalance)]);
  const summaryTop = Math.max(173, y - 5);
  for (const [row, [label, amount]] of items.entries()) {
    const emphasized = row === 2 || row >= 5;
    const rowY = summaryTop - row * 16;
    sheet.text(335, rowY, label, { bold: emphasized, color: emphasized ? ink : muted });
    sheet.rightText(553, rowY, amount, 99, { bold: emphasized });
  }
  return buildPdf(pages);
}

export function creditPdf(invoice, credit) {
  const { sheet, contentTop } = frame(invoice, 'Adjustment note', credit.number);
  sheet.text(338, 679, `Issued ${date(credit.createdAt)}`, { bold: true });
  sheet.text(338, 661, `Original tax invoice ${invoice.number}`);
  sheet.text(338, 645, `Original invoice date ${date(invoice.issuedAt)}`, { color: muted });
  sheet.text(42, contentTop - 15, 'CREDIT NOTE  /  AUD', { bold: true, color: accent });
  let y = contentTop - 39;
  for (const description of wrapped(`${credit.qty} case${credit.qty === 1 ? '' : 's'} of ${credit.name}`, 511)) {
    sheet.text(42, y, description);
    y -= 14;
  }
  const original = invoice.lines.find(line => line.productId === credit.productId);
  if (original) {
    for (const detail of wrapped(`${original.sku} / ${original.pack}`, 511, 9)) {
      sheet.text(42, y, detail, { size: 9, color: muted });
      y -= 12;
    }
  }
  y -= 7;
  for (const reason of wrapped(`Reason: ${credit.reason}`, 511)) {
    sheet.text(42, y, reason, { color: muted });
    y -= 14;
  }
  sheet.line(42, y - 10);
  const amounts = [['Reduction in value (ex GST)', credit.subtotal], ['Reduction in GST', credit.gst], ['Credit applied (inc GST)', credit.total]];
  for (const [row, [label, cents]] of amounts.entries()) {
    const rowY = y - 35 - row * 23;
    const bold = row === amounts.length - 1;
    sheet.text(42, rowY, label, { bold });
    sheet.rightText(553, rowY, aud(cents), 99, { bold });
  }
  return buildPdf([sheet]);
}

function csvCell(value) {
  if (typeof value === 'number') return String(value);
  const string = String(value ?? '');
  const safe = /^[=+\-@\t\r\n]/.test(string) ? "'" + string : string;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function accountingCsv(invoices, includes = () => true) {
  const rows = [['Record type', 'Document number', 'Invoice number', 'Customer', 'Date', 'Due date', 'Net (AUD)', 'GST (AUD)', 'Gross (AUD)', 'Outstanding (AUD)', 'Reference']];
  const amount = cents => cents / 100;
  for (const invoice of invoices) {
    if (includes(invoice.issuedAt)) rows.push(['Invoice', invoice.number, invoice.number, invoice.customerName, date(invoice.issuedAt), date(invoice.dueAt), amount(invoice.subtotal), amount(invoice.gst), amount(invoice.total), amount(invoice.balance), invoice.orderNumber]);
    for (const line of invoice.payments) {
      const number = line.id === 'payment-seed' ? `${invoice.number}-PAY-1` : line.id;
      if (includes(line.createdAt)) rows.push(['Payment', number, invoice.number, invoice.customerName, date(line.createdAt), '', '', '', amount(line.amount), '', line.reference]);
    }
    for (const credit of invoice.credits) {
      if (includes(credit.createdAt)) rows.push(['Credit note', credit.number, invoice.number, invoice.customerName, date(credit.createdAt), '', amount(-credit.subtotal), amount(-credit.gst), amount(-credit.total), '', credit.reason]);
    }
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
