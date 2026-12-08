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

test('live quote prices, product payloads, and market option round trips stay correct', async ({ page }) => {
  const errors = collectErrors(page);
  const badCalculations: number[] = [];
  const calculations: Array<{ payload: any; response: any }> = [];
  page.on('response', (response) => {
    if (!new URL(response.url()).pathname.endsWith('/api/quotes/calculate')) return;
    if (response.status() === 400) badCalculations.push(response.status());
    if (response.ok()) void response.json().then((body) => calculations.push({ payload: response.request().postDataJSON(), response: body }));
  });
  await login(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseURL}/bao-gia`);
  const country = page.getByRole('combobox', { name: /Quốc gia nhận/ });
  await page.getByRole('button', { name: 'Thêm sản phẩm' }).first().click();
  const line = page.locator('.quote-item').first();
  const product = line.getByLabel('Sản phẩm');
  const waitPrice = async (price: string) => expect.poll(() => line.locator('.quote-calculation').textContent(), { timeout: 15000 }).toContain(price);
  const lastCalculation = (predicate: (entry: {payload:any;response:any}) => boolean) => [...calculations].reverse().find(predicate);
  const chooseCountry = async (query: string, label: RegExp) => {
    await country.fill(query);
    await page.getByRole('option', { name: label }).click();
  };
  await expect(country).toHaveValue(/Hoa Kỳ/);
  await line.getByLabel('Hạng').first().selectOption('Double Drawn');
  await line.getByLabel('Chiều dài').selectOption('20');
  await line.getByLabel('Số lượng').fill('1');
  await line.getByLabel('Đơn vị').selectOption('kg');
  await waitPrice('$578.00');
  const bulkDefault = lastCalculation((x) => x.response.lines?.[0]?.product === 'bulk' && x.response.lines?.[0]?.lineTotal === 578);
  expect(bulkDefault).toBeTruthy();
  await line.getByLabel('Kiểu tóc').selectOption('bulk-curly');
  await line.getByLabel('Kiểu nối').selectOption('bulk-tape');
  await waitPrice('$708.00');
  const bulkTapeCurly = lastCalculation((x) => x.response.lines?.[0]?.product === 'bulk'
    && x.response.lines?.[0]?.lineTotal === 708
    && x.payload.items?.[0]?.options?.includes('bulk-tape')
    && x.payload.items?.[0]?.options?.includes('bulk-curly'));
  expect(bulkTapeCurly?.payload.items?.[0]?.options).toEqual(expect.arrayContaining(['bulk-tape', 'bulk-curly']));

  const bulkColor = line.getByLabel('Màu sắc');
  const usBulkColorKeys = await bulkColor.locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value).filter((value) => value.startsWith('bulk-color-')));
  if (usBulkColorKeys.length) {
    const results: string[] = [];
    for (const colorKey of usBulkColorKeys) {
      await bulkColor.selectOption(colorKey);
      await chooseCountry('Nigeria', /Nigeria · NG/);
      await waitPrice('=');
      const nigeriaBulkColorKeys = await line.getByLabel('Màu sắc').locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
      if (!nigeriaBulkColorKeys.includes(colorKey)) {
        await expect(line.locator('.quote-warning').filter({ hasText: 'Đã bỏ phụ phí màu vì không áp dụng ở nhóm giá này' })).toBeVisible();
        results.push(`${colorKey}: no equivalent; notice appeared`);
      } else {
        results.push(`${colorKey}: equivalent available`);
      }
      await chooseCountry('US', /Hoa Kỳ · US/);
      await waitPrice('=');
    }
    console.log(`Catalog color round trips: ${results.join('; ')}`);
  }

  await product.selectOption('3|weft');
  await line.getByLabel('Hạng').first().selectOption('Double Drawn');
  await line.getByLabel('Chiều dài').selectOption('20');
  await line.getByLabel('Số lượng').fill('1');
  await line.getByLabel('Đơn vị').selectOption('kg');
  await waitPrice('=');
  await expect(page.locator('.summary-lines')).toContainText('Tóc Weft');
  await expect(line).not.toContainText('Tóc may thành mành');
  await expect(line).not.toContainText('Màu sáng #24, #613, #60, #1001');
  const usWeft = lastCalculation((x) => x.response.lines?.[0]?.product === 'weft' && x.response.lines?.[0]?.table === 3 && x.response.lines?.[0]?.lineTotal === 648);
  expect(usWeft).toBeTruthy();
  expect(usWeft?.payload.items?.[0]).toMatchObject({ table: 3, product: 'weft', grade: 'Double Drawn', lengthInch: 20, quantity: 1, unit: 'kg' });

  await chooseCountry('Nigeria', /Nigeria · NG/);
  await line.getByLabel('Số lượng').fill('300');
  await line.getByLabel('Đơn vị').selectOption('g');
  const color = line.getByLabel('Màu sắc');
  await color.selectOption('weft-color-light');
  await waitPrice('=');
  const ngInitial = lastCalculation((x) => x.response.country === 'NG' && x.response.lines?.[0]?.product === 'weft');
  expect(ngInitial?.response.lines?.[0]).toMatchObject({ table: 3, grade: 'Double Drawn', lengthInch: 20, quantity: 300, unit: 'g', lineTotal: 165 });
  expect(ngInitial?.payload.items?.[0]?.options).toContain('weft-color-light');

  const roundTripUs: number[] = [];
  for (let cycle = 0; cycle < 4; cycle += 1) {
    await chooseCountry('US', /Hoa Kỳ · US/);
    await waitPrice('=');
    await expect(line.getByLabel('Màu sắc')).toHaveValue('bulk-color-light');
    const usCycle = lastCalculation((x) => x.response.country === 'US' && x.response.lines?.[0]?.product === 'weft' && x.payload.items?.[0]?.options?.includes('bulk-color-light'));
    if (usCycle) roundTripUs.push(usCycle.response.lines[0].lineTotal);
    await chooseCountry('Nigeria', /Nigeria · NG/);
    await waitPrice('=');
    await expect(line.getByLabel('Màu sắc')).toHaveValue('weft-color-light');
  }
  const ngFinal = lastCalculation((x) => x.response.country === 'NG' && x.response.lines?.[0]?.product === 'weft');
  expect(ngFinal?.response.lines?.[0]?.lineTotal).toBe(165);
  expect(ngFinal?.payload.items?.[0]?.options).toContain('weft-color-light');
  expect(badCalculations).toEqual([]);
  await expect(page.locator('.quote-summary .quote-error')).toHaveCount(0);
  expect(errors).toEqual([]);

  const account = path.basename(envFile || 'unknown').includes('pda') ? 'Admin' : 'Sales';
  const report = path.join(screenshots, 'RESULT-v8.md');
  fs.mkdirSync(screenshots, { recursive: true });
  const money = (value: number | undefined) => `$${(value || 0).toFixed(2)}`;
  const prices = [
    bulkDefault?.response.lines?.[0]?.lineTotal,
    bulkTapeCurly?.response.lines?.[0]?.lineTotal,
    usWeft?.response.lines?.[0]?.lineTotal,
    ngInitial?.response.lines?.[0]?.lineTotal,
  ];
  fs.appendFileSync(report, [
    `\n## ${account}`,
    '',
    '| Scenario | Market | Exact line price observed |',
    '|---|---|---:|',
    `| Bulk Double Drawn 20" 1 kg | US | ${money(prices[0])} |`,
    `| Bulk Double Drawn 20" 1 kg + Tape + Curly | US | ${money(prices[1])} |`,
    `| Weft Double Drawn 20" 1 kg | US | ${money(prices[2])} |`,
    `| Weft Double Drawn 20" 300 g #613 | Nigeria | ${money(prices[3])} |`,
    ...roundTripUs.map((price, index) => `| Weft Double Drawn 20" 300 g #613 · round trip ${index + 1} | US | ${money(price)} |`),
    '',
    `Round-trip Nigerian result after four US↔Nigeria cycles: $${(ngFinal?.response.lines?.[0]?.lineTotal || 0).toFixed(2)} with option \`${ngFinal?.payload.items?.[0]?.options?.join(', ') || ''}\`.`,
    '',
  ].join('\n'));
  expect(bulkDefault?.response.lines?.[0]?.lineTotal).toBe(578);
  expect(bulkTapeCurly?.response.lines?.[0]?.lineTotal).toBe(708);
  expect(usWeft?.response.lines?.[0]?.lineTotal).toBe(648);
  expect(ngInitial?.response.lines?.[0]?.lineTotal).toBe(165);
  expect(roundTripUs).toEqual([224.4, 224.4, 224.4, 224.4]);
});
