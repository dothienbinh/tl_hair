const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  statusLabel,
  holdHoursRemaining,
  kpiCounterText,
} = require("../lib/system-ui.mjs");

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
