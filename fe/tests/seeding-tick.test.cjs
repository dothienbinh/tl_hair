const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const componentSource = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
const cssSource = fs.readFileSync(path.join(__dirname, "../app/globals.css"), "utf8");

test("Seeding today tick snapshots the checkbox value before the async request", () => {
  const handler = componentSource.match(/className="seeding-tick"[\s\S]*?onChange=\{\(e\) => \{([\s\S]*?)\}\} \/> Hôm nay tôi đã tương tác/);
  assert.ok(handler, "expected to find the today tick checkbox handler");
  assert.match(handler[1], /const checked = e\.currentTarget\.checked;/);
  assert.ok(handler[1].indexOf("const checked = e.currentTarget.checked;") < handler[1].indexOf("tickSeeding(accountId, today, checked)"));
  assert.match(handler[1], /setSelected\(\(current\) => current\?\._id === accountId \? \{ \.\.\.current, tickedToday: checked \} : current\)/);
  assert.match(handler[1], /void reload\(\); void loadActivity\(accountId\);/);
  assert.match(handler[1], /catch\(\(\) => setError\("Không lưu được tick\."\)\)/);
  assert.equal((handler[1].match(/e\.currentTarget\.checked/g) || []).length, 1, "the event should be read exactly once, before the request starts");
});

test("Seeding modal checkbox controls keep native sizing and horizontal labels", () => {
  assert.match(cssSource, /\.seeding-modal input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/);
  assert.match(cssSource, /\.seeding-tick input\[type="checkbox"\]\{width:16px;height:16px;flex:none;margin:0;padding:0\}/);
  assert.match(cssSource, /\.seeding-checkbox-label\{display:flex!important;align-items:center;gap:8px!important\}/);
  assert.match(cssSource, /@media\(max-width:700px\)\{[\s\S]*?\.seeding-modal\{width:100%;height:100dvh/);
});
