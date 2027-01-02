import { expect, test } from '@playwright/test';

const fixtureApi = async (page: any, role: 'admin' | 'sales_lead' = 'admin') => {
  await page.route('**/backend/**', async (route: any) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === '/auth/me') return json({ id: 'fixture-user', email: `${role}@example.test`, name: 'Fixture', role, mustChangePassword: false });
    if (path === '/api/settings/sales-active') return json({ salesActive: true });
    if (path === '/reports') return json({ leads: [], leadsByStatus: [], leadsBySource: [], leadsByCountry: [], leadsByDay: [], bySales: [], funnel: [], messagesSent: 0, replies: 0, replyRate: 0, averageTimeToCloseHours: null, revenue: [], statusCounts: [], mediaPosted: 0, crawl: { runs: 0, received: 0, added: 0, duplicates: 0, errors: 0 }, contactQuality: { missing: 0, phoneNeedsReview: 0, scoreBands: [] }, contactChannels: [], lostReasons: [], templatePerformance: [], doNotContact: 0, mediaLibraries: [] });
    if (path === '/reports/geo') return json({ byCountry: [{ country: 'US', countryCode: 'US', count: 1 }], byCity: [{ city: 'Austin', country: 'US', countryCode: 'US', count: 1 }] });
    if (path.startsWith('/leads/counts')) return json({ statuses: {}, total: 0, held: 0, replied: 0 });
    if (path === '/leads/first-contact-limits') return json({ date: '2027-01-02', channels: [] });
    if (path.startsWith('/leads?')) return json([]);
    if (path.startsWith('/api/sales-tracking/summary')) return json({ items: [{ userId: 'sales-1', name: 'Sales Fixture', quotaUsed: 3, quotaLimit: 20, holding: 1, contacted: 8, outbound: 5, customersReplied: 2, replyRate: 40, interested: 1, won: 1, wonValue: 100, lost: 0, skipped: 0, droppedBeforeMessage: 0, caring: 0 }] });
    if (path === '/leads/fixture') return json({ _id: 'fixture', businessName: 'Salon Fixture', status: 'new', ownerId: 'fixture-user', ownerLabel: 'Fixture', country: 'US', countryCode: 'US', city: 'Austin', instagramUrl: 'https://instagram.com/fixture', phone: '+15125550188', canClaim: false, inQueue: false });
    if (path === '/api/pricing/prices') return json([]);
    if (path === '/api/pricing/market-groups') return json([{ _id: 'group-a', key: 'A', name: 'Groups A', table: 1, countries: ['US'], zones: ['A', 'B'] }, { _id: 'group-b', key: 'B', name: 'Groups B', table: 3, countries: ['GB'] }]);
    if (path === '/api/pricing/surcharges') return json([{ key: 'color', name: 'color', table: 1, product: 'bulk', selectOneGroup: 'color', minAmountCents: 100, maxAmountCents: 500, amountCents: 300, unit: 'USD/kg', active: true }, { key: 'bulk-tape', name: 'bulk-tape', table: 1, product: 'bulk', amountCents: 250, active: true }]);
    if (path === '/api/pricing/shipping-rates') return json([{ carrier: 'DHL', zone: 'A', weightKg: 1, vnd: 200000, warning: 'Giá nguồn thấp hơn bậc nhẹ hơn', isDecreasingCell: true }]);
    if (path === '/api/pricing/vouchers') return json([]);
    if (path === '/api/pricing/settings') return json([{ key: 'bulkGroupBPriceTable', value: 1 }]);
    if (path === '/api/pricing/history') return json({ rows: [{ _id: 'history', actorLabel: 'Fixture', collection: 'settings', at: '2027-01-01T03:00:00Z', key: 'bulkGroupBPriceTable', oldValue: { value: 2 }, newValue: { value: 1 } }] });
    if (path === '/api/pricing/reference') return json([]);
    if (path === '/api/settings') return json({});
    if (path === '/api/settings/users') return json([]);
    if (path === '/api/settings/api-keys') return json([]);
    if (path === '/api/seeding/networks') return json([{ _id: 'network', name: 'Instagram', active: true }]);
    if (path.startsWith('/api/seeding/accounts')) return json({ items: [], total: 0 });
    if (path === '/api/seeding/people') return json([]);
    if (path === '/api/seeding/summary') return json([]);
    return json([]);
  });
};

