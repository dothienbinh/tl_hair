import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const credentialFile = process.env.STAGING_CREDENTIALS_FILE || '/home/dothienbinh/tlhair/staging/STAGING_CREDENTIALS.txt';
test.skip(!existsSync(credentialFile), `Staging credentials are unavailable in ${credentialFile}`);
const credentials = (() => {
  if (!existsSync(credentialFile)) return [];
  const raw = readFileSync(credentialFile, 'utf8');
  const rows: Array<{ role: string; email: string; password: string }> = [];
  let current: Partial<{ role: string; email: string; password: string }> = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([^:#=]+)\s*[:=]\s*(.*?)\s*$/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    if (/admin|sales/.test(key) && !/email|password/.test(key)) {
      const email = match[2].match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
      const password = email ? match[2].replace(email, '').trim().replace(/^[|,;:\s/]+|[|,;:\s/]+$/g, '') : '';
      if (email && password) rows.push({ role: key.includes('admin') ? 'admin' : 'sales', email, password });
      continue;
    }
    if (/role|vai trò/.test(key)) current.role = match[2].toLowerCase();
    else if (/email|username|user/.test(key)) current.email = match[2];
    else if (/password|mật khẩu/.test(key)) current.password = match[2];
    if (current.role && current.email && current.password) {
      rows.push(current as { role: string; email: string; password: string });
      current = {};
    }
  }
  return rows;
})();

function account(role: 'admin' | 'sales') {
  const found = credentials.find((row) => row.role.includes(role));
  if (!found) throw new Error(`Staging ${role} credential is unavailable in ${credentialFile}`);
  return found;
}

async function login(page: Page, role: 'admin' | 'sales') {
  const user = account(role);
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((url) => !url.pathname.endsWith('/login'));
}

