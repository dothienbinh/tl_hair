import { expect, test } from '@playwright/test';

const longBody = Array.from({ length: 35 }, (_, index) => `English paragraph ${index + 1}: ${'This is a long template preview sentence. '.repeat(5)}`).join('\n\n');
const renderedBody = `${longBody}\n\nWebsite: https://example.com\nInstagram: https://instagram.com/example\nWhatsApp: +1 555 123 4567`;
const template = { _id: 'template-preview', name: 'Welcome Salon', channel: 'instagram', body: longBody, renderedBody, bodyVi: 'Xin chào salon', active: true, usageCount: 3, replyCount: 1 };

test('admin can preview a long template in a scrollable modal at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/backend/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'admin-preview', email: 'admin@example.test', name: 'Admin', role: 'admin', mustChangePassword: false } });
    if (path === '/api/message-templates') return route.fulfill({ json: [template] });
    if (path === '/api/users' || path === '/api/api-keys' || path === '/api/system-notes') return route.fulfill({ json: [] });
    if (path === '/api/settings') return route.fulfill({ json: {} });
    return route.fulfill({ json: [] });
  });

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Danh mục' }).click();
  const row = page.locator('.settings-row').filter({ hasText: 'Welcome Salon' }).first();
  await row.getByRole('button', { name: 'Xem' }).click();

  const dialog = page.getByRole('dialog', { name: 'Welcome Salon' });
  await expect(dialog).toContainText('Instagram');
  await expect(dialog).toContainText('Đang bật');
  await expect(dialog).toContainText('Nội dung tiếng Anh');
  await expect(dialog).toContainText('Website: https://example.com');
  await expect(dialog).toContainText('Instagram: https://instagram.com/example');
  await expect(dialog).toContainText('WhatsApp: +1 555 123 4567');
  await expect(dialog).toContainText('English paragraph 35');
  await expect(dialog).toContainText('Bản dịch tiếng Việt (chỉ admin)');
  await expect(dialog).toContainText('Xin chào salon');
  const metrics = await dialog.locator('.template-preview-content').evaluate((node) => ({ client: node.clientHeight, scroll: node.scrollHeight }));
  expect(metrics.scroll).toBeGreaterThan(metrics.client);
  await dialog.locator('.template-preview-content').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(dialog.getByRole('heading', { name: 'Welcome Salon' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Đóng' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await row.getByRole('button', { name: 'Xem' }).click();
  await expect(page.getByRole('dialog', { name: 'Welcome Salon' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
});

test('copying a template on lead detail copies the English body with contact footer', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/backend/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'admin-copy', email: 'admin@example.test', name: 'Admin', role: 'admin', mustChangePassword: false } });
    if (path === '/leads/copy-lead') return route.fulfill({ json: { _id: 'copy-lead', businessName: 'Copy Test Salon', status: 'contacted' } });
    if (path === '/leads/copy-lead/messages' || path === '/leads/copy-lead/status-history' || path === '/leads/copy-lead/orders' || path === '/leads/copy-lead/quotes' || path === '/leads/copy-lead/score-history') return route.fulfill({ json: [] });
    if (path === '/leads/first-contact-limits') return route.fulfill({ json: { channels: [] } });
    if (path === '/api/settings') return route.fulfill({ json: {} });
    if (path === '/api/message-templates') return route.fulfill({ json: [template] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/leads/copy-lead');
  await expect(page.getByRole('heading', { name: 'Copy Test Salon' })).toBeVisible();
  await page.getByLabel('Chọn mẫu tin').selectOption('template-preview');
  await page.getByRole('button', { name: 'Sao chép mẫu tin' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(renderedBody);
});
