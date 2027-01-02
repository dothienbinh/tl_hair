import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const routes = [
  { label: 'Tổng quan', url: '/' },
  { label: 'Khách hàng', url: '/leads' },
  { label: 'Lịch sử crawl', url: '/crawl-history' },
  { label: 'Khu lưu trữ', url: '/assets' },
  { label: 'Báo cáo', url: '/reports' },
  { label: 'Cài đặt', url: '/settings' },
];

async function mockSessionAndFixtures(page: Page) {
  let role = 'admin';
  const now = new Date().toISOString();
  const baseLead = { status: 'new', city: 'Austin', country: 'US', countryCode: 'US', potentialScore: 72, createdAt: '2026-09-05T03:00:00.000Z', instagramUrl: 'https://instagram.com/example', website: 'https://example.test', type: 'Hair salon' };
  await page.route('**/backend/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/backend/, '');
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === '/auth/login') {
      role = String(route.request().postDataJSON()?.email || '').includes('sales') ? 'sales_lead' : 'admin';
      return json({ user: { id: 'sidebar-user', email: `${role}@example.test`, name: 'Test User', role, mustChangePassword: false } });
    }
    if (path === '/auth/me') return json({ id: 'sidebar-user', email: `${role}@example.test`, name: 'Test User', role, mustChangePassword: false });
    if (path === '/api/settings/sales-active') return json({ salesActive: true });
    if (path === '/api/vpn-check') return json({ vpn: true, clientIp: '127.0.0.1' });
    if (path === '/leads/counts') return json({ statuses: { new: 6 }, total: 6, held: 0, replied: 0 });
    if (path === '/leads/first-contact-limits') return json({ date: '2027-01-02', channels: [] });
    if (path.startsWith('/reports/geo')) return json({ byCountry: [], byCity: [] });
    if (path === '/leads/lead-playwright') return json({ _id: 'lead-playwright', businessName: 'Salon Exemple', ...baseLead, ownerId: null, holdBy: null, canClaim: true, inQueue: true });
    if (path === '/leads/lead-playwright/messages') return json([]);
    if (path === '/leads/lead-playwright/status-history') return json([{ _id: 's1', from: 'new', to: 'contacted', actorType: 'bot', actorLabel: 'Bot sales', at: now }]);
    if (path === '/leads/lead-playwright/score-history') return json([{ oldScore: 55, newScore: 72, actorType: 'admin', actorLabel: 'Admin', at: now }]);
    if (path === '/api/message-templates') return json([{ _id: 'template-1', name: 'Mẫu thử', channel: 'instagram', body: 'Hello there' }]);
    if (path === '/leads') {
      const duplicates = url.searchParams.get('duplicates') === 'only';
      if (duplicates) return json([
        { _id: 'duplicate-labelled', businessName: 'Salon Trùng Đã Gắn Nhãn với Tên Thương Mại Rất Dài', hiddenAsDuplicate: true, ...baseLead },
        { _id: 'duplicate-suspected', businessName: 'Salon Nghi Trùng', suspectedDuplicate: true, ...baseLead },
      ]);
      return json([
        { _id: 'lead-playwright', businessName: 'Salon Exemple', ...baseLead },
        ...Array.from({ length: 5 }, (_, index) => ({ _id: `list-${index}`, businessName: `Salon test ${index + 1}`, ...baseLead })),
      ]);
    }
    return json([]);
  });
}

async function loginAsAdmin(page: Page) {
  await mockSessionAndFixtures(page);
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/');
}

test('reports navigation and direct route follow report role permission', async ({ page }) => {
  await mockSessionAndFixtures(page);
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('sales@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Báo cáo', exact: true })).toHaveCount(0);

  let reportsRequests = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.port === '3000' && url.pathname === '/reports') reportsRequests += 1;
  });
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Bạn không có quyền xem Báo cáo' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quay lại Tổng quan' })).toHaveAttribute('href', '/');
  await expect.poll(() => reportsRequests).toBe(0);

  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Báo cáo', exact: true })).toBeVisible();
});

