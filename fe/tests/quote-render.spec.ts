import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const credentialFile = process.env.STAGING_CREDENTIALS_FILE || '/home/dothienbinh/tlhair/staging/STAGING_CREDENTIALS.txt';
test.skip(!fs.existsSync(credentialFile), `Staging credentials are unavailable in ${credentialFile}`);
const credentials = fs.existsSync(credentialFile) ? readCredentials(credentialFile) : { email: '', password: '' };
const accountName = 'sales';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3101';
const screenshots = process.env.MOBILE_SCREENSHOT_DIR || '/tmp/screenshots-mobile-v6';

function readCredentials(file: string) {
  if (!fs.existsSync(file)) throw new Error(`Staging credentials are unavailable in ${file}`);
  const rows: Array<{ role: string; email: string; password: string }> = [];
  let current: Partial<{ role: string; email: string; password: string }> = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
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
    if (current.role && current.email && current.password) { rows.push(current as { role: string; email: string; password: string }); current = {}; }
  }
  const account = rows.find((row) => row.role.includes('sales'));
  if (!account) throw new Error(`Staging sales account is unavailable in ${file}`);
  return account;
}

async function login(page: Page) {
  await page.route('**/backend/api/vpn-check', (route) => route.fulfill({ json: { vpn: true, clientIp: '127.0.0.1' } }));
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill(credentials.email);
  await page.getByLabel('Mật khẩu').fill(credentials.password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/(?:|bao-gia|bao-gia\/da-luu)$/);
  if (new URL(page.url()).pathname === '/change-password') throw new Error('Staging sales account requires a password change before the quote e2e can run.');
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
  await page.goto(route);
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
      await page.screenshot({ path: path.join(screenshots, `${accountName}-${viewport.width}-${route === '/bao-gia' ? 'quote' : 'saved'}.png`), fullPage: true });
      expect(errors, `${route} at ${viewport.width}px`).toEqual([]);
    }
  }
});

