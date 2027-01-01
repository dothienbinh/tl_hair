import { expect, test } from '@playwright/test';
import fs from 'node:fs';

const mockApp = async (page: any, role: 'admin' | 'sales_lead' = 'admin', training = false) => {
  page.on('pageerror', (error: Error) => console.log(`pageerror: ${error.stack || error.message}`));
  page.on('console', (message: any) => { if (message.type() === 'error') console.log(`console: ${message.text()}`); });
  await page.route('**/backend/**', async (route: any) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === '/auth/me') return json({ id: 'sales-test', email: 'sales@example.test', name: 'Test Sales', role, mustChangePassword: false });
    if (path === '/api/settings/sales-active') return json({ salesActive: !training });
    if (path === '/api/pricing/catalog') return json({ countries: [{ code: 'US', iso2: 'US', name: 'Mỹ', nameVi: 'Mỹ' }], groups: [{ key: 'A', name: 'Nhóm A' }, { key: 'B', name: 'Nhóm B' }], options: [] });
    if (path === '/api/pricing/prices') return json([]);
    if (path === '/api/quotes') return json([{ _id: 'q1', quoteNumber: 'BG-2027-001', createdAt: '2026-12-31T17:12:00.000Z', validUntil: '2027-01-31T16:59:59.000Z', createdBy: 'sales-test', createdByLabel: 'Test Sales', snapshot: { lead: { businessName: 'Salon Fixture' }, result: { country: 'US', total: 125 } } }]);
    if (path === '/leads/first-contact-limits') return json({ channels: [{ channel: 'instagram', used: 0, limit: 50 }] });
    if (path === '/leads/counts') return json({ statuses: {}, total: 35, held: 0, replied: 0 });
    if (path === '/leads' || path.startsWith('/leads?')) return json(Array.from({ length: 35 }, (_, index) => ({ _id: `lead-${index + 1}`, businessName: `Salon ${index + 1}`, status: 'new', type: 'Salon', city: 'Austin', country: 'US', countryInfo: { code: 'US', name: 'Mỹ' }, potentialScore: 70, canClaim: true, inQueue: true, ownerId: null, holdBy: null, createdAt: '2027-01-01T00:12:00.000Z' })));
    if (path === '/leads/fixture') return json({ _id: 'fixture', businessName: 'Salon Fixture', status: 'new', ownerId: 'sales-test', ownerLabel: 'Test Sales', country: 'US', countryCode: 'US', countryInfo: { code: 'US', name: 'Mỹ' }, city: 'Austin', canClaim: false, inQueue: false, note: 'Fixture note' });
    if (path === '/api/settings') return json({ dncReasons: { items: [] } });
    return json([]);
  });
};

test('390px leads cards, show more, quote stacking and saved filters', async ({ page }) => {
  fs.mkdirSync('/tmp/screenshots-mobile-v3', { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApp(page);
  await page.goto('/leads');
  await expect(page.locator('.leads-mobile-card')).toHaveCount(30);
  await expect(page.getByRole('link', { name: 'Salon 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xem thêm 30 khách' })).toBeVisible();
  await page.screenshot({ path: '/tmp/screenshots-mobile-v3/leads-390.png', fullPage: true });
  await page.getByRole('button', { name: 'Xem thêm 30 khách' }).click();
  await expect(page.locator('.leads-mobile-card')).toHaveCount(35);

  await page.goto('/bao-gia');
  const destinationFields = page.locator('.quote-page .quote-grid:has(.quote-country-combobox) .quote-field');
  const first = await destinationFields.nth(0).boundingBox();
  const second = await destinationFields.nth(1).boundingBox();
  expect(first && second && second.y > first.y).toBe(true);
  await page.screenshot({ path: '/tmp/screenshots-mobile-v3/quote-390.png', fullPage: true });

  await page.goto('/bao-gia?view=saved');
  await expect(page.getByRole('button', { name: /Bộ lọc/ })).toBeVisible();
  await expect(page.locator('.saved-quote-card').getByText(/01\/01\/2027 00:12/)).toBeVisible();
  await page.getByRole('button', { name: /Bộ lọc/ }).click();
  await expect(page.getByRole('dialog', { name: 'Bộ lọc báo giá' })).toBeVisible();
  await page.screenshot({ path: '/tmp/screenshots-mobile-v3/saved-filters-390.png', fullPage: true });
});

test('390px detail has five tabs and Ghi tin opens an Esc-dismissible sheet', async ({ page }) => {
  fs.mkdirSync('/tmp/screenshots-mobile-v3', { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApp(page, 'sales_lead');
  await page.goto('/leads/fixture');
  const tabs = page.locator('.lead-detail-tabs button');
  await expect(tabs).toHaveCount(5);
  expect(await tabs.allTextContents()).toEqual(['Tổng quan', 'Trao đổi (0)', 'Báo giá (0)', 'Đơn hàng', 'Ghi chú']);
  const bar = page.locator('.lead-mobile-actions');
  const bounds = await bar.locator('button, a').evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => { const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height }; }));
  expect(bounds.every((item) => item.width >= 44 && item.height >= 44)).toBe(true);
  await bar.getByRole('button', { name: 'Ghi tin' }).click();
  await expect(page.getByRole('dialog', { name: 'Ghi tin' })).toBeVisible();
  await page.screenshot({ path: '/tmp/screenshots-mobile-v3/lead-compose-390.png', fullPage: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Ghi tin' })).toBeHidden();
});

test('training More keeps password and logout, desktop detail actions stay hidden and saved quote says Xem', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApp(page, 'sales_lead', true);
  await page.goto('/them');
  await expect(page.getByRole('link', { name: 'Đổi mật khẩu' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cài đặt giá' })).toHaveCount(0);

  const desktop = await page.context().newPage();
  await desktop.setViewportSize({ width: 1280, height: 900 });
  await mockApp(desktop, 'admin');
  await desktop.goto('/leads/fixture');
  await expect(desktop.locator('.lead-mobile-actions')).toBeHidden();
  await expect(desktop.locator('.detail-page-header__name')).toBeHidden();
  await desktop.goto('/bao-gia?view=saved');
  await expect(desktop.locator('.saved-quote-view')).toHaveText('Xem');
});
