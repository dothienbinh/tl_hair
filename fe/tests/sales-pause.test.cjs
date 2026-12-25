const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('shared Sales controls expose a responsive switch and update its state', () => {
  const source = read('components/sales-controls.tsx');
  const css = read('app/components.css');
  assert.match(source, /role="switch"\s+aria-checked=\{salesActive\}\s+aria-label="Sales hoạt động"/);
  assert.match(source, /Đang bật — sales làm việc bình thường/);
  assert.match(source, /Đang tắt — sales đang tạm dừng/);
  assert.match(source, /updateSalesActive\(next\)/);
  assert.match(css, /@media\(max-width:480px\).*sales-active-setting/s);
});

test('Sales tracking exposes the controls tab and content only to admins', () => {
  const page = read('app/theo-doi-sales/page.tsx');
  assert.match(page, /\{isAdmin && \(/);
  assert.match(page, /<span className="sales-tracking__tab-label">Bật\/tắt Sales<\/span>/);
  assert.match(page, /\{isAdmin && tab === "controls" && <SalesControls \/>\}/);
});

test('settings no longer include Sales active or release controls', () => {
  const settings = read('components/system-screens.tsx');
  assert.doesNotMatch(settings, /Sales hoạt động|Thu hồi hết khách của sales|Thu hồi khách/);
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

test('shared Sales controls confirm pause, cancel without calling API, and report released count', () => {
  const source = read('components/sales-controls.tsx');
  assert.match(source, /role="dialog" aria-modal="true"/);
  assert.match(source, /Tắt sales sẽ thu hồi toàn bộ khách sales đang giữ\/được giao về kho chung/);
  assert.match(source, /onClick=\{\(\) => setTurnOffConfirm\(false\)\}>Hủy/);
  assert.match(source, /onClick=\{\(\) => saveSalesActive\(false\)\}/);
  assert.match(source, /Đã tắt Sales và thu hồi \$\{releasedCount \?\? 0\} khách về kho chung\./);
  assert.doesNotMatch(source, /Thu hồi khách|releaseAllSalesLeads/);
});

test('any API 423 switches sales into the pause screen', () => {
  const source = read('lib/api.ts');
  assert.match(source, /response\.status === 423/);
  assert.match(source, /new Event\('sales-paused'\)/);
});