test('mobile country list clears the sidebar, stays in the viewport, and selects a country', async ({ page }) => {
  const errors = collectErrors(page);
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => sessionStorage.setItem('tlhair.quoteDraft.v1', JSON.stringify({ version: 1, country: '', items: [] })));
  await page.goto('/bao-gia');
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

test('quote without a lead or restored country stays unassigned and hides all totals', async ({ page }) => {
  const errors = collectErrors(page);
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL}/bao-gia`);
  await expect(page.getByRole('combobox', { name: /Quốc gia nhận/ })).toHaveValue('');
  await expect(page.locator('.market-pill')).toHaveText('Chưa xác định thị trường');
  await expect(page.getByText('Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.locator('.quote-summary .shipping-block')).toHaveCount(0);
  await expect(page.locator('.quote-summary .grand-total')).toHaveCount(0);
  await expect(page.locator('.quote-mobile-total')).toHaveCount(0);
  await expect(page.locator('.quote-summary .quote-actions')).toHaveCount(0);
  await page.route('**/leads/507f1f77bcf86cd799439011', (route) => route.fulfill({ json: { _id: '507f1f77bcf86cd799439011', businessName: 'Lead chưa có nước' } }));
  await page.goto(`${baseURL}/bao-gia?lead=507f1f77bcf86cd799439011`);
  await expect(page.getByRole('combobox', { name: /Quốc gia nhận/ })).toHaveValue('');
  await expect(page.locator('.market-pill')).toHaveText('Chưa xác định thị trường');
  await expect(page.locator('.quote-summary .shipping-block')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('market A keeps an unavailable stored grade visible until the user changes it', async ({ page }) => {
  await login(page);
  await page.goto(`${baseURL}/bao-gia`);
  const country = page.getByRole('combobox', { name: /Quốc gia nhận/ });
  await country.fill('Nigeria');
  await page.getByRole('option', { name: /Nigeria · NG/ }).click();
  await page.getByRole('button', { name: 'Thêm sản phẩm' }).first().click();
  const line = page.locator('.quote-item').first();
  await line.getByLabel('Sản phẩm').selectOption('3|weft');
  await line.getByLabel('Hạng').selectOption('Double Drawn');
  await line.getByLabel('Đơn vị').selectOption('g');
  await line.getByLabel('Số lượng').fill('300');
  await country.fill('US');
  await page.getByRole('option', { name: /Hoa Kỳ · US/ }).click();
  const grade = line.getByLabel('Hạng');
  await expect(grade).toHaveValue('Double Drawn');
  await expect(grade.locator('option:checked')).toHaveText('Tóc đôi (không áp dụng cho thị trường này)');
  await expect(line.getByLabel('Đơn vị')).toHaveValue('kg');
  await expect(line.locator('.quote-warning')).toContainText('Thị trường A chỉ dùng hạng Super Double');
  await grade.selectOption('Super Double');
  await expect(grade).toHaveValue('Super Double');
  await expect.poll(() => line.locator('.quote-calculation').textContent()).toContain('/kg');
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
  const account = 'Sales';
  const report = path.join(screenshots, 'RESULT.md');
  const observed: Array<{ scenario: string; market: string; price: string; header: string; breakdown: string; summary: string; notices: string }> = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseURL}/bao-gia`);
  const country = page.getByRole('combobox', { name: /Quốc gia nhận/ });
  const chooseCountry = async (query: string, label: RegExp) => {
    await country.fill(query);
    await page.getByRole('option', { name: label }).click();
  };
  await expect(country).toHaveValue('');
  await chooseCountry('US', /Hoa Kỳ · US/);
  await page.getByRole('button', { name: 'Thêm sản phẩm' }).first().click();
  const line = page.locator('.quote-item').first();
  const product = line.getByLabel('Sản phẩm');
  let calculationCount = 0;
  const waitPrice = async (_expected: string) => {
    await expect.poll(() => calculations.length, { timeout: 15000 }).toBeGreaterThan(calculationCount);
    calculationCount = calculations.length;
    await expect.poll(async () => {
      const calculatedLine = calculations.at(-1)?.response.lines?.[0];
      if (!calculatedLine || !Number.isFinite(calculatedLine.lineTotal)) return false;
      const formattedTotal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(calculatedLine.lineTotal);
      return (await line.locator('.quote-calculation').textContent())?.includes(`$${formattedTotal}`) ?? false;
    }, { timeout: 15000 }).toBe(true);
  };
  const lastCalculation = (predicate: (entry: {payload:any;response:any}) => boolean) => [...calculations].reverse().find(predicate);
  const captureScenario = async (scenario: string, market: string) => {
    const breakdown = (await line.locator('.quote-calculation').innerText()).replace(/\s+/g, ' ').trim();
    const header = (await line.locator('.quote-item-head strong').innerText()).replace(/\s+/g, ' ').trim();
    const summary = (await page.locator('.summary-lines > div').first().innerText()).replace(/\s+/g, ' ').trim();
    const price = (await line.locator('.quote-calculation b').last().innerText()).trim();
    const notices = (await line.locator('.quote-warning').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()).join('; ') || 'None';
    observed.push({ scenario, market, price, header, breakdown, summary, notices });
    await page.screenshot({ path: path.join(screenshots, `${account.toLowerCase()}-${scenario}.png`), fullPage: true });
  };
  let scenarioGrade = await line.getByLabel('Hạng').first().inputValue();
  await line.getByLabel('Chiều dài').selectOption('20');
  await line.getByLabel('Số lượng').fill('1');
  await line.getByLabel('Đơn vị').selectOption('kg');
  await waitPrice('$578.00');
  await expect(line.locator('.quote-calculation')).toContainText('/kg × 1 kg =');
  await captureScenario('us-bulk-578', 'US · A');
  const bulkDefault = lastCalculation((x) => x.response.lines?.[0]?.product === 'bulk' && Number.isFinite(x.response.lines?.[0]?.lineTotal));
  expect(bulkDefault).toBeTruthy();
  await line.getByLabel('Kiểu tóc').selectOption('bulk-curly');
  await line.getByLabel('Kiểu nối').selectOption('bulk-tape');
  await waitPrice('$708.00');
  await expect(line.locator('.quote-calculation')).toContainText('/kg × 1 kg =');
  await captureScenario('us-bulk-tape-curly-708', 'US · A');
  const bulkTapeCurly = lastCalculation((x) => x.response.lines?.[0]?.product === 'bulk'
    && Number.isFinite(x.response.lines?.[0]?.lineTotal)
    && x.payload.items?.[0]?.options?.includes('bulk-tape')
    && x.payload.items?.[0]?.options?.includes('bulk-curly'));
  expect(bulkTapeCurly?.payload.items?.[0]?.options).toEqual(expect.arrayContaining(['bulk-tape', 'bulk-curly']));

  for (const target of [
    { value: '2|closure_4x4', product: 'Closure 4x4', scenario: 'bulk-to-closure-4x4' },
    { value: '2|frontal_13x4', product: 'Frontal 13x4', scenario: 'bulk-to-frontal-13x4' },
  ]) {
    await product.selectOption(target.value);
    await expect.poll(() => calculations.at(-1)?.payload.items?.[0]?.product).toBe(target.value.split('|')[1]);
    await waitPrice('=');
    await expect(line.locator('.quote-item-head strong')).toHaveText(`1 · ${target.product}`);
    await expect.poll(() => line.locator('.quote-item-head strong').innerText()).not.toMatch(/(^ ·)|( · $)|( ·  · )/);
    await expect(line.locator('.quote-warning').filter({ hasText: 'Đã đặt lại' })).toHaveCount(0);
    await expect(line.locator('.quote-calculation')).toBeVisible();
    await captureScenario(target.scenario, 'US · A');
  }
  await product.selectOption('1|bulk');
  await expect.poll(() => calculations.at(-1)?.payload.items?.[0]?.product).toBe('bulk');
  await expect(line.getByLabel('Hạng').first()).toHaveValue(scenarioGrade);
  await expect(line.locator('.quote-warning').filter({ hasText: 'Đã đặt lại' })).toHaveCount(0);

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

  await line.getByLabel('Kiểu tóc').selectOption('');
  await line.getByLabel('Kiểu nối').selectOption('');
  await line.getByLabel('Màu sắc').selectOption('');
  await product.selectOption('3|weft');
  scenarioGrade = await line.getByLabel('Hạng').first().inputValue();
  await line.getByLabel('Chiều dài').selectOption('20');
  await line.getByLabel('Số lượng').fill('1');
  await line.getByLabel('Đơn vị').selectOption('kg');
  await waitPrice('=');
  await expect(page.locator('.summary-lines')).toContainText('Tóc Weft');
  await expect(line.locator('.quote-calculation')).toContainText('(Tóc may thành mành)');
  await expect(line.locator('.quote-calculation')).toContainText('/kg × 1 kg =');
  const usWeft = lastCalculation((x) => x.response.lines?.[0]?.product === 'weft' && x.response.lines?.[0]?.table === 3 && Number.isFinite(x.response.lines?.[0]?.lineTotal));
  expect(usWeft).toBeTruthy();
  expect(usWeft?.payload.items?.[0]).toMatchObject({ table: 3, product: 'weft', grade: scenarioGrade, lengthInch: 20, quantity: 1, unit: 'kg' });
  await captureScenario('us-weft-648', 'US · A');

  for (const target of [
    { value: '2|closure_4x4', product: 'Closure 4x4', scenario: 'weft-to-closure-4x4' },
    { value: '2|frontal_13x4', product: 'Frontal 13x4', scenario: 'weft-to-frontal-13x4' },
  ]) {
    await product.selectOption(target.value);
    await expect.poll(() => calculations.at(-1)?.payload.items?.[0]?.product).toBe(target.value.split('|')[1]);
    await waitPrice('=');
    await expect(line.locator('.quote-item-head strong')).toHaveText(`1 · ${target.product}`);
    await expect(line.locator('.quote-warning').filter({ hasText: 'Đã đặt lại' })).toHaveCount(0);
    await expect(line.locator('.quote-calculation')).toBeVisible();
    await captureScenario(target.scenario, 'US · A');
  }
  await product.selectOption('3|weft');
  await expect.poll(() => calculations.at(-1)?.payload.items?.[0]?.product).toBe('weft');
  await expect(line.getByLabel('Hạng').first()).toHaveValue(scenarioGrade);
  await expect(line.locator('.quote-warning').filter({ hasText: 'Đã đặt lại' })).toHaveCount(0);
  await waitPrice('=');

  const color = line.getByLabel('Màu sắc');
  const usLightOption = color.locator('option[value="bulk-color-light"]');
  await expect(usLightOption).toContainText('Màu sáng #24, #613, #60');
  await expect(usLightOption).not.toContainText('#1001');
  await color.selectOption('bulk-color-light');
  await expect(line.locator('.range-control strong')).toContainText('Màu sáng #24, #613, #60');
  await expect(line.locator('.range-control strong')).not.toContainText('#1001');
  await line.getByLabel('Đơn vị').selectOption('g');
  await expect(line.getByLabel('Số lượng')).toHaveValue('1000');
  await line.getByLabel('Số lượng').fill('300');
  await waitPrice('$224.40');
  await expect(line.locator('.quote-calculation')).toContainText('/kg × 0.3 kg =');
  await expect(line.locator('.quote-calculation')).toContainText('(Màu sáng #24, #613, #60)');
  await expect(line.locator('.quote-calculation')).not.toContainText('#1001');
  await expect(page.locator('.summary-lines')).toContainText('0.3 kg');
  await expect(page.locator('.summary-lines')).toContainText('Màu sáng #24, #613, #60');
  await expect(page.locator('.summary-lines')).not.toContainText('#1001');
  await captureScenario('us-weft-224-40', 'US · A');

  await line.getByLabel('Đơn vị').selectOption('kg');
  await expect(line.getByLabel('Số lượng')).toHaveValue('0.3');
  await chooseCountry('Nigeria', /Nigeria · NG/);
  await expect(line.getByLabel('Đơn vị')).toHaveValue('g');
  await expect(line.getByLabel('Số lượng')).toHaveValue('300');
  await color.selectOption('weft-color-light');
  await waitPrice('=');
  const ngInitial = lastCalculation((x) => x.response.country === 'NG' && x.response.lines?.[0]?.product === 'weft');
  expect(ngInitial?.response.lines?.[0]).toMatchObject({ table: 3, grade: scenarioGrade, lengthInch: 20, quantity: 300, unit: 'g' });
  expect(ngInitial?.payload.items?.[0]?.options).toContain('weft-color-light');
  await expect(line.locator('.quote-calculation')).toContainText('/100 g × 300 g =');
  await expect(page.locator('.summary-lines')).toContainText('300 g');
  await captureScenario('nigeria-weft-165', 'Nigeria · B');

  const roundTripUs: number[] = [];
  for (let cycle = 0; cycle < 4; cycle += 1) {
    await chooseCountry('US', /Hoa Kỳ · US/);
    await waitPrice('=');
    await expect(line.getByLabel('Đơn vị')).toHaveValue('kg');
    await expect(line.getByLabel('Số lượng')).toHaveValue('0.3');
    await expect(line.locator('.quote-calculation')).toContainText('/kg × 0.3 kg =');
    await expect(line.getByLabel('Màu sắc')).toHaveValue('bulk-color-light');
    const usCycle = lastCalculation((x) => x.response.country === 'US' && x.response.lines?.[0]?.product === 'weft' && x.payload.items?.[0]?.options?.includes('bulk-color-light'));
    if (usCycle) roundTripUs.push(usCycle.response.lines[0].lineTotal);
    await chooseCountry('Nigeria', /Nigeria · NG/);
    await waitPrice('=');
    await expect(line.getByLabel('Đơn vị')).toHaveValue('g');
    await expect(line.getByLabel('Số lượng')).toHaveValue('300');
    await expect(line.getByLabel('Màu sắc')).toHaveValue('weft-color-light');
  }
  const ngFinal = lastCalculation((x) => x.response.country === 'NG' && x.response.lines?.[0]?.product === 'weft');
  expect(Number.isFinite(ngFinal?.response.lines?.[0]?.lineTotal)).toBe(true);
  expect(ngFinal?.payload.items?.[0]?.options).toContain('weft-color-light');
  await expect(line.locator('.quote-calculation')).toContainText('/100 g × 300 g =');
  await chooseCountry('US', /Hoa Kỳ · US/);
  await waitPrice('=');
  await line.getByLabel('Đơn vị').selectOption('g');
  await expect(line.getByLabel('Số lượng')).toHaveValue('300');
  await expect(line.getByLabel('Hạng').first()).toHaveValue(scenarioGrade);
  await expect(line.getByLabel('Chiều dài')).toHaveValue('20');
  await expect(line.getByLabel('Màu sắc')).toHaveValue('bulk-color-light');
  await product.selectOption('1|bulk');
  await expect(line.getByLabel('Đơn vị')).toHaveValue('kg');
  await expect(line.getByLabel('Số lượng')).toHaveValue('0.3');
  await expect(line.getByLabel('Hạng').first()).toHaveValue(scenarioGrade);
  await expect(line.getByLabel('Chiều dài')).toHaveValue('20');
  await expect(line.getByLabel('Màu sắc')).toHaveValue('bulk-color-light');
  await expect(line.locator('.quote-warning').filter({ hasText: 'Đã đặt lại' })).toHaveCount(0);
  await waitPrice('=');
  await expect(line.locator('.quote-calculation')).toContainText('/kg × 0.3 kg');
  const productSwitch = lastCalculation((x) => x.response.country === 'US' && x.response.lines?.[0]?.product === 'bulk'
    && x.response.lines?.[0]?.grade === scenarioGrade && x.response.lines?.[0]?.lengthInch === 20
    && x.response.lines?.[0]?.quantity === 0.3 && x.response.lines?.[0]?.unit === 'kg'
    && x.payload.items?.[0]?.options?.includes('bulk-color-light'));
  expect(productSwitch).toBeTruthy();
  expect(Number.isFinite(productSwitch?.response.lines?.[0]?.lineTotal)).toBe(true);
  await captureScenario('weft-to-bulk-keeps-300g-20-dd-color', 'US · A');
  expect(badCalculations).toEqual([]);
  await expect(page.locator('.quote-summary .quote-error')).toHaveCount(0);
  expect(errors).toEqual([]);

  fs.mkdirSync(screenshots, { recursive: true });
  const money = (value: number | undefined) => `$${(value || 0).toFixed(2)}`;
  fs.appendFileSync(report, [
    `\n## ${account}`,
    '',
    '| Scenario | Market | Exact price | Header text | Breakdown text | Summary text | Notices |',
    '|---|---|---:|---|---|---|---|',
    ...observed.map((row) => `| ${row.scenario} | ${row.market} | ${row.price} | ${row.header} | ${row.breakdown} | ${row.summary} | ${row.notices} |`),
    ...roundTripUs.map((price, index) => `| Weft ${scenarioGrade} 20" 300 g #613 · round trip ${index + 1} | US | ${money(price)} |`),
    '',
    `Round-trip Nigerian result after four US↔Nigeria cycles: $${(ngFinal?.response.lines?.[0]?.lineTotal || 0).toFixed(2)} with option \`${ngFinal?.payload.items?.[0]?.options?.join(', ') || ''}\`.`,
    '',
  ].join('\n'));
  expect(Number.isFinite(bulkDefault?.response.lines?.[0]?.lineTotal)).toBe(true);
  expect(Number.isFinite(bulkTapeCurly?.response.lines?.[0]?.lineTotal)).toBe(true);
  expect(Number.isFinite(usWeft?.response.lines?.[0]?.lineTotal)).toBe(true);
  expect(Number.isFinite(ngInitial?.response.lines?.[0]?.lineTotal)).toBe(true);
  expect(lastCalculation((x) => x.response.country === 'US' && x.response.lines?.[0]?.product === 'weft' && Number.isFinite(x.response.lines?.[0]?.lineTotal))).toBeTruthy();
  expect(roundTripUs).toHaveLength(4);
  expect(roundTripUs.every(Number.isFinite)).toBe(true);
});
