import { test, expect } from '@playwright/test';

const searchLabel = 'Search products by name, brand or SKU';
const getProduct = (page, sku) => page.locator('.product-card').filter({ hasText: sku });
const currentOrder = page => page.locator('.cart-panel');

test('admin overview drills into the exact pickup, overdue queue and stock exceptions', async ({ page, request }) => {
  const { orders, pending, receivables } = await (await request.get('/api/seller/overview')).json();
  await page.goto('/#/seller/overview');
  await expect(page.getByRole('heading', { name: 'Operations overview' })).toBeVisible();
  const metrics = page.getByRole('region', { name: 'Operational indicators' });
  await expect(metrics.getByRole('link', { name: /Orders to pick/ })).toContainText(String(pending.orders));
  await expect(metrics.getByRole('link', { name: /^Overdue/ })).toContainText(String(receivables.overdueCount));
  await page.getByRole('button', { name: '7 days' }).click();
  await expect(page.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '30 days' }).click();
  const chart = page.getByRole('group', { name: 'Billing and payment amounts by date' });
  await chart.getByRole('button').first().click();
  await expect(chart.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  const queue = page.getByRole('region', { name: 'Pickup queue' });
  await queue.getByRole('link', { name: new RegExp(orders[0].number) }).click();
  await expect(page.getByRole('region', { name: `Order ${orders[0].number}` })).toBeVisible();
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await metrics.getByRole('link', { name: /^Overdue/ }).click();
  await expect(page.getByRole('button', { name: 'Overdue', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await metrics.getByRole('link', { name: /^Out of stock/ }).click();
  const stockFilters = page.getByRole('region', { name: 'Stock filters' });
  await expect(stockFilters.getByRole('button', { name: /^Out of stock/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /MAG-MAS-070/ })).toBeVisible();
});

test('GST workspace exports the selected period and keeps ATO and Peppol handoffs distinct on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/seller/tax');
  await expect(page.getByRole('heading', { name: 'GST & accounting' })).toBeVisible();
  await expect(page.getByText('SBR not connected', { exact: true })).toBeVisible();
  await expect(page.getByText('Provider not connected', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'ATO lodgment options' })).toHaveAttribute('href', /ato.gov.au/);
  const [response] = await Promise.all([
    page.waitForResponse(result => result.url().includes('/tax-report?from=')),
    page.getByRole('button', { name: 'Last month' }).click()
  ]);
  const { from, to } = await response.json();
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(from);
  await expect(page.getByLabel('To', { exact: true })).toHaveValue(to);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download period CSV' }).click()
  ]);
  expect(file.suggestedFilename()).toBe(`kinmel-ledger-${from}-${to}.csv`);
  for (const route of ['tax', 'overview']) {
    await page.goto(`/#/seller/${route}`);
    await expect(page.locator('.admin-metrics, .admin-tax-summary')).toBeVisible();
    for (const width of [320, 390, 768, 834, 965, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
});

test('catalogue search, sorting and case entry preserve a 5,244-product draft', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByText('5,244 products · Prices ex GST')).toBeVisible();
  const original = await request.get('/api/draft');
  const { draft } = await original.json();

  try {
    const search = page.getByRole('combobox', { name: searchLabel });
    await search.fill('basmatii');
    await expect(page.getByRole('heading', { name: 'Search results', level: 1 })).toBeVisible();
    await expect(getProduct(page, 'TIL-BAS-5')).toBeVisible();
    await search.fill('poha');
    await expect(getProduct(page, 'TRS-POH-1')).toBeVisible();
    await search.fill('Tilda 5kg');
    await expect(getProduct(page, 'TIL-BAS-5')).toBeVisible();
    await search.fill('TIL-BAS-5');
    await expect(page.locator('.product-card').first()).toContainText('TIL-BAS-5');
    await search.press('Escape');
    const card = getProduct(page, 'TIL-BAS-5');
    const cases = card.getByRole('textbox', { name: /Cases of Pure Basmati Rice/ });
    await cases.fill('5');
    await cases.press('Enter');
    await expect(card).toContainText('$74.21');
    await expect(currentOrder(page)).toContainText('$371.05');
    await expect.poll(async () => {
      const data = await (await request.get('/api/draft')).json();
      return data.draft.lines.find(line => line.productId === 'p0001')?.qty;
    }).toBe(5);
    await page.reload();
    await expect(getProduct(page, 'TIL-BAS-5').getByRole('textbox', { name: /Cases of/ })).toHaveValue('5');

    await page.getByRole('button', { name: 'Rice & Grains', exact: true }).click();
    await page.getByLabel('Sort products').selectOption('price-asc');
    await expect(page.getByRole('heading', { name: 'Rice & Grains', exact: true })).toBeVisible();
    await expect(page.locator('.product-card').first()).toBeVisible();
    const response = await request.get('/api/products?category=Rice%20%26%20Grains&sort=price-asc&limit=2');
    const { products } = await response.json();
    expect(products[0].price).toBeLessThanOrEqual(products[1].price);
    await page.getByRole('button', { name: 'Grid view' }).click();
    await expect(page.locator('.product-grid')).not.toHaveClass(/rows/);
    await page.getByRole('button', { name: 'List view' }).click();
    await expect(page.locator('.product-grid')).toHaveClass(/rows/);
  } finally {
    await request.put('/api/draft', { data: { lines: draft.lines } });
  }
});

