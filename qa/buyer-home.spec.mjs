import { expect, test } from '@playwright/test';

test('wholesale home opens on order rows and accepts direct case entry on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/buyer?*', async route => {
    const response = await route.fetch();
    const buyer = await response.json();
    await route.fulfill({ response, json: { ...buyer, draft: { lines: [] } } });
  });
  let savedDraft;
  await page.route('**/api/draft?*', async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    savedDraft = route.request().postDataJSON();
    await route.fulfill({ json: { draft: savedDraft } });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^wholesale order$/i, level: 1 })).toBeVisible();
  await expect(page.locator('.catalogue-hero')).toHaveCount(0);
  const rows = page.locator('.product-card.product-row');
  await expect(rows.first()).toBeInViewport({ ratio: 1 });
  const orderBar = page.getByRole('button', { name: /^Current order/ });
  const order = page.getByRole('dialog', { name: 'Current order' });
  await orderBar.click();
  await expect(order.getByRole('button', { name: 'Send order on WhatsApp' })).toBeDisabled();
  await order.getByRole('button', { name: 'Close current order' }).click();

  const rice = rows.filter({ hasText: 'TIL-BAS-5' });
  const cases = rice.getByRole('textbox', { name: 'Cases of Pure Basmati Rice · TIL-BAS-5', exact: true });
  await expect(cases).toBeVisible();
  await expect(cases).toHaveValue('0');
  await cases.fill('3');
  await cases.press('Enter');
  await expect(cases).toHaveValue('3');
  await expect.poll(() => savedDraft).toEqual({ lines: [{ productId: 'p0001', qty: 3 }] });
  await orderBar.click();
  const share = order.getByRole('link', { name: 'Send order on WhatsApp' });
  await expect(share).toBeInViewport();
  const message = new URL(await share.getAttribute('href')).searchParams.get('text');
  expect(message).toContain('Tilda Pure Basmati Rice — 3 cases\n   TIL-BAS-5 · 4 × 5 kg');
  expect(message).toContain('Total cases: 3');
});
