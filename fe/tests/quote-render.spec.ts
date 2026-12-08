import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const envFile = process.env.QUOTE_E2E_ENV_FILE;
const credentials = envFile && fs.existsSync(envFile) ? readCredentials(envFile) : null;
const baseURL = process.env.QUOTE_E2E_BASE_URL || 'http://localhost:3011';
const screenshots = path.resolve(process.cwd(), 'test-results/quote-render');

function readCredentials(file: string) {
  const values: Record<string, string> = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(EMAIL|PASSWORD)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values.EMAIL && values.PASSWORD ? { email: values.EMAIL, password: values.PASSWORD } : null;
}

async function login(page: Page) {
  test.skip(!envFile || !credentials, 'Set QUOTE_E2E_ENV_FILE to a file containing EMAIL and PASSWORD.');
  await page.goto(`${baseURL}/login`);
  await page.getByLabel('Địa chỉ email').fill(credentials!.email);
  await page.getByLabel('Mật khẩu').fill(credentials!.password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  if (new URL(page.url()).pathname === '/change-password') {
    test.skip(true, 'This account requires a forced password change; no password was changed.');
  }
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}\n${error.stack || ''}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function openQuote(page: Page, route: string, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto(`${baseURL}${route}`);
  if (route === '/bao-gia/da-luu') {
    await expect(page.getByRole('heading', { name: 'Báo giá đã lưu' })).toBeVisible();
  } else {
    await expect(page.getByRole('heading', { name: 'Báo giá đơn hàng' })).toBeVisible();
  }
}

test('quote routes render without client errors on desktop and mobile', async ({ page }) => {
  const errors = collectErrors(page);
  await login(page);
  fs.mkdirSync(screenshots, { recursive: true });

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    for (const route of ['/bao-gia', '/bao-gia/da-luu']) {
      await openQuote(page, route, viewport);
      await page.screenshot({ path: path.join(screenshots, `${viewport.width}-${route === '/bao-gia' ? 'quote' : 'saved'}.png`), fullPage: true });
      expect(errors, `${route} at ${viewport.width}px`).toEqual([]);
    }
  }
});

test('mobile country list clears the sidebar, stays in the viewport, and selects a country', async ({ page }) => {
  const errors = collectErrors(page);
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL}/bao-gia`);
  const country = page.getByRole('combobox', { name: /Quốc gia nhận/ });
  await expect(country).toBeVisible();
  await country.fill('Ni');
  const list = page.getByRole('listbox', { name: 'Gợi ý quốc gia' });
  await expect(list).toBeVisible();
  const geometry = await page.evaluate(() => {
    const listElement = document.querySelector<HTMLElement>('[role="listbox"][aria-label="Gợi ý quốc gia"]')!;
    const sidebar = document.querySelector<HTMLElement>('.sidebar')!;
    const rect = listElement.getBoundingClientRect();
    const sidebarRect = sidebar.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 20));
    return { left: rect.left, right: rect.right, sidebarRight: sidebarRect.right, width: window.innerWidth, top: rect.top, hitInsideList: !!hit && listElement.contains(hit) };
  });
  expect(geometry.left).toBeGreaterThanOrEqual(geometry.sidebarRight);
  expect(geometry.right).toBeLessThanOrEqual(geometry.width - 8);
  expect(geometry.hitInsideList).toBe(true);
  fs.mkdirSync(screenshots, { recursive: true });
  await page.screenshot({ path: path.join(screenshots, '390-quote-dropdown.png'), fullPage: true });
  await list.getByRole('option', { name: /Nigeria · NG/ }).click();
  await expect(country).toHaveValue(/Nigeria/);
  expect(errors).toEqual([]);
});

test('country changes preserve a valid Weft calculation and selection across quote tabs', async ({ page }) => {
  const errors = collectErrors(page);
  const badCalculations: number[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith('/api/quotes/calculate') && response.status() === 400) badCalculations.push(response.status());
  });
  await login(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseURL}/bao-gia`);
  const country = page.getByRole('combobox', { name: /Quốc gia nhận/ });
  await country.fill('US');
  await page.locator('[role="option"]').filter({ hasText: '· US' }).first().click();
  await page.getByRole('button', { name: 'Thêm sản phẩm' }).first().click();
  const product = page.locator('.quote-item').first().getByLabel('Sản phẩm');
  await product.selectOption('3|weft');
  const color = page.locator('.quote-item').first().getByLabel('Màu sắc');
  const colorOptions = await color.locator('option').allTextContents();
  const colorChoice = colorOptions.find((label) => label.includes('Màu #2–#18') || label.includes('Màu sáng'));
  expect(colorChoice).toBeTruthy();
  await color.selectOption({ label: colorChoice! });
  expect(await color.inputValue()).toMatch(/color/);
  await expect.poll(() => page.locator('.quote-item').first().locator('select').count()).toBeGreaterThan(0);

  await country.fill('Nigeria');
  await page.getByRole('option', { name: /Nigeria · NG/ }).click();
  await page.waitForTimeout(900);
  await expect(page.locator('.quote-item').first().getByLabel('Màu sắc')).toHaveValue('');
  expect(badCalculations).toEqual([]);
  await expect(page.locator('.quote-summary .quote-error')).toHaveCount(0);
  expect(errors).toEqual([]);

  await page.getByRole('button', { name: 'Báo giá đã lưu', exact: true }).click();
  await expect(page).toHaveURL(/\/bao-gia\/da-luu/);
  await page.getByRole('button', { name: 'Tính báo giá', exact: true }).click();
  await expect(page).toHaveURL(/\/bao-gia(?:\?.*)?$/);
  await expect(country).toHaveValue(/Nigeria/);
  expect(errors).toEqual([]);
});
