const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('admin settings expose one responsive Sales active switch', () => {
  const source = read('components/system-screens.tsx');
  const css = read('app/components.css');
  assert.match(source, /role="switch" aria-checked=\{salesActive\} aria-label="Sales hoạt động"/);
  assert.match(source, /Đang bật — sales làm việc bình thường/);
  assert.match(source, /Đang tắt — sales đang tạm dừng/);
  assert.match(source, /updateSalesActive\(next\)/);
  assert.match(css, /@media\(max-width:480px\).*sales-active-setting/s);
});

test('sales pause keeps the shell for training, restricts direct customer pages, and polls', () => {
  const source = read('components/auth-gate.tsx');
  assert.match(source, /Sales đang tạm dừng, vui lòng chờ admin bật lại/);
  assert.match(source, /Sales đang tạm dừng – chế độ đào tạo/);
  assert.match(source, /trainingAllowed/);
  assert.match(source, /salesTraining=\{salesTraining\}/);
  assert.match(source, /getSalesActive\(\)/);
});

test('training offers read-only templates and hides customer navigation', () => {
  const shell = read('components/app-shell.tsx');
  const page = read('app/mau-tin/page.tsx');
  assert.match(shell, /\["\/bao-gia", "\/mau-tin"\]/);
  assert.match(page, /getMessageTemplates\(\)/);
  assert.match(page, /item\.renderedBody \?\? item\.body/);
  assert.doesNotMatch(page, /bodyVi/);
});

test('admin settings provide release action with confirmation and count', () => {
  const source = read('components/system-screens.tsx');
  assert.match(source, /Thu hồi hết khách của sales/);
  assert.match(source, /role="dialog" aria-modal="true"/);
  assert.match(source, /releaseAllSalesLeads\(\)/);
  assert.match(source, /Đã thu hồi \$\{releasedCount\} khách/);
});

test('any API 423 switches sales into the pause screen', () => {
  const source = read('lib/api.ts');
  assert.match(source, /response\.status === 423/);
  assert.match(source, /new Event\('sales-paused'\)/);
});
