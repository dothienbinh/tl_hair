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
  fs.mkdirSync('/tmp/screenshots-mobile-v6', { recursive: true });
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
        await expect(page.locator('.pricing-readonly input, .pricing-readonly textarea, .pricing-readonly select')).toHaveCount(0);
        const tabText = await page.locator('.pricing-readonly__content').innerText();
        expect(tabText, `raw technical labels in ${name}`).not.toMatch(/\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[a-z]+(?:_[a-z0-9]+)+|[a-z]+(?:-[a-z0-9]+)+)\b/);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `page overflow at ${width}`).toBe(false);
      await page.getByRole('button', { name: 'Bảng giá sản phẩm', exact: true }).click();
      await expect(page.locator('.pricing-readonly__price-tabs').getByRole('button', { name: 'Nhóm A Bulk' })).toBeVisible();
      await expect(page.getByText('N/A — chỉ dùng SD')).toBeVisible();
      if ([360, 390, 430, 768].includes(width)) await page.screenshot({ path: `/tmp/screenshots-mobile-v6/pricing-${width}.png`, fullPage: true });
    } else {
      await expect(page.locator('.pricing-page')).toBeVisible();
      await expect(page.locator('.price-grid input').first()).toBeVisible();
      if (width === 1280) await page.screenshot({ path: '/tmp/screenshots-mobile-v6/pricing-1280.png', fullPage: true });
    }
  }
});

test('desktop regression at 768, 1024 and 1440 keeps settings inline and hides mobile-only UI', async ({ page }) => {
  await mocked(page, 'admin');
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/settings');
    await expect(page.locator('.settings-mobile-list')).toBeHidden();
    await expect(page.locator('.settings-tabs')).toBeVisible();
    await page.locator('.settings-tabs').getByRole('button', { name: 'Người dùng & vai trò' }).click();
    const invite = page.locator('.user-invite-inline');
    await expect(invite).toBeVisible();
    expect(await invite.evaluate((node: HTMLElement) => getComputedStyle(node).position)).toBe('static');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.goto('/leads');
    await expect(page.locator('.leads-filter-footer')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/leads/fixture');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/bao-gia');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/cai-dat-gia');
    if (width < 1024) await expect(page.locator('.pricing-readonly')).toBeVisible();
    else await expect(page.locator('.pricing-page')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `/tmp/screenshots-mobile-v6/desktop-${width}-pricing.png`, fullPage: true });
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
  await expect(sheet.locator('.reason-options input[type="radio"]')).toHaveCount(4);
  await page.screenshot({ path: '/tmp/screenshots-mobile-v6/lead-skip-360.png', fullPage: true });
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  await sheet.getByLabel('IG và Whatsapp không tồn tại').check();
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeEnabled();
  await sheet.getByLabel('Khác').check();
  await expect(sheet.getByLabel('Ghi chú')).toBeVisible();
  expect(await sheet.getByLabel('Ghi chú').evaluate((node: HTMLElement) => getComputedStyle(node).fontSize)).toBe('16px');
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  await sheet.getByLabel('Ghi chú').fill('Thông tin không dùng được');
  await expect(sheet.getByRole('button', { name: 'Xác nhận' })).toBeEnabled();
  await sheet.getByLabel('Ghi chú').fill('');
  await sheet.getByRole('button', { name: 'Hủy' }).click();
  await bar.getByRole('button', { name: 'Đổi trạng thái' }).click();
  await expect(page.getByRole('dialog', { name: 'Đổi trạng thái' }).getByRole('button', { name: 'Không thành' })).toBeVisible();
  await page.screenshot({ path: '/tmp/screenshots-mobile-v6/lead-status-360.png', fullPage: true });
  await page.goto('/leads/fixture-not-new');
  await expect(page.locator('.lead-mobile-actions').getByRole('button', { name: 'Bỏ qua' })).toBeDisabled();
});

