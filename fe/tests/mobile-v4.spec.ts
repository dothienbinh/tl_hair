import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const credentialFile = process.env.STAGING_CREDENTIALS_FILE || '/home/dothienbinh/tlhair/staging/STAGING_CREDENTIALS.txt';
test.skip(!existsSync(credentialFile), `Staging credentials are unavailable in ${credentialFile}`);
const screenshotRoot = process.env.MOBILE_SCREENSHOT_DIR || '/tmp/screenshots-mobile-v6';

function loadCredentials() {
  if (!existsSync(credentialFile)) return [];
  const raw = readFileSync(credentialFile, 'utf8');
  try {
    const json = JSON.parse(raw);
    const rows = Array.isArray(json) ? json : Object.values(json).flatMap((x: any) => Array.isArray(x) ? x : [x]);
    return rows.map((x: any) => ({ role: String(x.role || x.account || ''), email: String(x.email || x.username || ''), password: String(x.password || '') }));
  } catch {
    const rows: Array<{ role: string; email: string; password: string }> = [];
    let current: any = {};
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
      if (current.email && current.password) { rows.push(current); current = {}; }
    }
    if (current.email && current.password) rows.push(current);
    return rows;
  }
}

const credentials = loadCredentials();
function account(role: 'admin' | 'sales') {
  const found = credentials.find((x) => x.role.includes(role));
  if (!found?.email || !found.password) throw new Error(`Missing ${role} test account in ${credentialFile}`);
  return found;
}

async function login(page: Page, role: 'admin' | 'sales') {
  const user = account(role);
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/mật khẩu|password/i).fill(user.password);
  await page.getByRole('button', { name: /đăng nhập/i }).click();
  await page.waitForURL((url) => !url.pathname.endsWith('/login'), { timeout: 15000 });
}

const screens = [
  ['tong-quan', '/'], ['khach-hang', '/leads'], ['bao-gia', '/bao-gia'],
  ['bao-gia-da-luu', '/bao-gia/da-luu'], ['theo-doi-sales', '/theo-doi-sales'],
  ['mau-tin', '/mau-tin'], ['crawl-history', '/crawl-history'], ['khu-luu-tru', '/assets'],
  ['cai-dat', '/settings'], ['cai-dat-gia', '/cai-dat-gia'], ['bao-cao', '/reports'],
  ['them', '/them'], ['doi-mat-khau', '/change-password'],
] as const;

test.describe('mobile v4 staging acceptance matrix', () => {
  test.setTimeout(240_000);
  for (const role of ['admin', 'sales'] as const) {
    test(`${role}: routes, responsive widths, screenshots and horizontal overflow`, async ({ page }) => {
      for (const width of [360, 390, 430]) {
        await page.setViewportSize({ width, height: 844 });
        await login(page, role);
        for (const [name, route] of screens) {
          if (name === 'cai-dat-gia' && role !== 'admin') continue;
          if (name === 'bao-cao' && role !== 'admin') continue;
          await page.goto(route);
          await page.waitForLoadState('domcontentloaded');
          await page.waitForTimeout(250);
          const folder = path.join(screenshotRoot, role);
          await mkdir(folder, { recursive: true });
          await page.screenshot({ path: path.join(folder, `${name}-${width}.png`), fullPage: true, animations: 'disabled' });
          const metrics = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
          expect(metrics.scroll, `${role} ${name} at ${width}px horizontal overflow`).toBeLessThanOrEqual(metrics.client);
          const controls = page.locator('input:visible, select:visible, textarea:visible');
          for (let index = 0; index < await controls.count(); index++) {
            expect(await controls.nth(index).evaluate((el) => getComputedStyle(el).fontSize), `${name} input font size`).toMatch(/^(1[6-9]|[2-9]\d)px$/);
          }
        }
      }
    });
  }

  test('admin pricing settings is read-only at 720px and below; desktop remains editable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); await login(page, 'admin');
    for (const width of [360, 390, 430, 720, 768, 1023]) {
      await page.setViewportSize({ width, height: 844 }); await page.goto('/cai-dat-gia');
      if (width <= 720) {
        await expect(page.getByText('Chỉnh sửa bảng giá chỉ thực hiện trên máy tính')).toBeVisible();
        await expect(page.getByRole('link', { name: 'Mở Báo giá' })).toBeVisible();
        const tabs = page.locator('.pricing-readonly__tabs button');
        await expect(tabs).toHaveCount(8);
        await expect(page.locator('input:visible,select:visible,textarea:visible')).toHaveCount(0);
        for (let index = 0; index < 8; index++) { await tabs.nth(index).click(); await expect(tabs.nth(index)).toHaveClass(/is-active/); }
      } else {
        await expect(page.locator('.pricing-page')).toBeVisible();
        await expect(page.locator('.price-grid input').first()).toBeVisible();
      }
    }
  });

  test('sales lead action sheets stay reachable on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/backend/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
      const json = (body: unknown) => route.fulfill({ json: body });
      if (path === '/auth/me') return json({ id: 'sales-test', email: 'sales@example.test', name: 'Test Sales', role: 'sales_lead', mustChangePassword: false });
      if (path === '/api/settings/sales-active') return json({ salesActive: true });
      if (path === '/api/vpn-check') return json({ vpn: true, clientIp: '127.0.0.1' });
      if (path === '/leads/fixture') return json({ _id: 'fixture', businessName: 'Salon Fixture', status: 'new', ownerId: 'sales-test', ownerLabel: 'Test Sales', country: 'US', city: 'Austin', canClaim: false, inQueue: false });
      if (path.startsWith('/leads/fixture/')) return json([]);
      return json([]);
    });
    await page.goto('/leads/fixture');
    const actions = page.locator('.lead-mobile-actions');
    await actions.getByRole('button', { name: 'Ghi tin' }).click();
    await expect(page.getByRole('dialog', { name: 'Ghi tin' })).toBeVisible();
    await page.keyboard.press('Escape');
    await actions.getByRole('button', { name: 'Bỏ qua' }).click();
    await expect(page.getByRole('dialog', { name: 'Chuyển Bỏ qua' })).toBeVisible();
    await expect(page.locator('.reason-options input[type="radio"]')).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
    await page.keyboard.press('Escape');
  });

  test('admin and sales desktop breakpoint layout at 768, 1024, 1280 and 1440px', async ({ page }) => {
    for (const role of ['admin', 'sales'] as const) {
      await page.setViewportSize({ width: 390, height: 844 }); await login(page, role);
      for (const width of [720, 721, 768, 1023, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const [name, route] of screens) {
          if (name === 'cai-dat-gia' && role !== 'admin') continue;
          if (name === 'bao-cao' && role !== 'admin') continue;
          await page.goto(route); await page.waitForLoadState('domcontentloaded');
          const folder = path.join(screenshotRoot, role); await mkdir(folder, { recursive: true });
          await page.screenshot({ path: path.join(folder, `${name}-${width}.png`), fullPage: true, animations: 'disabled' });
          const metrics = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
          expect(metrics.scroll, `${role} ${name} at ${width}px horizontal overflow`).toBeLessThanOrEqual(metrics.client);
        }
      }
    }
  });
});
