const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const {
  statusLabel,
  holdHoursRemaining,
  kpiCounterText,
} = require("../lib/system-ui.mjs");
const presentationSource = fs.readFileSync(path.join(__dirname, "../lib/presentation.ts"), "utf8");
const presentationJs = ts.transpileModule(presentationSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const presentationExports = {};
new Function("exports", "require", presentationJs)(presentationExports, require);

test("maps the six system statuses to Vietnamese badges", () => {
  assert.equal(statusLabel("new"), "Mới");
  assert.equal(statusLabel("contacted"), "Đã liên hệ");
  assert.equal(statusLabel("replied"), "Đã phản hồi");
  assert.equal(statusLabel("interested"), "Quan tâm");
  assert.equal(statusLabel("won"), "Thành công");
  assert.equal(statusLabel("lost"), "Không thành");
});

test("computes remaining hold time in whole hours", () => {
  const now = Date.parse("2026-12-02T00:00:00Z");
  assert.equal(holdHoursRemaining("2026-12-02T01:01:00Z", now), 2);
  assert.equal(holdHoursRemaining("2026-12-01T23:00:00Z", now), 0);
});

test("formats the daily first-contact limit lock text", () => {
  assert.equal(kpiCounterText(20, 20), "Đã đạt 20/20 hôm nay");
});

test("translates customer categories and formats unknown imported values", () => {
  const { categoryLabel } = presentationExports;
  assert.equal(categoryLabel("Hair extensions supplier"), "Nhà cung cấp tóc nối");
  assert.equal(categoryLabel("hair extension supplier"), "Nhà cung cấp tóc nối");
  assert.equal(categoryLabel("Hair extension technician"), "Thợ nối tóc");
  assert.equal(categoryLabel("hair salon"), "Salon tóc");
  assert.equal(categoryLabel("salon"), "Salon tóc");
  assert.equal(categoryLabel("wig shop"), "Cửa hàng tóc giả");
  assert.equal(categoryLabel("wig_supplier"), "Nhà cung cấp tóc giả");
  assert.equal(categoryLabel("beauty_supply_store"), "Cửa hàng vật tư làm đẹp");
  assert.equal(categoryLabel("wholesaler/distributor"), "Nhà phân phối");
  assert.equal(categoryLabel("barber shop"), "Tiệm cắt tóc nam");
  assert.equal(categoryLabel("hair_tools_vendor"), "Hair Tools Vendor");
});

test("filters unchanged status events and keeps changed or initial events", () => {
  const { filterStatusHistory } = presentationExports;
  const events = [
    { from: "new", to: "new", at: "migration" },
    { from: "new", to: "contacted", at: "sent" },
    { to: "new", at: "created" },
  ];
  assert.deepEqual(filterStatusHistory(events), [events[1], events[2]]);
});

test("shows remaining first-contact quota without going below zero", () => {
  const { remainingQuota, remainingQuotaText } = presentationExports;
  assert.equal(remainingQuota(7, 20), 13);
  assert.equal(remainingQuota(21, 20), 0);
  assert.equal(remainingQuotaText(7, 20), "Còn 13 khách cần DM hôm nay");
});
