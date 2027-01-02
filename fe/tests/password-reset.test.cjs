const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../lib/password-reset.ts'), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const helpers = {};
new Function('exports', js)(helpers);

test('validates minimum length, common passwords, and confirmation', () => {
  assert.match(helpers.resetPasswordError('short', 'short'), /10 ký tự/);
  assert.match(helpers.resetPasswordError('password123', 'password123'), /phổ biến/);
  assert.match(helpers.resetPasswordError('a sufficiently long password', 'different password'), /không khớp/);
  assert.equal(helpers.resetPasswordError('a sufficiently long password', 'a sufficiently long password'), null);
});

test('generates a policy compliant password with crypto and fills two matching fields at the UI boundary', () => {
  const generated = helpers.generateResetPassword();
  assert.equal(generated.length, 16);
  assert.equal(helpers.resetPasswordError(generated, generated), null);
  const dialog = fs.readFileSync(path.join(__dirname, '../components/reset-password-dialog.tsx'), 'utf8');
  const settings = fs.readFileSync(path.join(__dirname, '../components/system-screens.tsx'), 'utf8');
  const adminPanel = fs.readFileSync(path.join(__dirname, '../components/admin-panel.tsx'), 'utf8');
  assert.match(settings, /isAdmin && <button className="outline-button" type="button" onClick=\{\(\) => setResetUser\(\{ _id: u\._id, email: u\.email \}\)\}>Đặt lại mật khẩu/);
  assert.match(settings, /UsersSettings users=\{users\} refresh=\{load\} isAdmin=\{isAdmin\}/);
  assert.match(settings, /<ResetPasswordDialog user=\{resetUser\} onClose=\{\(\) => setResetUser\(null\)\} onSuccess=\{refresh\} \/>/);
  assert.match(adminPanel, /<ResetPasswordDialog user=\{resetUser\} onClose=\{closeResetPassword\} onSuccess=\{load\} \/>/);
  assert.match(dialog, /setNewPassword\(password\);\s*setConfirmPassword\(password\);\s*setVisible\(true\)/);
  assert.match(dialog, /Mật khẩu mới/);
  assert.match(dialog, /Xác nhận mật khẩu mới/);
  assert.match(dialog, /Mật khẩu hiện tại của bạn/);
  assert.match(dialog, /useState\(false\)/);
  assert.match(dialog, /Hiện mật khẩu/);
  assert.match(dialog, /Mật khẩu vẫn hiển thị để bạn sao chép/);
});
