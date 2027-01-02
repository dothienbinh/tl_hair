const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('mobile shell uses five permission-aware destinations and a safe-area bottom bar', () => {
  const shell = read('components/app-shell.tsx');
  const css = read('app/mobile.css');
  for (const label of ['Tổng quan', 'Khách hàng', 'Báo giá', 'Theo dõi', 'Thêm']) assert.match(shell, new RegExp(label));
  assert.match(shell, /canAccessNav\(session\?\.role/);
  assert.match(css, /\.mobile-tabbar\s*\{[^}]*position:\s*fixed/s);
  assert.match(css, /safe-area-inset-bottom/);
});

test('mobile price settings keep all eight tabs and switch to read-only only through 720px', () => {
  const page = read('app/cai-dat-gia/page.tsx');
  const css = read('app/mobile.css');
  for (const label of ['Bảng giá sản phẩm', 'Phụ phí', 'Cước ship', 'Voucher', 'Nhóm thị trường', 'Thông số', 'Lịch sử thay đổi', 'Tham khảo']) assert.ok(page.includes(label));
  assert.match(page, /Chỉnh sửa bảng giá chỉ thực hiện trên máy tính/);
  assert.match(page, /Mở Báo giá/);
  assert.match(page, /scrollIntoView\(\{ inline: "center"/);
  assert.match(page, /max-width: 720px/);
  assert.match(page, /<PricingSettingsScreen \/>/);
  assert.match(css, /\.pricing-readonly__card/);
  assert.match(css, /\.pricing-readonly__tabs::after/);
});

test('skip reason dialog keeps all four backend reasons and requires a note for Khác', () => {
  const dialog = read('components/skipped-reason-dialog.tsx');
  for (const reason of ['IG không tồn tại', 'Whatsapp không tồn tại', 'IG và Whatsapp không tồn tại', 'Khác']) assert.ok(dialog.includes(reason));
  assert.match(dialog, /reason === "Khác" && !note\.trim\(\)/);
});

test('saved quote dates use the shared dd/mm/yyyy formatter and lead actions stay reachable', () => {
  const quotes = read('components/pricing-screens.tsx');
  const detail = read('components/system-screens.tsx');
  assert.match(quotes, /formatDateOnly\(q\.createdAt\).*formatClock\(q\.createdAt\)/);
  assert.match(detail, /lead-mobile-actions/);
  assert.match(detail, /Tạo báo giá/);
  assert.match(detail, />Bỏ qua<|>\s*Bỏ qua\s*</);
  assert.match(detail, /setMobileStatusOpen\(true\)/);
  assert.match(detail, /status === "skipped" && !admin && !canSkipLead/);
  assert.match(detail, /<><button type="button"[\s\S]*?Tạo báo giá[\s\S]*?Bỏ qua[\s\S]*?Đổi trạng thái/);
});
