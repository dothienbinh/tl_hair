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

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/');
}

test('reports navigation and direct route follow report role permission', async ({ page }) => {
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
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/');
  const sidebar = page.locator('aside.sidebar');
  await expect(sidebar).toBeVisible();
  await page.screenshot({ path: 'test-results/sidebar-before.png', fullPage: true });
  await page.evaluate(() => {
    const aside = document.querySelector('aside.sidebar') as (HTMLElement & { __stableMarker?: string });
    if (!aside) throw new Error('sidebar was not rendered after login');
    aside.__stableMarker = 'sidebar-node-stable';
    (window as Window & { __sidebarObservation?: { observer: MutationObserver; lost: boolean; hidden: boolean } }).__sidebarObservation = {
      lost: false,
      hidden: false,
      observer: new MutationObserver(() => {
        const current = document.querySelector('aside.sidebar');
        const style = current ? getComputedStyle(current) : null;
        const observation = (window as Window & { __sidebarObservation?: { observer: MutationObserver; lost: boolean; hidden: boolean } }).__sidebarObservation;
        if (current !== aside || !aside.isConnected) observation!.lost = true;
        if (!style || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 1) observation!.hidden = true;
      }),
    };
    (window as Window & { __sidebarObservation?: { observer: MutationObserver } }).__sidebarObservation!.observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'],
    });
  });

  for (const route of routes) {
    await page.getByRole('link', { name: route.label, exact: true }).click();
    await expect(page).toHaveURL(route.url);
    await expect.poll(() => page.locator('aside.sidebar').evaluate((el) => (el as HTMLElement & { __stableMarker?: string }).__stableMarker)).toBe('sidebar-node-stable');
    await expect(page.locator('aside.sidebar')).toBeVisible();
    await expect(page.locator('aside.sidebar')).not.toContainText('Đang kiểm tra phiên đăng nhập…');
    const sidebarStatus = await page.locator('aside.sidebar').evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        marker: (el as HTMLElement & { __stableMarker?: string }).__stableMarker,
        skeletons: el.querySelectorAll('.skeleton, .skeleton-row').length,
        opacity: Number(style.opacity),
        visibility: style.visibility,
        display: style.display,
      };
    });
    expect(sidebarStatus).toEqual({ marker: 'sidebar-node-stable', skeletons: 0, opacity: 1, visibility: 'visible', display: 'flex' });
    const observation = await page.evaluate(() => {
      const value = (window as Window & { __sidebarObservation?: { lost: boolean; hidden: boolean } }).__sidebarObservation;
      return { lost: value?.lost, hidden: value?.hidden };
    });
    expect(observation).toEqual({ lost: false, hidden: false });
  }

  await page.screenshot({ path: 'test-results/sidebar-after.png', fullPage: true });
  await page.evaluate(() => (window as Window & { __sidebarObservation?: { observer: MutationObserver } }).__sidebarObservation?.observer.disconnect());
});

test('leads list scrolls inside its fixed region without scrolling the document', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.getByRole('link', { name: 'Khách hàng', exact: true }).click();
  await expect(page).toHaveURL('/leads');
  const region = page.locator('.list-scroll-region[data-scroll="list"]');
  await expect(region).toBeVisible();
  await region.evaluate((element) => {
    const tbody = element.querySelector('tbody');
    if (!tbody) throw new Error('leads table body is missing');
    for (let index = 0; index < 40; index += 1) {
      const row = document.createElement('tr');
      row.style.height = '52px';
      for (let cell = 0; cell < 6; cell += 1) {
        const td = document.createElement('td');
        td.textContent = `Test row ${index + 1}`;
        row.append(td);
      }
      tbody.append(row);
    }
  });
  await expect.poll(() => region.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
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
        const button = document.querySelector<HTMLButtonElement>('.leads-table tbody button')!;
        const buttonRect = button.getBoundingClientRect();
        const frameRect = frame.getBoundingClientRect();
        return {
          frameScrollWidth: frame.scrollWidth,
          frameClientWidth: frame.clientWidth,
          rightGap: frameRect.right - buttonRect.right,
          waitedContentFits: [...document.querySelectorAll<HTMLElement>('.waited-cell')].every((cell) => cell.scrollWidth <= cell.clientWidth),
          scoreContentFits: [...document.querySelectorAll<HTMLElement>('.leads-table tbody td:nth-child(3)')].every((cell) => cell.scrollWidth <= cell.clientWidth),
        };
      });
      expect(fit.frameScrollWidth).toBeLessThanOrEqual(fit.frameClientWidth);
      expect(fit.rightGap).toBeGreaterThanOrEqual(12);
      expect(fit.waitedContentFits).toBe(true);
      expect(fit.scoreContentFits).toBe(true);
      await expect(page.locator('.waited-cell').filter({ hasText: '120 ngày' })).toHaveCount(1);
      await expect(page.locator('.leads-table tbody a[title="Salon Trùng Đã Gắn Nhãn với Tên Thương Mại Rất Dài"]')).toBeVisible();
    }
  }

  for (const width of [820, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const region = page.locator('.list-scroll-region[data-scroll="list"]');
    const waitCell = page.locator('.leads-table tbody tr').first().locator('.waited-cell');
    await expect(waitCell).toBeVisible();
    expect(await waitCell.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await region.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
    const button = page.getByRole('button', { name: 'Nhận khách' }).first();
    await expect(button).toBeVisible();
    const withinFrame = await page.evaluate(() => {
      const frame = document.querySelector('.list-scroll-region[data-scroll="list"]')!.getBoundingClientRect();
      const buttonRect = document.querySelector('.leads-table tbody button')!.getBoundingClientRect();
      return buttonRect.left >= frame.left && buttonRect.right <= frame.right;
    });
    expect(withinFrame).toBe(true);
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
    return { searchLeft: search.left, frameLeft: frame.left, rowRight: Math.max(search.right, filter.right), frameRight: frame.right, searchTop: search.top, filterTop: filter.top };
  });
  expect(Math.abs(searchRowAlignment.searchLeft - searchRowAlignment.frameLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(searchRowAlignment.rowRight - searchRowAlignment.frameRight)).toBeLessThanOrEqual(1);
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
  await expect(page.locator('aside.sidebar')).toBeVisible();
});