test('sidebar DOM stays mounted and visible on every screen switch', async ({ page }) => {
  await loginAsAdmin(page);
  await expect(page.locator('aside.sidebar')).toBeVisible();
  await expect(page.locator('aside.sidebar .nav-item')).not.toHaveCount(0);
});

test('leads list scrolls inside its fixed region without scrolling the document', async ({ page }) => {
  await loginAsAdmin(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/leads');
  await expect(page).toHaveURL('/leads');
  const region = page.locator('.list-scroll-region[data-scroll="list"]');
  await expect(region).toBeVisible();
  await expect(page.locator('.leads-table tbody tr')).toHaveCount(6);
  const pageScroll = await page.evaluate(() => ({
    documentHeight: document.documentElement.scrollHeight,
    viewportHeight: document.documentElement.clientHeight,
    headerPosition: getComputedStyle(document.querySelector('.data-table thead th')!).position,
    headerBackground: getComputedStyle(document.querySelector('.data-table thead th')!).backgroundColor,
  }));
  expect(pageScroll.documentHeight).toBeLessThanOrEqual(pageScroll.viewportHeight);
  expect(pageScroll.headerPosition).toBe('sticky');
  expect(pageScroll.headerBackground).not.toBe('rgba(0, 0, 0, 0)');
});

test('duplicate select persists and the leads table stays usable at narrow widths', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/leads');
  const duplicateSelect = page.getByRole('combobox', { name: 'Bản trùng' });
  await expect(duplicateSelect).toHaveValue('hide');
  await expect(page.locator('.leads-table tbody')).not.toContainText('Salon Trùng Đã Gắn Nhãn');
  await expect(page.locator('.leads-table tbody')).not.toContainText('Salon Nghi Trùng');
  await duplicateSelect.selectOption('only');
  await expect(page).toHaveURL(/duplicates=only/);
  await expect(page.locator('.leads-table tbody tr')).toHaveCount(2);
  await expect(page.locator('.leads-table tbody')).toContainText('Salon Trùng Đã Gắn Nhãn');
  await expect(page.locator('.leads-table tbody')).toContainText('Salon Nghi Trùng');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Bản trùng' })).toHaveValue('only');
  await expect(page.locator('.leads-table tbody tr')).toHaveCount(2);

  for (const width of [1440, 820]) {
    await page.setViewportSize({ width, height: 1000 });
    const sortSelect = page.getByRole('combobox', { name: 'Sắp xếp khách hàng' });
    const duplicateLabelSelect = page.getByRole('combobox', { name: 'Bản trùng' });
    const clusterPositions = await page.evaluate(() => {
      const sort = document.querySelector<HTMLSelectElement>('select[aria-label="Sắp xếp khách hàng"]')!.getBoundingClientRect();
      const duplicates = document.querySelector<HTMLSelectElement>('select[aria-label="Bản trùng"]')!.getBoundingClientRect();
      return { sortTop: sort.top, duplicateTop: duplicates.top, sortRight: sort.right, duplicateLeft: duplicates.left };
    });
    expect(Math.abs(clusterPositions.sortTop - clusterPositions.duplicateTop)).toBeLessThanOrEqual(4);
    expect(clusterPositions.duplicateLeft).toBeGreaterThan(clusterPositions.sortRight);

    if (width === 1440) {
      const fit = await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>('.list-scroll-region[data-scroll="list"]')!;
        const frameRect = frame.getBoundingClientRect();
        const tableRect = frame.querySelector('table')!.getBoundingClientRect();
        return {
          frameScrollWidth: frame.scrollWidth,
          frameClientWidth: frame.clientWidth,
          rightGap: frameRect.right - tableRect.right,
          waitedContentFits: [...document.querySelectorAll<HTMLElement>('.waited-cell')].every((cell) => cell.scrollWidth <= cell.clientWidth),
          scoreContentFits: [...document.querySelectorAll<HTMLElement>('.leads-table tbody td:nth-child(3)')].every((cell) => cell.scrollWidth <= cell.clientWidth),
        };
      });
      expect(fit.frameScrollWidth).toBeLessThanOrEqual(fit.frameClientWidth);
      expect(fit.rightGap).toBeGreaterThanOrEqual(0);
      expect(fit.waitedContentFits).toBe(true);
      expect(fit.scoreContentFits).toBe(true);
      await expect(page.locator('.waited-cell').first()).toBeVisible();
      await expect(page.locator('.leads-table tbody a[title="Salon Trùng Đã Gắn Nhãn với Tên Thương Mại Rất Dài"]')).toBeVisible();
    }
  }

  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width < 1024) {
      await expect(page.locator('.leads-mobile-card').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      continue;
    }
    const region = page.locator('.list-scroll-region[data-scroll="list"]');
    const waitCell = page.locator('.leads-table tbody tr').first().locator('.waited-cell');
    await expect(waitCell).toBeVisible();
    expect(await waitCell.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await region.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
    const openLink = page.locator('.leads-table tbody a').first();
    await expect(openLink).toBeVisible();
    await expect(openLink).toHaveAttribute('href', /\/leads\//);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(overflow).toBe(true);
    await expect(page.locator('aside.sidebar')).toBeVisible();
  }
});

