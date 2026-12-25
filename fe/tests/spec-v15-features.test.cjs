const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('date range controls are shared above the three tabs, enforce 366 days and use ranged CSV names', () => {
  const page = read('app/theo-doi-sales/page.tsx');
  assert.match(page, /Ngày bắt đầu thống kê/);
  assert.match(page, /Ngày kết thúc thống kê/);
  assert.match(page, /Khoảng thời gian tối đa 366 ngày/);
  assert.match(page, /sales-tracking_\$\{from\.replaceAll/);
  assert.match(page, /sales-tracking__shared-datebar/);
  assert.match(page, /Ngày bắt đầu thống kê tab 3/);
  assert.match(page, /Ngày kết thúc thống kê tab 3/);
});

test('key controls expose disable and enable while revoked keys have no toggle', () => {
  const screens = read('components/system-screens.tsx');
  const api = read('lib/api.ts');
  assert.match(screens, /Tắt key/);
  assert.match(screens, /Bật key/);
  assert.match(screens, /key\.revokedAt/);
  assert.match(api, /\/disable/);
  assert.match(api, /\/enable/);
  assert.match(screens, /Lý do \(không bắt buộc\)/);
  assert.match(screens, /setKeyAction\(null\)/);
  assert.doesNotMatch(screens.slice(screens.indexOf('function SeedingSettings'), screens.indexOf('function ApiKeyForm')), /window\.prompt/);
});

test('Seeding UI has read-only sales/viewer behavior, account cards and a mobile fullscreen modal', () => {
  const screens = read('components/system-screens.tsx');
  const css = read('app/globals.css');
  assert.match(screens, /seeding-account-card/);
  assert.match(screens, /Hôm nay tôi đã tương tác/);
  assert.match(screens, /role === "admin" \|\| role === "sales_lead"/);
  assert.match(css, /@media\(max-width:700px\).*\.seeding-modal\{width:100%;height:100dvh/s);
  assert.match(screens, /role === "viewer"/);
  assert.match(screens, /Ngày tương tác/);
  assert.match(screens, /tick\.userName/);
  assert.match(screens, /post\.userName/);
  assert.match(screens, /const day = postDay \|\| today/);
});

test('Seeding duplicate API errors are shown under matching account fields', () => {
  const screens = read('components/system-screens.tsx');
  const api = read('lib/api.ts');
  assert.match(api, /readonly details\?: unknown/);
  assert.match(api, /details: parsed\.duplicates/);
  assert.match(screens, /e\.code === "SEEDING_DUPLICATE"/);
  assert.match(screens, /accountFieldErrors\.handle && <small role="alert">/);
  assert.match(screens, /accountFieldErrors\.profileUrl && <small role="alert">/);
  assert.match(screens, /Handle đã được dùng ở tài khoản/);
  assert.match(screens, /Link trang cá nhân đã được dùng ở tài khoản/);
  assert.match(screens, /đã bị xóa mềm; hãy nhờ Admin khôi phục tài khoản đó rồi thử lại/);
});