test('live lead detail shows message actions and score history, and saves SE-fix-1 screenshots', async ({ page }) => {
  const shotDir = path.join(os.tmpdir(), 'tlhair-codex-logs', 'se-fix-1-shots');
  fs.mkdirSync(shotDir, { recursive: true });
  await loginAsAdmin(page);

  await page.goto('/leads/lead-playwright');
  await expect(page.getByRole('heading', { name: 'Salon Exemple' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhận khách' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Khách nhắn đến' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sao chép mẫu tin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đánh dấu đã DM' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lịch sử điểm' })).toBeVisible();
  await expect(page.getByText('55 → 72 · Admin')).toBeVisible();
  await expect(page.getByText('Bot sales')).toBeVisible();
  await page.getByLabel('Chọn mẫu tin').selectOption('template-1');
  await page.screenshot({ path: `${shotDir}/lead-detail.png`, fullPage: true });

  await page.goto('/leads');
  await expect(page.getByRole('group', { name: 'Lọc nhanh' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Khách mới' })).toBeVisible();
  await page.getByRole('button', { name: 'Chưa DM' }).click();
  await expect(page).toHaveURL(/notMessaged=true/);
  await expect(page).toHaveURL(/sort=oldest/);
  await expect(page.locator('.leads-table tbody tr').filter({ hasText: 'Salon Exemple' })).toContainText(/\d+ ngày/);
  await page.getByRole('button', { name: 'Sắp xếp cột Đã chờ' }).click();
  await expect(page).toHaveURL(/sort=newest/);
  await expect(page.getByRole('button', { name: 'Sắp xếp cột Đã chờ' })).toContainText('↓');
  await expect(page.locator('aside.sidebar')).toBeVisible();
  await page.getByRole('button', { name: 'Chưa DM' }).click();
  await expect(page).not.toHaveURL(/notMessaged=true/);
  await page.screenshot({ path: `${shotDir}/customers.png`, fullPage: true });

  const screenshotRoutes = [
    { url: '/', file: 'overview.png' },
    { url: '/reports', file: 'reports.png' },
    { url: '/assets', file: 'archive.png' },
    { url: '/settings', file: 'settings-users.png' },
  ];
  for (const route of screenshotRoutes) {
    await page.goto(route.url);
    await expect(page.locator('aside.sidebar')).toBeVisible();
    if (route.url === '/reports') {
      await expect(page.getByText('Chưa có dữ liệu').first()).toBeVisible();
      await expect(page.locator('body')).not.toContainText('replyRate');
      const info = page.getByRole('button', { name: 'Số khách đã trả lời / số khách đã nhắn lần đầu trong kỳ' });
      await expect(info).toHaveAttribute('title', 'Số khách đã trả lời / số khách đã nhắn lần đầu trong kỳ');
      await info.focus();
      await expect.poll(() => info.evaluate((element) => getComputedStyle(element, '::after').content)).toContain('Số khách đã trả lời');
      const outreach = page.locator('.screen-card').filter({ has: page.getByRole('heading', { name: 'Hiệu quả tiếp cận' }) });
      await expect(outreach.getByText('Đã phản hồi · 1', { exact: true })).toHaveCount(1);
      await page.getByRole('button', { name: '7 ngày', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Từ ngày' })).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);
      await expect(page.getByRole('textbox', { name: 'Đến ngày' })).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);
    }
    await page.screenshot({ path: `${shotDir}/${route.file}`, fullPage: true });
  }
});