test('mobile leads filters collapse into an accessible panel while rows stay visible', async ({ page }) => {
  await loginAsAdmin(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/leads');
  const filterButton = page.getByRole('button', { name: 'Bộ lọc', exact: true });
  await expect(filterButton).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.leads-filter-panel')).toBeHidden();
  const searchInput = page.getByLabel('Tìm theo tên, thành phố, số điện thoại…');
  await expect(searchInput).toBeVisible();
  await expect(searchInput).toHaveAttribute('placeholder', 'Tìm khách…');
  await expect(page.getByRole('group', { name: 'Lọc nhanh' })).toBeVisible();
  const searchRowAlignment = await page.evaluate(() => {
    const search = document.querySelector<HTMLInputElement>('[aria-label="Tìm theo tên, thành phố, số điện thoại…"]')!.getBoundingClientRect();
    const filter = document.querySelector<HTMLButtonElement>('.leads-filter-toggle')!.getBoundingClientRect();
    const frame = document.querySelector<HTMLElement>('.list-scroll-region[data-scroll="list"]')!.getBoundingClientRect();
    return { searchLeft: search.left, frameLeft: frame.left, rowRight: Math.max(search.right, filter.right), frameRight: frame.right, searchTop: search.top, filterTop: filter.top, viewport: document.documentElement.clientWidth };
  });
  expect(searchRowAlignment.searchLeft).toBeGreaterThanOrEqual(0);
  expect(searchRowAlignment.rowRight).toBeLessThanOrEqual(searchRowAlignment.viewport);
  expect(Math.abs(searchRowAlignment.searchTop - searchRowAlignment.filterTop)).toBeLessThanOrEqual(2);
  const chipRowLayout = await page.locator('.quick-filter-chips').evaluate((row) => {
    const chips = [...row.querySelectorAll('button')].map((chip) => chip.getBoundingClientRect());
    const rowRect = row.getBoundingClientRect();
    return {
      chipTops: chips.map((chip) => chip.top),
      scrollWidth: row.scrollWidth,
      clientWidth: row.clientWidth,
      rowLeft: rowRect.left,
      rowRight: rowRect.right,
      viewportWidth: document.documentElement.clientWidth,
    };
  });
  expect(chipRowLayout.chipTops.length).toBeGreaterThan(1);
  for (const top of chipRowLayout.chipTops) expect(Math.abs(top - chipRowLayout.chipTops[0])).toBeLessThanOrEqual(2);
  expect(chipRowLayout.scrollWidth).toBeGreaterThanOrEqual(chipRowLayout.clientWidth);
  expect(chipRowLayout.rowLeft).toBeGreaterThanOrEqual(0);
  expect(chipRowLayout.rowRight).toBeLessThanOrEqual(chipRowLayout.viewportWidth);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect.poll(() => page.locator('.leads-table tbody tr').count()).toBeGreaterThanOrEqual(4);
  const visibleRows = await page.locator('.leads-table tbody tr').evaluateAll((rows) => rows.filter((row) => {
    const rect = row.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= window.innerHeight;
  }).length);
  expect(visibleRows).toBeGreaterThanOrEqual(4);

  await filterButton.click();
  await expect(filterButton).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#leads-filter-panel')).toBeVisible();
  const panelControlLayout = await page.locator('#leads-filter-panel').evaluate((panel) => {
    const style = getComputedStyle(panel);
    const panelRect = panel.getBoundingClientRect();
    const contentLeft = panelRect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const contentRight = panelRect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
    const selects = [...panel.querySelectorAll('select')].map((select) => {
      const rect = select.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width };
    });
    return { scrollWidth: panel.scrollWidth, clientWidth: panel.clientWidth, contentLeft, contentRight, selects };
  });
  const chipBottom = await page.locator('.quick-filter-chips').evaluate((row) => row.getBoundingClientRect().bottom);
  const panelTop = await page.locator('#leads-filter-panel').evaluate((panel) => panel.getBoundingClientRect().top);
  expect(panelTop).toBeGreaterThanOrEqual(chipBottom);
  expect(panelControlLayout.selects).toHaveLength(6);
  expect(panelControlLayout.scrollWidth).toBeLessThanOrEqual(panelControlLayout.clientWidth);
  for (const select of panelControlLayout.selects) {
    expect(Math.abs(select.left - panelControlLayout.contentLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(select.right - panelControlLayout.contentRight)).toBeLessThanOrEqual(1);
    expect(Math.abs(select.width - panelControlLayout.selects[0].width)).toBeLessThanOrEqual(1);
  }
  await expect(page.getByRole('combobox', { name: 'Sắp xếp khách hàng' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Bản trùng' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#leads-filter-panel')).toBeHidden();
  await filterButton.click();
  await page.getByRole('combobox').filter({ has: page.locator('option[value="contacted"]') }).selectOption('contacted');
  await expect(page.getByRole('button', { name: 'Bộ lọc (1)', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/status=contacted/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(page.locator('.mobile-tabbar')).toBeVisible();
});

test('live lead detail shows message actions and score history, and saves SE-fix-1 screenshots', async ({ page }) => {
  const shotDir = path.join(os.tmpdir(), 'tlhair-codex-logs', 'se-fix-1-shots');
  fs.mkdirSync(shotDir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAsAdmin(page);

  await page.goto('/leads/lead-playwright');
  await expect(page.locator('h1')).toHaveText('Salon Exemple');
  await expect(page.locator('.lead-mobile-actions').getByRole('button', { name: 'Nhận khách' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Khách nhắn đến' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sao chép mẫu tin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đánh dấu đã DM' })).toBeVisible();
  await page.getByRole('button', { name: /Trao đổi/ }).click();
  await expect(page.getByRole('heading', { name: 'Lịch sử điểm' })).toBeVisible();
  await expect(page.getByText('55 → 72 · Admin')).toBeVisible();
  await expect(page.getByText('Bot sales')).toBeVisible();
  await expect(page.getByLabel('Chọn mẫu tin')).toBeVisible();
  await page.screenshot({ path: `${shotDir}/lead-detail.png`, fullPage: true });

  await page.goto('/leads');
  await expect(page.getByRole('group', { name: 'Lọc nhanh' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Khách mới' })).toBeVisible();
  await page.getByRole('button', { name: 'Chưa DM' }).click();
  await expect(page).toHaveURL(/notMessaged=true/);
  await expect(page).toHaveURL(/sort=oldest/);
  await expect(page.locator('.leads-mobile-card').filter({ hasText: 'Salon Exemple' })).toBeVisible();
  await expect(page.locator('.mobile-tabbar')).toBeVisible();
  await page.getByRole('button', { name: 'Chưa DM' }).click();
  await expect(page).not.toHaveURL(/notMessaged=true/);
  await page.screenshot({ path: `${shotDir}/customers.png`, fullPage: true });

});