test('category discovery and keyboard search keep scope, refinements and draft', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Browse categories' }).click();
  await expect(page.getByRole('heading', { name: 'Shop by category' })).toBeVisible();
  await page.getByRole('button', { name: /Rice & Grains.*products/ }).click();
  await expect(page.getByRole('heading', { name: 'Rice & Grains', exact: true })).toBeVisible();
  const count = await currentOrder(page).locator('.cart-count').textContent();
  const search = page.getByRole('combobox', { name: searchLabel });
  await search.fill('Tilda 5 kg');
  const suggestions = page.getByRole('listbox', { name: 'Product and category suggestions' });
  await expect(suggestions.getByRole('option').first()).toContainText('TIL-BAS-5');
  await search.press('ArrowDown');
  await expect(search).toHaveAttribute('aria-activedescendant', 'buyer-search-option-0');
  await search.press('Enter');
  await expect(search).toHaveValue('TIL-BAS-5');
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Rice & Grains', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('combobox', { name: 'Filter by brand' }).selectOption('Tilda');
  await page.getByRole('checkbox', { name: 'In stock only' }).check();
  await expect(getProduct(page, 'TIL-BAS-5')).toBeVisible();
  await expect(currentOrder(page).locator('.cart-count')).toHaveText(count);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('button', { name: 'All products', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toHaveValue('TIL-BAS-5');
});

test('bulk order rechecks changes between preview and apply, then merges only ready lines', async ({ page, request }) => {
  const { draft } = await (await request.get('/api/draft')).json();
  const { products: [rice] } = await (await request.get('/api/seller/products?q=TIL-BAS-5')).json();
  await request.put('/api/draft', { data: { lines: [{ productId: 'p0001', qty: 2 }] } });
  const price = value => request.patch('/api/seller/customers/himalayan/prices', { data: { prices: [{ productId: 'p0001', price: value }] } });
  const { customer } = await (await request.get('/api/seller/customers/himalayan')).json();
  const originalPrice = customer.prices.find(item => item.productId === rice.id).price;
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Paste SKUs' }).click();
    const paste = page.getByRole('dialog', { name: 'Paste an order' });
    await paste.getByLabel('Upload CSV').setInputFiles({
      name: 'order.csv', mimeType: 'text/csv', buffer: Buffer.from('sku,cases\nTIL-BAS-5,1\ntil-bas-5,1\nNO-SUCH,1')
    });
    await paste.getByRole('button', { name: 'Review SKUs' }).click();
    await expect(paste.getByRole('status')).toHaveText('1 ready to add · 1 need attention.');
    await expect(paste).toContainText('2 in draft + 2 pasted · 4 cases');
    await expect(paste).toContainText('SKU not found.');
    await price(originalPrice + 300);
    const add = paste.getByRole('button', { name: 'Add 1 product to draft' });
    await add.click();
    await expect(paste.getByRole('alert')).toContainText('Stock, prices or the draft changed.');
    await add.click();
    await expect(paste).toHaveCount(0);
    await expect(currentOrder(page).getByRole('textbox', { name: /Cases of Pure Basmati Rice/ })).toHaveValue('4');
    await expect.poll(async () => (await (await request.get('/api/draft')).json()).draft.lines).toEqual([{ productId: rice.id, qty: 4 }]);
  } finally {
    await price(originalPrice);
    await request.put('/api/draft', { data: { lines: draft.lines } });
  }
});