test('desktop lead detail hides mobile contact links at 1440px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fixtureApi(page, 'sales_lead');
  await page.goto('/leads/fixture');
  await expect(page.locator('.detail-mobile-contact-links')).toBeHidden();
});

test('mobile report quick range chips are at least 44px tall', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/reports');
  const chips = page.locator('.report-quick-ranges button');
  await expect(chips).toHaveCount(4);
  for (const chip of await chips.all()) expect(await chip.evaluate((node: HTMLElement) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
});

test('mobile pricing read-only labels translate known fields and values', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/cai-dat-gia');
  const content = page.locator('.pricing-readonly__content');
  await page.getByRole('button', { name: 'Phụ phí', exact: true }).click();
  await expect(content).toContainText('Màu sắc');
  await expect(content).toContainText('Tóc nối Tape');
  await expect(content).toContainText('Mức thấp (USD)');
  await expect(content).toContainText('Mức cao (USD)');
  await page.getByRole('button', { name: 'Cước ship', exact: true }).click();
  await expect(content).toContainText('Cảnh báo');
  await expect(content).toContainText('Ô giá giảm theo cân nặng');
  await page.getByRole('button', { name: 'Thông số', exact: true }).click();
  await expect(content).toContainText('Bảng giá Bulk áp dụng cho nhóm B');
  await page.getByRole('button', { name: 'Lịch sử thay đổi', exact: true }).click();
  await expect(content).toContainText('Trường: Bảng giá Bulk áp dụng cho nhóm B');
  await expect(content).toContainText('Giá trị: Nhóm A Bulk / Bảng 1');
  const text = await content.innerText();
  expect(text).not.toContain('Thông tin');
  expect(text).not.toMatch(/\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[a-z]+(?:_[a-z0-9]+)+|[a-z]+(?:-[a-z0-9]+)+)\b/);
});

for (const width of [390, 1440]) {
  test(`pricing tabs hide untranslated keys and raw values at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixtureApi(page, 'admin');
    await page.goto('/cai-dat-gia');
    const tabs = ['Bảng giá sản phẩm', 'Phụ phí', 'Cước ship', 'Voucher', 'Nhóm thị trường', 'Thông số', 'Lịch sử thay đổi', 'Tham khảo'];
    for (const tab of tabs) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      const content = width <= 720 ? page.locator('.pricing-readonly__content') : page.locator('.pricing-page');
      await expect(content).not.toContainText('Đang tải…');
      const text = await content.innerText();
      expect(text, `${width}px ${tab}`).not.toMatch(/(?:bulkGroupBPriceTable|shippingDuplicateZoneCountries|\{\s*"|\[object|Thông tin|VùNg|Thông số Role|Country: US|Groups: A)/);
    }
  });
}

for (const width of [390, 768, 1024, 1440]) {
  test(`sales opens Seeding content directly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixtureApi(page, 'sales_lead');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Seeding' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Mục cài đặt' })).toBeHidden();
    await expect(page.getByRole('button', { name: '← Quay lại Cài đặt' })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Seeding', exact: true })).toBeVisible();
    await expect(page.getByLabel('Lọc mạng xã hội')).toBeVisible();
  });
}

test('admin settings category navigation remains unchanged on mobile and desktop', async ({ page }) => {
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await fixtureApi(page, 'admin');
    await page.goto('/settings');
    if (width <= 720) {
      const list = page.getByRole('navigation', { name: 'Mục cài đặt' });
      await expect(list.getByRole('button')).toHaveCount(10);
      await expect(page.locator('.settings-tabs')).toBeHidden();
    } else {
      await expect(page.locator('.settings-tabs')).toBeVisible();
      await expect(page.locator('.settings-tabs').getByRole('button')).toHaveCount(10);
    }
  }
});

