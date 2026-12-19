const skuHeader = /^sku[\s,]+(?:qty|quantity|cases)$/i;
const delimited = /^(?:"([^"]+)"|([^",\t]+))\s*[,\t]\s*(?:"([^"]+)"|([^",\t]+))$/;

export function pasteRows(text, maxRows, maxCases) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
    .map((value, index) => ({ value: value.trim(), row: index + 1 }))
    .filter(({ value }) => value);
  const first = lines[0]?.value.replaceAll('"', '');
  if (first && skuHeader.test(first)) lines.shift();
  if (!lines.length || lines.length > maxRows) return null;
  const entries = [];
  const bySku = new Map();
  for (const { value, row } of lines) {
    const cells = value.includes(',') || value.includes('\t')
      ? value.match(delimited)
      : value.match(/^(\S+)\s+(\S+)$/);
    const [sku, quantity] = cells
      ? cells.length === 5 ? [cells[1] ?? cells[2], cells[3] ?? cells[4]] : cells.slice(1)
      : [];
    const qty = Number(quantity);
    if (!sku?.trim() || !/^\d+$/.test(quantity?.trim() ?? '') || !Number.isSafeInteger(qty) || qty < 1 || qty > maxCases) {
      entries.push({ sku: sku?.trim() || '', row, status: 'invalid' });
      continue;
    }
    const key = sku.trim().toUpperCase();
    const existing = bySku.get(key);
    if (existing) existing.qty += qty;
    else {
      const entry = { sku: key, row, qty };
      bySku.set(key, entry);
      entries.push(entry);
    }
  }
  return entries;
}