test('seller can create a category, assign a SKU and publish the category to buyers', async ({ page, request }) => {
  const name = 'Restaurant essentials';
  const { products: [rice] } = await (await request.get('/api/seller/products?q=TIL-BAS-5')).json();
  try {
    await page.goto('/#/seller/catalogue');
    await page.getByRole('button', { name: 'New category' }).click();
    await page.getByLabel('Category name').fill(name);
    await page.getByRole('button', { name: 'Create category' }).click();
    await expect(page.getByText(`${name} added to categories.`)).toBeVisible();
    await page.getByRole('button', { name: 'Edit Pure Basmati Rice · TIL-BAS-5', exact: true }).click();
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption(name);
    await page.getByRole('button', { name: 'Save product' }).click();
    await page.getByRole('combobox', { name: 'Filter by category' }).selectOption(name);
    await expect(page.getByText('1 product', { exact: true })).toBeVisible();
    await page.goto('/#/buyer/categories');
    await expect(page.getByRole('button', { name: `${name} 1 product` })).toBeVisible();
    await page.goto('/#/seller/catalogue');
    await page.getByRole('button', { name: 'Bulk update' }).click();
    await page.getByLabel('CSV rows').fill(`sku,category\n${rice.sku},${rice.category}`);
    await page.getByRole('button', { name: 'Review changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: '1 product ready to update' })).toBeVisible();
    await page.getByRole('button', { name: 'Apply updates' }).click();
    await expect(page.getByText('1 product updated.', { exact: true })).toBeVisible();
    await page.goto('/#/buyer/categories');
    await expect(page.getByRole('button', { name: /Rice & Grains.*products/ })).toBeVisible();
    await expect(page.getByRole('button', { name: `${name} 1 product` })).toHaveCount(0);
  } finally {
    await request.patch('/api/seller/products', { data: { updates: [{ id: rice.id, category: rice.category }] } });
  }
});

test('review shows only reorder exceptions and a draft can become a named list', async ({ page, request }) => {
  const { draft } = await (await request.get('/api/draft')).json();
  let listId;
  try {
    await page.goto('/#/buyer/reorder');
    const order = page.locator('.record').filter({ has: page.getByRole('heading', { name: 'ORD-0001' }) });
    await order.getByRole('button', { name: 'Reorder', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Review ORD-0001' });
    await expect(review.getByText('Price changed').first()).toBeVisible();
    await expect(review.getByText('Quantity adjusted')).toBeVisible();
    await expect(review.getByText('Unavailable')).toBeVisible();
    await expect(review.getByText('Toor Dal')).toHaveCount(0);
    await review.getByRole('button', { name: 'Replace draft' }).click();
    await expect(currentOrder(page)).toContainText('Mango Fruit Drink');
    await expect(currentOrder(page)).not.toContainText('Masala Instant Noodles');
    await expect(currentOrder(page).getByRole('textbox', { name: /Cases of Masoor Dal/ })).toHaveValue('3');

    await currentOrder(page).getByRole('button', { name: 'Save as list' }).click();
    const save = page.getByRole('dialog', { name: 'Save order as a list' });
    await save.getByRole('textbox', { name: 'List name' }).fill('Browser test replenishment');
    await save.getByRole('button', { name: 'Save list' }).click();
    await page.getByRole('link', { name: 'Saved lists' }).click();
    const list = page.locator('.record').filter({ hasText: 'Browser test replenishment' });
    await expect(list).toBeVisible();
    const profile = await (await request.get('/api/buyer')).json();
    listId = profile.lists.find(entry => entry.name === 'Browser test replenishment').id;
    await list.getByRole('button', { name: 'Use list' }).click();
    await expect(page.getByRole('dialog')).toContainText('Stock, quantities and prices are up to date.');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  } finally {
    if (listId) await request.delete(`/api/lists/${listId}`);
    await request.put('/api/draft', { data: { lines: draft.lines } });
  }
});

test('buyer checkout, short pick and Australian mixed-GST invoice share one order', async ({ page, request }) => {
  const reference = 'BROWSER-PO-1042';
  await request.put('/api/draft', { data: { lines: [
    { productId: 'p0001', qty: 2 }, { productId: 'p0010', qty: 2 }
  ] } });
  await page.goto('/');
  await expect(currentOrder(page)).toContainText('Mango Fruit Drink');
  await expect(currentOrder(page)).toContainText('$5.50');
  const draftShare = currentOrder(page).getByRole('link', { name: 'Send order on WhatsApp' });
  const draftLink = new URL(await draftShare.getAttribute('href'));
  expect(draftLink.origin).toBe('https://wa.me');
  expect(draftLink.pathname).toBe('/61491570006');
  const draftMessage = draftLink.searchParams.get('text');
  expect(draftMessage).toContain('1. Tilda Pure Basmati Rice — 2 cases\n   TIL-BAS-5 · 4 × 5 kg');
  expect(draftMessage).toContain('2. Frooti Mango Fruit Drink — 2 cases\n   FRO-MAN-250 · 24 × 250 mL');
  expect(draftMessage).toContain('Total cases: 4');
  await currentOrder(page).getByRole('button', { name: 'Review order' }).click();
  const review = page.getByRole('dialog', { name: 'Review your order' });
  await expect(review).toContainText('$213.50');
  await review.getByRole('textbox', { name: 'Purchase order reference' }).fill(reference);
  const [result] = await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/orders?') && response.request().method() === 'POST'),
    review.getByRole('button', { name: 'Submit pickup order' }).click()
  ]);
  expect(result.status()).toBe(201);
  const { order } = await result.json();
  await expect(page.getByRole('dialog', { name: 'Order submitted' })).toContainText(order.number);
  const share = page.getByRole('link', { name: 'Share order on WhatsApp' });
  const whatsapp = new URL(await share.getAttribute('href'));
  expect(whatsapp.origin).toBe('https://wa.me');
  expect(whatsapp.pathname).toBe('/61491570006');
  expect(whatsapp.searchParams.get('text')).toContain(`pickup order ${order.number} for 4 cases`);
  expect(whatsapp.searchParams.get('text')).toContain(reference);
  await page.getByRole('button', { name: 'View order history' }).click();
  await expect(page.getByRole('heading', { name: order.number })).toBeVisible();
  const tracking = page.getByRole('region', { name: `Pickup status for ${order.number}` });
  await expect(tracking.locator('[aria-current="step"]')).toContainText('Order placed');

  await page.getByRole('button', { name: 'Switch to seller' }).click();
  await page.getByRole('navigation', { name: 'Seller navigation' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(order.number) }).click();
  const detail = page.getByRole('region', { name: `Order ${order.number}` });
  await expect(detail).toContainText(reference);
  const [pickFile] = await Promise.all([
    page.waitForEvent('download'), detail.getByRole('button', { name: 'Picking list' }).click()
  ]);
  expect(pickFile.suggestedFilename()).toContain(order.number);
  await detail.getByRole('spinbutton', { name: 'Supplied cases for Mango Fruit Drink' }).fill('1');
  await expect(detail).toContainText('1 quantity exception');
  const [confirmation] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith(`/api/seller/orders/${order.id}/confirm`)),
    detail.getByRole('button', { name: 'Confirm & invoice' }).click()
  ]);
  expect(confirmation.ok()).toBeTruthy();
  const { invoice } = await confirmation.json();
  expect(invoice.lines.map(({ productId, qty, gst }) => ({ productId, qty, gst }))).toEqual([
    { productId: 'p0001', qty: 2, gst: 0 }, { productId: 'p0010', qty: 1, gst: 275 }
  ]);
  expect(invoice.subtotal).toBe(18050);
  expect(invoice.gst).toBe(275);
  expect(invoice.total).toBe(18325);

  await detail.getByRole('button', { name: 'Notify customer' }).click();
  const pickupMessage = page.getByRole('dialog', { name: 'Contact customer' });
  await expect(pickupMessage.getByText(/3 cases ready for collection/)).toBeVisible();
  await expect(pickupMessage.getByText(/Some quantities changed during picking/)).toBeVisible();
  await page.keyboard.press('Escape');
  await detail.getByRole('button', { name: 'View invoice' }).click();
  const ledger = page.getByRole('region', { name: `Invoice ${invoice.number}` });
  await expect(ledger).toContainText('$183.25');
  await expect(ledger).toContainText('GST-free');
  const pdf = await request.get(`/api/invoices/${invoice.id}/pdf`);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await ledger.getByRole('button', { name: 'Record payment' }).click();
  await ledger.getByRole('textbox', { name: 'Amount (AUD)' }).fill('20.00');
  await ledger.getByRole('textbox', { name: 'Payment reference' }).fill('TEST-EFT');
  await ledger.getByRole('button', { name: 'Save payment' }).click();
  await expect(ledger).toContainText('$163.25');

  await page.getByRole('button', { name: 'Switch to buyer' }).click();
  await expect(page.getByRole('heading', { name: 'Wholesale order', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Buyer navigation' }).getByRole('link', { name: 'Invoices', exact: true }).click();
  const buyerInvoice = page.locator('.record').filter({ has: page.getByRole('heading', { name: invoice.number }) });
  await expect(buyerInvoice.getByRole('link', { name: 'Download PDF' })).toBeVisible();
  await expect(buyerInvoice).toContainText('Part paid');
  await page.goto(`/#/buyer/history?id=${order.id}`);
  await expect(tracking.locator('[aria-current="step"]')).toContainText('Ready for pickup');
  await request.post(`/api/seller/orders/${order.id}/collection`, { data: {} });
  await tracking.getByRole('button', { name: 'Refresh status' }).click();
  await expect(tracking.locator('[aria-current="step"]')).toContainText('Collected');

  const repeat = await request.post('/api/orders', {
    data: result.request().postDataJSON(),
    headers: { 'Idempotency-Key': result.request().headers()['idempotency-key'] }
  });
  expect((await repeat.json()).order.id).toBe(order.id);
  const all = await (await request.get('/api/seller/orders')).json();
  expect(all.orders.filter(record => record.reference === reference)).toHaveLength(1);
});

test('phone and tablet stay within viewport and drawers retain keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Wholesale order', exact: true })).toBeVisible();
  const openNav = page.getByRole('button', { name: 'Open navigation' });
  await openNav.focus();
  await openNav.press('Enter');
  const nav = page.getByRole('dialog', { name: 'Workspace navigation' });
  await expect(nav).toBeVisible();
  await expect.poll(() => nav.evaluate(node => node.contains(document.activeElement))).toBeTruthy();
  for (let index = 0; index < 11; index++) await page.keyboard.press('Tab');
  await expect.poll(() => nav.evaluate(node => node.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(openNav).toBeFocused();
  const openCart = page.getByRole('button', { name: /Current order/ }).last();
  await openCart.focus();
  await openCart.press('Enter');
  const cart = page.getByRole('dialog', { name: 'Current order' });
  await expect(cart.getByRole('heading', { name: 'Current order' })).toBeVisible();
  await expect.poll(() => cart.evaluate(node => node.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => cart.evaluate(node => node.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(openCart).toBeFocused();

  for (const width of [320, 630, 834, 861, 1024, 1199, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole('link', { name: 'Browse categories' }).click();
  await expect(page.getByRole('button', { name: /Rice & Grains.*products/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const search = page.getByRole('combobox', { name: searchLabel });
  await search.fill('masoor');
  await expect(page.getByRole('listbox', { name: 'Product and category suggestions' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await search.press('Escape');
  await page.getByRole('button', { name: 'Paste SKUs' }).click();
  await expect(page.getByRole('dialog', { name: 'Paste an order' }).getByLabel('SKUs and cases')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('checkout makes the buyer acknowledge new prices and rejects stock lost during review', async ({ page, request }) => {
  const { draft } = await (await request.get('/api/draft')).json();
  const { products: [rice] } = await (await request.get('/api/seller/products?q=TIL-BAS-5')).json();
  const setPrice = price => request.patch('/api/seller/customers/himalayan/prices', {
    data: { prices: [{ productId: rice.id, price }] }
  });
  const setStock = stock => request.patch('/api/seller/products', {
    data: { updates: [{ id: rice.id, stock }] }
  });
  const { orders } = await (await request.get('/api/buyer')).json();
  try {
    await request.put('/api/draft', { data: { lines: [{ productId: rice.id, qty: 1 }] } });
    await page.goto('/');
    await expect(currentOrder(page)).toContainText('Pure Basmati Rice');
    await currentOrder(page).getByRole('button', { name: 'Review order' }).click();
    const review = page.getByRole('dialog', { name: 'Review your order' });
    await expect(review).toContainText('$76.50');
    expect((await setPrice(8250)).ok()).toBeTruthy();
    await review.getByRole('button', { name: 'Submit pickup order' }).click();
    await expect(review.getByRole('alert')).toContainText('Prices changed');
    await expect(review).toContainText('$82.50');

    expect((await setStock(0)).ok()).toBeTruthy();
    await review.getByRole('button', { name: 'Submit pickup order' }).click();
    await expect(page.getByRole('alert')).toContainText('Stock changed');
    await expect(currentOrder(page)).toContainText('No cases available');
    const after = await (await request.get('/api/buyer')).json();
    expect(after.orders).toHaveLength(orders.length);
  } finally {
    await setPrice(7650);
    await setStock(rice.onHand ?? rice.stock);
    await request.put('/api/draft', { data: { lines: draft.lines } });
  }
});

test('a seller follows a stock shortage to inventory, receives cases and returns to the pickup', async ({ page, request }) => {
  const id = 'p0005';
  const { orders } = await (await request.get('/api/seller/orders')).json();
  const pending = orders.find(order => order.status === 'submitted' && order.lines.some(line => line.productId === id));
  const { position } = await (await request.get(`/api/seller/inventory/${id}`)).json();
  const changeStock = (stock) => request.patch('/api/seller/products', { data: { updates: [{ id, stock }] } });
  await changeStock(1);
  try {
    await page.setViewportSize({ width: 834, height: 1112 });
    await page.goto('/#/seller/orders?status=shortage');
    await page.getByRole('button', { name: new RegExp(pending.number) }).click();
    const order = page.getByRole('region', { name: `Order ${pending.number}` });
    await order.getByRole('link', { name: 'Check stock for Whole Wheat Atta' }).click();
    const stock = page.getByRole('region', { name: 'Stock for Whole Wheat Atta' });
    await expect(stock).toContainText('1 case short for open orders');
    await expect(stock.getByRole('link', { name: new RegExp(pending.number) })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await stock.getByRole('button', { name: 'Adjust stock' }).click();
    const adjust = page.getByRole('dialog', { name: 'Adjust stock' });
    await adjust.getByLabel('Number of cases').fill('5');
    await adjust.getByLabel('Reference or note (optional)').fill('Receiving docket QA-16');
    await expect(adjust.getByText('1 → 6 cases')).toBeVisible();
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(stock.getByRole('status')).toContainText('Stock updated.');
    await expect(stock).toContainText('Receiving docket QA-16');
    await stock.getByRole('link', { name: 'Return to order' }).click();
    await expect(order.getByRole('link', { name: 'Check stock for Whole Wheat Atta' })).toHaveCount(0);
    await page.goto('/#/seller/inventory');
    const search = page.getByRole('searchbox', { name: 'Find product, SKU or bin' });
    await search.fill('ASH-ATT-5');
    await page.getByRole('button', { name: /ASH-ATT-5/ }).click();
    for (const width of [320, 390, 834, 1024, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  } finally { await changeStock(position.stock); }
});

test('tablet order tracking preserves a checked item and exposes contact inside the order', async ({ page, request }) => {
  const { orders } = await (await request.get('/api/seller/orders')).json();
  const order = orders.find(entry => entry.status === 'submitted');
  const first = order.lines[0];
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.goto('/#/seller/orders');
  const search = page.getByRole('searchbox', { name: /Find order/ });
  await search.fill(first.sku);
  const row = page.getByRole('button', { name: new RegExp(order.number) });
  await row.click();
  const detail = page.getByRole('region', { name: `Order ${order.number}` });
  await expect(detail).toBeVisible();
  await expect(search).toBeHidden();
  const email = detail.getByRole('link', { name: 'Email customer' });
  await expect(email).toHaveAttribute('href', new RegExp(`^mailto:.*${order.number}`));
  await detail.getByRole('button', { name: 'Contact options' }).click();
  const contact = page.getByRole('dialog', { name: 'Contact customer' });
  await contact.getByLabel('Message topic').selectOption('shortage');
  await expect(contact.getByText(/before coming to collect/)).toBeVisible();
  await expect(contact.getByRole('link', { name: 'Open WhatsApp draft' })).toHaveCount(0);
  await expect(contact.getByRole('link', { name: 'Open email draft' })).toHaveAttribute('href', new RegExp(order.number));
  await contact.getByRole('button', { name: 'Add phone' }).click();
  await contact.getByLabel('Pickup phone').fill('0400 000 000');
  const revisedEmail = 'updated-pickup@example.test';
  const customerPath = `/api/seller/customers/${order.customerId}`;
  const { customer } = await (await request.get(customerPath)).json();
  const contactUpdate = await request.patch(customerPath, { data: { email: revisedEmail } });
  expect(contactUpdate.ok()).toBe(true);
  await contact.getByRole('button', { name: 'Save contact details' }).click();
  await expect(detail.getByRole('link', { name: 'Call customer' })).toHaveAttribute('href', 'tel:0400000000');
  await expect(email).toHaveAttribute('href', new RegExp(`^mailto:${revisedEmail}\\?`));
  await detail.getByRole('button', { name: `Check ${first.name} · ${first.sku}` }).click();
  await expect(detail.getByRole('progressbar')).toHaveAttribute('value', '1');
  await page.getByRole('button', { name: 'Back to orders' }).click();
  await expect(search).toHaveValue(first.sku);
  await expect(row).toContainText(`1/${order.lineCount} checked`);
  await page.goto(`/#/seller/orders?id=${order.id}`);
  await expect(detail.getByRole('button', { name: `Check ${first.name} · ${first.sku}` })).toHaveAttribute('aria-pressed', 'true');
  await detail.getByRole('button', { name: 'Add item' }).click();
  const add = page.getByRole('dialog', { name: 'Add requested item' });
  await add.getByLabel('Find an in-stock product').fill('TIL-BAS-5');
  await add.getByRole('button', { name: /TIL-BAS-5/ }).click();
  await add.getByLabel('Cases to add').fill('2');
  await add.getByRole('button', { name: 'Add to order' }).click();
  await expect(detail.getByText('Item added to the order.')).toBeVisible();
  await expect(detail.getByRole('spinbutton', { name: 'Supplied cases for Pure Basmati Rice' })).toHaveValue('2');
  for (const width of [320, 390, 834, 1024, 1194]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(email).toBeVisible();
  await detail.getByRole('button', { name: 'Confirm & invoice' }).click();
  await expect(detail.getByText('Ready for pickup', { exact: true })).toBeVisible();
  await expect(email).toHaveAttribute('href', /ready%20for%20warehouse%20pickup/);
  const notify = detail.getByRole('button', { name: 'Notify customer' });
  await expect(notify).toBeFocused();
  await notify.click();
  await expect(contact.getByLabel('Message topic')).toHaveValue('ready');
  const whatsappDraft = new URL(await contact.getByRole('link', { name: 'Open WhatsApp draft' }).getAttribute('href'));
  const emailDraft = new URL(await contact.getByRole('link', { name: 'Open email draft' }).getAttribute('href'));
  expect(whatsappDraft.origin).toBe('https://wa.me');
  expect(whatsappDraft.pathname).toBe('/61400000000');
  expect(whatsappDraft.searchParams.get('text')).toContain(`Please quote ${order.number} when you arrive`);
  expect(emailDraft.searchParams.get('body')).toBe(whatsappDraft.searchParams.get('text'));
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(contact.getByRole('link', { name: 'Open WhatsApp draft' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press('Escape');
  await detail.getByRole('button', { name: 'Mark collected' }).click();
  await expect(detail.getByText('Collected', { exact: true }).first()).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Notify customer' })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'View invoice' })).toBeVisible();
  await request.patch(customerPath, { data: { email: customer.email } });
});

test('seller can add a hidden case SKU from a phone', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/seller/catalogue');
  await page.getByRole('button', { name: 'Add product' }).click();
  const form = page.getByRole('dialog', { name: 'Add product' });
  for (const width of [320, 390, 834]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await form.getByLabel('Product name').fill('Nepali Brown Lentils');
  await form.getByLabel('Brand').fill('Test Pantry');
  await form.getByLabel('SKU', { exact: true }).fill('TEST-LEN-12');
  await form.getByLabel('Category').selectOption('Lentils & Pulses');
  await form.getByLabel('Unit size').fill('1 kg');
  await form.getByLabel('Units per case').fill('12');
  await form.getByLabel('Case price ex GST').fill('59.00');
  await form.getByLabel('GST treatment').selectOption('free');
  await form.getByLabel('Opening cases').fill('18');
  const save = form.getByRole('button', { name: 'Save product' });
  await expect(save).toBeDisabled();
  const photo = form.getByLabel(/Product photo/);
  await photo.setInputFiles({ name: 'invalid.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await expect(form.getByRole('alert')).toContainText('Choose a JPEG, PNG or WebP photo.');
  await photo.setInputFiles('public/images/categories/lentils.jpg');
  await expect(form.getByRole('img', { name: 'Selected product photo' })).toBeVisible();
  await save.click();
  await expect(page.getByText('Nepali Brown Lentils added as a hidden product.')).toBeVisible();
  const seller = await (await request.get('/api/seller/products?q=TEST-LEN-12')).json();
  expect(seller.products[0]).toMatchObject({ active: false, pack: '12 × 1 kg', price: 5900, stock: 18 });
  const buyer = await (await request.get('/api/products?q=TEST-LEN-12')).json();
  expect(buyer.total).toBe(0);
  const id = seller.products[0].id;
  const editorImage = page.getByRole('region', { name: 'Edit product' }).locator('img');
  await expect.poll(() => editorImage.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await request.patch('/api/seller/products', { data: { updates: [{ id, active: true }] } });
  await page.goto('/#/buyer/catalogue');
  await page.getByRole('combobox', { name: searchLabel }).fill('TEST-LEN-12');
  const card = getProduct(page, 'TEST-LEN-12');
  await expect(card).toBeVisible();
  await expect.poll(() => card.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
});

test('catalogue price edits preserve stock receipts and conflicting counts refresh the editor', async ({ page, request }) => {
  const productPath = '/api/seller/products?q=TIL-BAS-5';
  const readProduct = async () => (await (await request.get(productPath)).json()).products[0];
  const product = await readProduct();
  const update = async fields => {
    const response = await request.patch('/api/seller/products', { data: { updates: [{ id: product.id, ...fields }] } });
    expect(response.ok()).toBe(true);
  };
  try {
    await page.goto('/#/seller/catalogue');
    const catalogue = page.getByRole('region', { name: 'Catalogue products' });
    const search = catalogue.getByRole('searchbox', { name: 'Product or SKU' });
    const result = page.getByRole('button', { name: `Edit ${product.name} · ${product.sku}`, exact: true });
    const editor = page.getByRole('region', { name: 'Edit product' });
    const count = editor.getByLabel('On-hand stock (cases)');
    const price = editor.getByLabel('Case price (ex GST)');
    const save = editor.getByRole('button', { name: 'Save product' });
    await expect(result).toBeVisible();
    let releaseSearch;
    const pendingSearch = new Promise(resolve => { releaseSearch = resolve; });
    await page.route(url => url.pathname === '/api/seller/products' && url.searchParams.get('q') === product.sku, async route => {
      await pendingSearch;
      await route.continue();
    }, { times: 1 });
    try {
      await search.fill(product.sku);
      await expect(catalogue.getByText('Searching…')).toBeVisible();
      await expect(result).toHaveCount(0);
    } finally {
      releaseSearch();
    }
    await result.click();
    await price.fill(((product.price + 100) / 100).toFixed(2));
    await update({ stock: product.stock + 2 });
    await save.click();
    await expect(page.getByText(`${product.name} updated.`)).toBeVisible();
    expect(await readProduct()).toMatchObject({ price: product.price + 100, stock: product.stock + 2 });

    await result.click();
    await expect(count).toHaveValue(String(product.stock + 2));
    await count.fill(String(product.stock + 3));
    await price.fill(((product.price + 200) / 100).toFixed(2));
    await update({ stock: product.stock + 4 });
    await save.click();
    await expect(editor.getByRole('alert')).toContainText('Stock changed.');
    await expect(count).toHaveValue(String(product.stock + 4));
    expect(await readProduct()).toMatchObject({ price: product.price + 100, stock: product.stock + 4 });
    await save.click();
    await expect(editor).toBeHidden();
    expect(await readProduct()).toMatchObject({ price: product.price + 200, stock: product.stock + 4 });
  } finally {
    await update({ price: product.price, stock: product.stock });
  }
});

test('a new warehouse shortage updates the open pickup without issuing an invoice', async ({ page, request }) => {
  const { orders } = await (await request.get('/api/seller/orders')).json();
  const order = orders.find(entry => entry.status === 'submitted' && entry.lines.some(line => line.available >= line.qty));
  const line = order.lines.find(entry => entry.available >= entry.qty);
  const { product } = await (await request.get(`/api/seller/inventory/${line.productId}`)).json();
  const setStock = async stock => {
    const response = await request.patch('/api/seller/products', { data: { updates: [{ id: product.id, stock }] } });
    expect(response.ok()).toBe(true);
  };
  try {
    await page.setViewportSize({ width: 834, height: 1112 });
    await page.goto(`/#/seller/orders?id=${order.id}`);
    const detail = page.getByRole('region', { name: `Order ${order.number}` });
    const quantity = detail.getByRole('spinbutton', { name: `Supplied cases for ${line.name}`, exact: true });
    await expect(quantity).toHaveValue(String(line.qty));
    await setStock(0);
    await detail.getByRole('button', { name: 'Confirm & invoice' }).click();
    await expect(detail.getByRole('alert')).toContainText('has only 0 cases remaining for this order');
    await expect(detail.getByRole('link', { name: `Check stock for ${line.name}` })).toBeVisible();
    await expect(quantity).toHaveValue('0');
    const { order: after } = await (await request.get(`/api/seller/orders/${order.id}`)).json();
    expect(after).toMatchObject({ status: 'submitted', invoiceId: null });
  } finally {
    await setStock(product.stock);
  }
});

test('updating account terms leaves a change from the order contact panel intact', async ({ page, request }) => {
  const { customers } = await (await request.get('/api/seller/customers')).json();
  const customer = customers[0];
  const customerPath = `/api/seller/customers/${customer.id}`;
  const revisedEmail = 'updated-billing@example.test';
  const newTerms = customer.terms + 1;
  try {
    await page.goto('/#/seller/customers');
    const account = page.getByRole('region', { name: `Account for ${customer.name}`, exact: true });
    await account.getByLabel('Payment terms (days)').fill(String(newTerms));
    expect((await request.patch(customerPath, { data: { email: revisedEmail } })).ok()).toBe(true);
    await account.getByRole('button', { name: 'Save account' }).click();
    await expect(page.getByText(`${customer.name} updated.`)).toBeVisible();
    await expect(account.getByLabel('Billing email')).toHaveValue(revisedEmail);
    const { customer: saved } = await (await request.get(customerPath)).json();
    expect(saved).toMatchObject({ email: revisedEmail, terms: newTerms });
  } finally {
    await request.patch(customerPath, { data: { email: customer.email, terms: customer.terms } });
  }
});