test('mobile admin navigation prioritizes tracking and puts quotes in More', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).locator('a')).toHaveText(['Tổng quan', 'Theo dõi', 'Báo cáo', 'Khách hàng', 'Thêm']);
  await page.goto('/them');
  await expect(page.getByRole('link', { name: 'Báo giá', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Báo giá đã lưu', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Cài đặt giá/ })).toBeVisible();
});

test('Escape closes the mobile + Thêm invite sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/settings');
  await page.getByRole('navigation', { name: 'Mục cài đặt' }).getByRole('button', { name: /Người dùng & vai trò/ }).click();
  await page.getByRole('button', { name: '+ Thêm' }).click();
  const role = page.locator('.user-invite-sheet > select');
  await expect(role).toBeVisible();
  expect(await role.evaluate((node: HTMLElement) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  const invite = page.locator('.user-invite-overlay-mobile .user-invite-sheet');
  await expect(invite).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(invite).toBeHidden();
});

test('desktop settings do not show mobile back button after switching tabs', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fixtureApi(page, 'admin');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Người dùng & vai trò' }).click();
  await expect(page.getByRole('button', { name: '← Quay lại Cài đặt' })).toBeHidden();
});

test('settings tabs remain horizontally scrollable at 768px', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await fixtureApi(page, 'admin');
  await page.goto('/settings');
  const tabs = page.locator('.settings-tabs');
  await expect(tabs).toBeVisible();
  const metrics = await tabs.evaluate((node: HTMLElement) => ({ client: node.clientWidth, scroll: node.scrollWidth, overflow: getComputedStyle(node).overflowX }));
  expect(metrics.overflow).toMatch(/auto|scroll/);
  expect(metrics.scroll).toBeGreaterThanOrEqual(metrics.client);
  await expect(tabs.getByRole('button', { name: 'Ghi chú hệ thống' })).toBeAttached();
});

test('mobile saved quote filter is dimmed, named, and dismissible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/bao-gia/da-luu');
  await page.getByRole('button', { name: /Bộ lọc/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Bộ lọc (0)' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Đóng' })).toContainText('✕');
  const backdrop = page.locator('.saved-filter-backdrop');
  const background = await backdrop.evaluate((node: HTMLElement) => getComputedStyle(node).backgroundColor);
  expect(background).toMatch(/rgba\(15, 23, 42, 0\.62\)/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('mobile customer filters are dimmed, counted, and dismissible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/leads');
  await page.getByRole('button', { name: /Bộ lọc/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Bộ lọc (0)' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Đóng' })).toContainText('✕');
  expect(await dialog.evaluate((node: HTMLElement) => getComputedStyle(node, '::after').backgroundColor)).toMatch(/rgba\(15, 23, 42, 0\.62\)/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('mobile tracked sales card text and quote total labels are at least 12px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/theo-doi-sales');
  const card = page.locator('.sales-tracking__card').first();
  if (await card.count()) {
    const sizes = await card.locator('*').evaluateAll((nodes: HTMLElement[]) => nodes.filter((node) => node.children.length === 0 && !!node.textContent?.trim()).map((node) => Number.parseFloat(getComputedStyle(node).fontSize)));
    expect(sizes.every((size) => size >= 12)).toBeTruthy();
  }
  await page.goto('/bao-gia');
  const totals = page.locator('.grand-total small, .grand-total>b');
  if (await totals.count()) {
    const sizes = await totals.evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => Number.parseFloat(getComputedStyle(node).fontSize)));
    expect(sizes.every((size) => size >= 12)).toBeTruthy();
  }
});

test('overview city and country have a comma separator on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtureApi(page, 'admin');
  await page.goto('/');
  const city = page.locator('.screen-card').filter({ has: page.getByRole('heading', { name: 'Khách theo thành phố' }) }).locator('.list__item').first();
  await expect(city).toContainText('Austin, Hoa Kỳ');
});