test('390px mobile touch targets and readable labels for customer, detail sheets and price tabs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mocked(page, 'admin');
  await page.goto('/leads/fixture');
  const detailButtons = [
    page.getByRole('button', { name: 'Khách nhắn đến' }),
    page.getByRole('button', { name: 'Sao chép mẫu tin' }),
    page.getByRole('button', { name: 'Đánh dấu đã DM' }),
    page.locator('.lead-mobile-actions').getByRole('button', { name: 'Ghi tin' }),
    page.locator('.lead-mobile-actions').getByRole('link', { name: 'Tạo báo giá' }),
    page.locator('.lead-mobile-actions').getByRole('button', { name: 'Bỏ qua' }),
    page.locator('.lead-mobile-actions').getByRole('button', { name: 'Đổi trạng thái' }),
  ];
  for (const control of detailButtons) {
    if (await control.count()) {
      const rect = await control.first().evaluate((node: HTMLElement) => { const { width, height } = node.getBoundingClientRect(); return { width, height }; });
      expect(rect.height, 'mobile control height').toBeGreaterThanOrEqual(44);
      expect(rect.width, 'mobile control width').toBeGreaterThanOrEqual(44);
    }
  }
  await page.getByRole('button', { name: 'Ghi tin' }).last().click();
  const logSheet = page.getByRole('dialog', { name: 'Ghi tin' });
  for (const name of ['Hủy', 'Ghi nhật ký']) {
    const rect = await logSheet.getByRole('button', { name }).evaluate((node: HTMLElement) => { const { width, height } = node.getBoundingClientRect(); return { width, height }; });
    expect(rect.width).toBeGreaterThanOrEqual(44); expect(rect.height).toBeGreaterThanOrEqual(44);
  }
  const channelRect = await logSheet.getByLabel('Kênh').evaluate((node: HTMLElement) => node.getBoundingClientRect().height);
  expect(channelRect).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await page.goto('/cai-dat-gia');
  for (const tab of await page.locator('.pricing-readonly__tabs button').all()) {
    const rect = await tab.evaluate((node: HTMLElement) => { const { width, height } = node.getBoundingClientRect(); return { width, height }; });
    expect(rect.width).toBeGreaterThanOrEqual(44); expect(rect.height).toBeGreaterThanOrEqual(44);
  }
  const rawLabels = await page.locator('.pricing-readonly').innerText();
  expect(rawLabels).not.toMatch(/\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[a-z]+(?:_[a-z0-9]+)+|[a-z]+(?:-[a-z0-9]+)+)\b/);
});

test('390px scans visible interactive targets and readable text across role routes', async ({ page }) => {
  const routes = ['/', '/leads', '/leads/fixture', '/theo-doi-sales', '/bao-gia', '/bao-gia/da-luu', '/reports', '/settings', '/mau-tin', '/crawl-history', '/assets', '/cai-dat-gia', '/them'];
  for (const role of ['admin', 'sales_lead'] as const) {
    await mocked(page, role);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of routes) {
      if (route === '/reports' && role !== 'admin') continue;
      await page.goto(route);
      await page.waitForTimeout(200);
      const misses = await page.evaluate(() => {
        const selector = 'button, a, select, input:not([type="checkbox"]):not([type="radio"]), textarea, [role="button"], .chip, .filter-chip';
        const targets = [...document.querySelectorAll<HTMLElement>(selector)].map((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return { name: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 50), width: Math.round(rect.width), height: Math.round(rect.height), visible: rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' };
        }).filter((target) => target.visible && (target.height < 44 || target.width < 44));
        const textMisses: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const value = node.textContent?.trim();
          const parent = node.parentElement;
          if (!value || !parent || parent.closest('[aria-hidden="true"],script,style,noscript,svg')) continue;
          const rect = parent.getBoundingClientRect();
          if (!rect.width || !rect.height || getComputedStyle(parent).visibility === 'hidden') continue;
          const size = Number.parseFloat(getComputedStyle(parent).fontSize);
          if (size === 0) continue;
          if (size < 12) textMisses.push(`${size}px: ${value.slice(0, 50)}`);
        }
        return { targets, textMisses };
      });
      expect(misses.targets, `${role} ${route} targets below 44px`).toEqual([]);
      expect(misses.textMisses, `${role} ${route} visible text below 12px`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${role} ${route} horizontal overflow`).toBe(true);
    }
  }
});
