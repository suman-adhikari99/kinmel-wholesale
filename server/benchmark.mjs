import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { createWholesaleServer } from './index.mjs';

const { server } = createWholesaleServer({ dbPath: ':memory:' });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/api`;
const queries = [
  'TIL-BAS-5', 'tilda basmti 5kg', 'chamal', 'rahar dal 2 kg', 'chiura 1kg',
  'wain wai', 'masala', 'Aashirvaad atta 5 kg', 'khursani achar', 'gochujang'
];

async function measure(path, options) {
  const started = performance.now();
  const response = await fetch(base + path, options);
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  await response.json();
  return performance.now() - started;
}

function report(label, durations) {
  const sorted = [...durations].sort((a, b) => a - b);
  const percentile = ratio => Math.round(sorted[Math.ceil(ratio * sorted.length) - 1] * 10) / 10;
  return { workload: label, samples: sorted.length, p50_ms: percentile(0.5), p95_ms: percentile(0.95), max_ms: percentile(1) };
}

try {
  const catalogue = await (await fetch(base + '/health')).json();
  for (const query of queries) await measure('/products?q=' + encodeURIComponent(query));
  const browse = [];
  for (let page = 1; page <= 40; page++) browse.push(await measure(`/products?page=${page}&limit=24`));
  const search = [];
  for (let cycle = 0; cycle < 12; cycle++) {
    for (const query of queries) search.push(await measure('/products?q=' + encodeURIComponent(query)));
  }
  const burst = [];
  for (let cycle = 0; cycle < 4; cycle++) {
    burst.push(...await Promise.all(queries.map(query => measure('/products?q=' + encodeURIComponent(query)))));
  }
  const filters = new URLSearchParams({ q: 'Tilda 5 kg', category: 'Rice & Grains', brand: 'Tilda', inStock: 'true' });
  const scoped = [];
  for (let cycle = 0; cycle < 40; cycle++) scoped.push(await measure(`/products?${filters}`));
  const cataloguePages = await Promise.all([1, 2].map(async page =>
    (await (await fetch(base + `/products?inStock=true&limit=100&page=${page}`)).json()).products));
  const bulk = cataloguePages.flat().map(product => `${product.sku},1`).join('\n');
  const bulkOptions = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: bulk }) };
  const previews = [];
  for (let cycle = 0; cycle < 40; cycle++) previews.push(await measure('/quick-order/preview', bulkOptions));
  console.log(`Node ${process.version}, ${catalogue.productCount} products, localhost API with SQLite in memory`);
  console.table([
    report('Browse (sequential)', browse), report('Search (sequential)', search), report('Search (10 at once)', burst),
    report('Search with category, brand and stock filters', scoped), report('Review 200 pasted SKUs', previews)
  ]);
} finally {
  await new Promise(resolve => server.close(resolve));
}
