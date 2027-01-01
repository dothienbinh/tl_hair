import { expect, test } from '@playwright/test';
import fs from 'node:fs';

const mocked = async (page: any, role: 'admin' | 'sales_lead' = 'admin') => {
  await page.route('**/backend/**', async (route: any) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === '/auth/me') return json({ id: 'sales-test', email: 'sales@example.test', name: 'Test Sales', role, mustChangePassword: false });
    if (path === '/api/settings/sales-active') return json({ salesActive: true });
    if (path === '/api/pricing/prices') return json([{ _id: 'p1', table: 1, product: 'bulk', lengthInch: 20, lengthCm: 51, grade: 'Super Double', amountCents: 12500 }]);
    if (path === '/api/pricing/market-groups') return json([{ key: 'A', name: 'Nhóm A', countries: ['US'] }, { key: 'B', name: 'Nhóm B', countries: ['GB'] }]);
    if (path === '/api/pricing/surcharges') return json([{ key: 'color', name: 'Phụ phí màu', table: 1, product: 'bulk', amountCents: 300, unit: 'USD/kg', active: true }]);
    if (path === '/api/pricing/shipping-rates') return json([{ carrier: 'DHL', zone: 'A', weightKg: 1, vnd: 200000 }]);
    if (path === '/api/pricing/vouchers') return json([{ code: 'TEST', type: 'percent', valueBasisPoints: 500, startsAt: '2027-01-01', endsAt: '2027-01-31', active: true }]);
    if (path === '/api/pricing/settings') return json([{ key: 'exchangeRateVndUsd', value: 25000 }]);
    if (path === '/api/pricing/history?limit=50&page=1') return json({ rows: [{ _id: 'h1', actorLabel: 'Admin', collection: 'prices', at: '2027-01-01T03:00:00Z', key: '20 inch', oldValue: {}, newValue: {} }] });
    if (path === '/api/pricing/reference') return json([{ title: 'Bulk USD/kg', url: '/sample.jpg', updatedAt: '2027-01-01T03:00:00Z' }]);
    if (path === '/leads/fixture' || path === '/leads/fixture-not-new') return json({ _id: path.endsWith('not-new') ? 'fixture-not-new' : 'fixture', businessName: 'Salon Fixture', status: path.endsWith('not-new') ? 'interested' : 'new', ownerId: 'sales-test', ownerLabel: 'Test Sales', country: 'US', city: 'Austin', canClaim: false, inQueue: false });
    if (path === '/leads/first-contact-limits') return json({ channels: [{ channel: 'instagram', used: 0, limit: 50 }] });
    if (path === '/api/settings') return json({ dncReasons: { items: [] } });
    return json([]);
  });
};

test('mobile price tabs and layout at 360, 390, 430, 768 and desktop 1280', async ({ page }) => {
  fs.mkdirSync('/tmp/screenshots-mobile-v2', { recursive: true });
  for (const width of [360, 390, 430, 720, 721, 768, 1023, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await mocked(page);
    await page.goto('/cai-dat-gia');
    if (width <= 720) {
      await expect(page.locator('.mobile-tabbar')).toBeVisible();
      await expect(page.locator('.sidebar')).toBeHidden();
    } else {
      await expect(page.locator('.sidebar')).toBeVisible();
      await expect(page.locator('.mobile-tabbar')).toBeHidden();
    }
    if (width < 1024) {
      await expect(page.getByText('Chỉnh sửa bảng giá chỉ thực hiện trên máy tính (≥ 1024px)')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Mở Báo giá' })).toBeVisible();
      const tabs = page.locator('.pricing-readonly__tabs button');
      await expect(tabs).toHaveCount(8);
      expect(await tabs.allTextContents()).toEqual(['Bảng giá sản phẩm', 'Phụ phí', 'Cước ship', 'Voucher', 'Nhóm thị trường', 'Thông số', 'Lịch sử thay đổi', 'Tham khảo']);
      for (const name of await tabs.allTextContents()) {
        await page.getByRole('button', { name, exact: true }).click();
        await expect(page.locator('.pricing-readonly__content')).toBeVisible();
        await expect(page.locator('.pricing-readonly input, .pricing-readonly textarea, .pricing-readonly select, .pricing-readonly button:not(.pricing-readonly__tabs button):not(.pricing-readonly__price-tabs button)')).toHaveCount(0);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `page overflow at ${width}`).toBe(false);
      await page.getByRole('button', { name: 'Bảng giá sản phẩm', exact: true }).click();
      await expect(page.locator('.pricing-readonly__price-tabs').getByRole('button', { name: 'Nhóm A Bulk' })).toBeVisible();
      await expect(page.getByText('N/A — chỉ dùng SD')).toBeVisible();
      if ([360, 390, 430, 768].includes(width)) await page.screenshot({ path: `/tmp/screenshots-mobile-v2/pricing-${width}.png`, fullPage: true });
    } else {
      await expect(page.locator('.pricing-page')).toBeVisible();
      await expect(page.locator('.price-grid input').first()).toBeVisible();
      if (width === 1280) await page.screenshot({ path: '/tmp/screenshots-mobile-v2/pricing-1280.png', fullPage: true });
    }
  }
});

test('lead mobile action bar exposes four controls and skip sheet has four reasons', async ({ page }) => {
  await mocked(page, 'sales_lead');
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/leads/fixture');
    const bar = page.locator('.lead-mobile-actions');
    await expect(bar.getByRole('button', { name: 'Ghi tin' })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Tạo báo giá' })).toHaveAttribute('href', '/bao-gia?leadId=fixture');
    await expect(bar.getByRole('button', { name: 'Bỏ qua' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Đổi trạng thái' })).toBeVisible();
    const actionSizes = await bar.locator('button, a').evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
    expect(actionSizes.every((size) => size.height >= 44 && size.width >= 44)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto('/leads/fixture');
  const bar = page.locator('.lead-mobile-actions');
  await bar.getByRole('button', { name: 'Bỏ qua' }).click();
  const sheet = page.getByRole('dialog', { name: 'Chuyển Bỏ qua' });
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((node: HTMLElement) => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844);
  await expect(sheet.locator('select option')).toHaveText(['Chọn lý do', 'IG không tồn tại', 'Whatsapp không tồn tại', 'IG và Whatsapp không tồn tại', 'Khác']);
  await page.screenshot({ path: '/tmp/screenshots-mobile-v2/lead-skip-360.png', fullPage: true });
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  await sheet.locator('select').selectOption('IG và Whatsapp không tồn tại');
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeEnabled();
  await sheet.locator('select').selectOption('Khác');
  await expect(sheet.getByLabel('Ghi chú')).toBeVisible();
  expect(await sheet.getByLabel('Ghi chú').evaluate((node: HTMLElement) => getComputedStyle(node).fontSize)).toBe('16px');
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  await sheet.getByLabel('Ghi chú').fill('Thông tin không dùng được');
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeEnabled();
  await sheet.getByLabel('Ghi chú').fill('');
  await sheet.getByRole('button', { name: 'Hủy' }).click();
  await bar.getByRole('button', { name: 'Đổi trạng thái' }).click();
  await expect(page.getByRole('dialog', { name: 'Đổi trạng thái' }).getByRole('button', { name: 'Không thành' })).toBeVisible();
  await page.screenshot({ path: '/tmp/screenshots-mobile-v2/lead-status-360.png', fullPage: true });
  await page.goto('/leads/fixture-not-new');
  await expect(page.locator('.lead-mobile-actions').getByRole('button', { name: 'Bỏ qua' })).toBeDisabled();
});
