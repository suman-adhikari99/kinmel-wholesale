import { expect, test } from '@playwright/test';

const cart = page => page.getByRole('complementary', { name: 'Current order' });
const rice = page => page.locator('.product-card').filter({ hasText: 'TIL-BAS-5' });

async function setDraft(page, lines) {
  await page.route('**/api/buyer?*', async route => {
    const response = await route.fetch();
    const profile = await response.json();
    await route.fulfill({ response, json: { ...profile, draft: { lines } } });
  });
  await page.route('**/api/draft?*', route => route.fulfill({ json: { draft: route.request().postDataJSON() } }));
}

test('cart replaces an old estimate while the new quantity is priced', async ({ page }) => {
  await setDraft(page, [{ productId: 'p0001', qty: 1 }]);
  let pendingQuote;
  await page.route('**/api/quote?*', async route => {
    if (route.request().postDataJSON().lines[0].qty === 2) pendingQuote = route;
    else await route.continue();
  });
  await page.goto('/');
  const total = cart(page).locator('.cart-total dd');
  await expect(total).toHaveText('$76.50');
  await cart(page).getByRole('button', { name: /Add one case of Pure Basmati Rice/ }).click();
  await expect(cart(page)).toContainText('Updating estimate…');
  await expect(total).toHaveText('—');
  await expect(cart(page).getByText('$76.50', { exact: true })).toHaveCount(0);
  await expect.poll(() => Boolean(pendingQuote)).toBe(true);
  await pendingQuote.abort();
  await expect(cart(page)).toContainText('Estimate unavailable');
  await expect(total).toHaveText('—');
  await page.unroute('**/api/quote?*');
  await cart(page).getByRole('button', { name: 'Review order' }).click();
  await expect(page.getByRole('dialog', { name: 'Review your order' }).locator('.cart-total dd')).toHaveText('$153.00');
});

test('a full draft still permits edits but rejects a 251st distinct product', async ({ page }) => {
  await setDraft(page, Array.from({ length: 250 }, (_, index) => ({ productId: `p${String(index + 2).padStart(4, '0')}`, qty: 1 })));
  await page.goto('/');
  const addRice = rice(page).getByRole('button', { name: /Add one case/ });
  const caseCount = cart(page).locator('.cart-count');
  await expect(caseCount).toHaveText('250');
  await addRice.click();
  await expect(page.getByRole('alert')).toContainText('up to 250 products');
  await expect(caseCount).toHaveText('250');
  await cart(page).locator('.cart-remove').first().click();
  await expect(caseCount).toHaveText('249');
  await addRice.click();
  await expect(caseCount).toHaveText('250');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a refreshed pickup status persists across orders and buyer pages', async ({ page, request }) => {
  const { orders: [first, second] } = await (await request.get('/api/buyer')).json();
  await page.route(`**/api/orders/${first.id}?*`, route => route.fulfill({ json: {
    order: { ...first, status: 'invoiced', fulfilledAt: first.createdAt, collectedAt: first.createdAt }
  } }));
  await page.goto('/#/buyer/history');
  const firstRecord = page.locator('.record').filter({ has: page.getByRole('heading', { name: first.number }) });
  const secondRecord = page.locator('.record').filter({ has: page.getByRole('heading', { name: second.number }) });
  await firstRecord.getByRole('button', { name: 'Track pickup' }).click();
  await expect(firstRecord.locator('.status-label')).toHaveText('Collected');
  await secondRecord.getByRole('button', { name: 'Track pickup' }).click();
  await expect(firstRecord.locator('.status-label')).toHaveText('Collected');
  const navigation = page.getByRole('navigation', { name: 'Buyer navigation' });
  await navigation.getByRole('link', { name: 'Catalogue' }).click();
  await expect(page.getByRole('heading', { name: 'Wholesale order', exact: true })).toBeVisible();
  await navigation.getByRole('link', { name: 'Order history' }).click();
  await expect(firstRecord.locator('.status-label')).toHaveText('Collected');
});

test('overlapping reorder requests keep the latest selection', async ({ page, request }) => {
  const { orders: [first, second] } = await (await request.get('/api/buyer')).json();
  await setDraft(page, [{ productId: 'p0001', qty: 1 }]);
  const preview = { lines: [{ productId: 'p0002', qty: 2 }], exceptions: [] };
  let oldRequest;
  await page.route(`**/api/orders/${first.id}/reorder?*`, route => { oldRequest = route; });
  await page.route(`**/api/orders/${second.id}/reorder?*`, route => route.fulfill({ json: preview }));
  await page.goto('/#/buyer/reorder');
  const records = page.locator('.record');
  await records.filter({ hasText: first.number }).getByRole('button', { name: 'Reorder' }).click();
  await expect.poll(() => Boolean(oldRequest)).toBe(true);
  await records.filter({ hasText: second.number }).getByRole('button', { name: 'Reorder' }).click();
  const dialog = page.getByRole('dialog', { name: `Review ${second.number}` });
  await expect(dialog).toBeVisible();
  await oldRequest.fulfill({ json: preview }).catch(() => {});
  await expect(dialog).toBeVisible();
});

test('CSV upload finishes before the previous text can be reviewed', async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.text;
    File.prototype.text = function () {
      return new Promise(resolve => { window.finishCsvRead = () => resolve(read.call(this)); });
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Paste SKUs' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paste an order' });
  const input = dialog.getByLabel('SKUs and cases');
  await input.fill('TIL-BAS-5,1');
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'order.csv', mimeType: 'text/csv', buffer: Buffer.from('TIL-BAS-5,2')
  });
  await expect(dialog.getByRole('button', { name: 'Reading file…' })).toBeDisabled();
  await expect(input).toHaveJSProperty('readOnly', true);
  await page.evaluate(() => window.finishCsvRead());
  await expect(input).toHaveValue('TIL-BAS-5,2');
  await expect(dialog.getByRole('button', { name: 'Review SKUs' })).toBeEnabled();
});

test('invoices reload when selected and still scope results to the buyer', async ({ page, request }) => {
  const { invoices } = await (await request.get('/api/buyer')).json();
  const response = await request.get('/api/invoices?customer=himalayan');
  expect(response.ok()).toBe(true);
  expect((await response.json()).invoices.map(invoice => invoice.id)).toEqual(invoices.map(invoice => invoice.id));
  await page.route('**/api/invoices?*', route => route.fulfill({ json: {
    invoices: invoices.map(invoice => ({ ...invoice, balance: 0, outstanding: 0, status: 'credited', overdue: false }))
  } }));
  await page.goto('/#/buyer/history');
  await expect(page.getByRole('heading', { name: 'Order history' })).toBeVisible();
  await page.getByRole('link', { name: 'Invoices' }).click();
  await expect(page.locator('.invoice-balance strong')).toHaveText('$0.00');
  await expect(page.locator('.status-label').first()).toHaveText('Credited');
});