test('staging transaction: create synthetic lead, sales claims it, inspect detail and validate skip sheet', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/backend/api/vpn-check', (route) => route.fulfill({ json: { vpn: true, clientIp: '127.0.0.1' } }));
  await login(page, 'admin');

  const fixtureName = `E2E fixture ${Date.now()}`;
  const created = await page.request.post('/backend/leads', {
    data: { businessName: fixtureName, type: 'Hair salon', city: 'Austin', country: 'US', countryCode: 'US', website: `https://${fixtureName.toLowerCase().replaceAll(' ', '-')}.invalid`, email: `e2e-${Date.now()}@fixture.invalid`, phone: '+15125550188', whatsapp: '+15125550189', instagramUrl: `https://instagram.com/${fixtureName.toLowerCase().replaceAll(' ', '')}`, facebook: `https://facebook.com/${fixtureName.toLowerCase().replaceAll(' ', '')}`, address: '100 Test Street, Austin, TX', totalScore: 100, rating: 5, reviewsCount: 1000 },
  });
  expect(created.ok(), 'Admin API must create a synthetic staging fixture').toBeTruthy();
  const fixture = await created.json();
  expect(fixture._id).toBeTruthy();
  await page.request.post('/backend/auth/logout');

  await login(page, 'sales');
  const queueResponse = await page.request.get('/backend/api/queue');
  const queue = await queueResponse.json();
  console.log(`Staging queue response ${queueResponse.status()}; fields: ${Object.keys(queue || {}).join(', ')}; quota fields: ${Object.keys(queue?.quota || {}).join(', ')}; message: ${queue?.message || 'none'}`);
  console.log(`Staging sales queue: ${Array.isArray(queue?.leads) ? queue.leads.length : 0} leads; remaining quota: ${queue?.remaining ?? queue?.quota?.remaining ?? 'unknown'}`);
  console.log(`Synthetic fixture is claimable: ${Array.isArray(queue?.leads) && queue.leads.some((lead: any) => lead._id === fixture._id)}`);
  await page.goto('/leads');
  await page.getByPlaceholder('Tìm khách…').fill(fixtureName);
  const card = page.locator('.leads-mobile-card').filter({ hasText: fixtureName });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'Nhận khách' })).toBeVisible();
  await card.getByRole('button', { name: 'Nhận khách' }).click();
  await expect(card.getByRole('link', { name: 'Mở' })).toBeVisible();
  await expect(page).toHaveURL(/\/leads(?:\?|$)/);
  await card.getByRole('link', { name: 'Mở' }).click();
  await expect(page).toHaveURL(new RegExp(`/leads/${fixture._id}`));

  const tabs = page.locator('.lead-detail-tabs button');
  await expect(tabs).toHaveCount(5);
  for (const tabName of ['Tổng quan', /Trao đổi/, /Báo giá/, 'Đơn hàng', 'Ghi chú']) {
    const tab = page.getByRole('button', { name: tabName });
    await expect(tab).toBeVisible();
    await tab.click();
  }
  const actions = page.locator('.lead-mobile-actions');
  await expect(actions.getByRole('button', { name: 'Ghi tin' })).toBeVisible();
  await actions.getByRole('button', { name: 'Ghi tin' }).click();
  const compose = page.getByRole('dialog', { name: 'Ghi tin' });
  await expect(compose).toBeVisible();
  await expect(compose.getByLabel(/Ngày/)).toBeVisible();
  await expect(compose.getByLabel(/Giờ/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(compose).toBeHidden();

  await actions.getByRole('button', { name: 'Bỏ qua' }).click();
  const skip = page.getByRole('dialog', { name: 'Chuyển Bỏ qua' });
  await expect(skip).toBeVisible();
  await expect(skip.locator('.reason-options input[type="radio"]')).toHaveCount(4);
  await expect(skip.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  await skip.getByLabel('Khác').check();
  await expect(skip.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  await skip.getByRole('textbox', { name: 'Ghi chú *' }).fill('Synthetic e2e fixture; no customer contact');
  await expect(skip.getByRole('button', { name: 'Xác nhận' })).toBeEnabled();
  await skip.getByRole('button', { name: 'Hủy' }).click();
  await expect(skip).toBeHidden();

  await page.getByRole('button', { name: 'Ghi chú' }).click();
  await expect(page.locator('.lead-detail-sections [data-detail-tab="notes"]')).toBeVisible();
  await expect(page.locator('.lead-detail-sections [data-detail-tab="overview"]').first()).toBeHidden();
  await actions.getByRole('button', { name: 'Đổi trạng thái' }).click();
  const statusSheet = page.getByRole('dialog', { name: 'Đổi trạng thái' });
  await expect(statusSheet.locator('.lead-status-sheet__header button[aria-label="Đóng"]')).toBeVisible();
  await statusSheet.getByRole('button', { name: 'Không thành' }).click();
  await expect(page.getByRole('dialog', { name: 'Xác nhận đổi trạng thái' })).toBeVisible();
  await expect(page.getByText(/Chuyển khách sang trạng thái/)).toBeVisible();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByRole('dialog', { name: 'Đổi trạng thái' })).toBeVisible();
  await page.getByRole('button', { name: 'Không thành' }).click();
  await page.getByRole('button', { name: 'Xác nhận' }).click();
  const lostSheet = page.getByRole('dialog', { name: 'Chuyển Không thành' });
  await expect(lostSheet).toBeVisible();
  await lostSheet.getByRole('radio', { name: 'Sai đối tượng' }).check();
  await lostSheet.getByRole('button', { name: 'Xác nhận' }).click();
  await page.getByRole('button', { name: 'Tổng quan' }).click();
  await expect(page.locator('.detail-header').getByText('Không thành', { exact: true })).toBeVisible();
});

test('staging admin: mobile settings list, pricing labels and desktop invite form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'admin');
  await page.goto('/settings');
  const settingsList = page.getByRole('navigation', { name: 'Mục cài đặt' });
  await expect(settingsList.getByRole('button')).toHaveCount(10);
  await settingsList.getByRole('button', { name: /Người dùng & vai trò/ }).click();
  await expect(page.getByRole('button', { name: '← Quay lại Cài đặt' })).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Thêm' })).toBeVisible();
  await page.getByRole('button', { name: '+ Thêm' }).click();
  await expect(page.getByPlaceholder('Họ tên')).toBeVisible();
  const inviteSheet = page.locator('.user-invite-overlay-mobile .user-invite-sheet');
  await expect(inviteSheet).toBeVisible();
  const cancelInvite = inviteSheet.getByRole('button', { name: 'Huỷ' });
  await expect(cancelInvite).toBeInViewport();
  await cancelInvite.click({ force: true });
  await expect(inviteSheet).toBeHidden();
  await expect(page.getByPlaceholder('Họ tên')).toBeHidden();
  await page.getByRole('button', { name: '← Quay lại Cài đặt' }).click();
  await page.goto('/cai-dat-gia');
  await expect(page.getByText('Chỉ xem')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quay lại' })).toBeVisible();
  await page.getByRole('button', { name: 'Phụ phí' }).click();
  await expect(page.getByRole('heading', { name: 'Phụ phí' })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/settings');
  await page.locator('.settings-tabs').getByRole('button', { name: 'Người dùng & vai trò' }).click();
  await expect(page.getByPlaceholder('Họ tên')).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Thêm' })).toBeHidden();
});
