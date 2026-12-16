const test = require('node:test');
const assert = require('node:assert/strict');
const { projectedQueueDate, todayInVietnam } = require('../lib/sales-tracking.ts');

test('queue projection assigns ranks 21 to 40 to tomorrow at limit 20', () => {
  assert.equal(projectedQueueDate('2026-12-16', 21, 20), '2026-12-17');
  assert.equal(projectedQueueDate('2026-12-16', 40, 20), '2026-12-17');
});

test('projection scales with active sales count', () => {
  assert.equal(projectedQueueDate('2026-12-16', 40, 20, 2), '2026-12-16');
  assert.equal(projectedQueueDate('2026-12-16', 41, 20, 2), '2026-12-17');
});

test('Vietnam day helper follows UTC+7 day boundary', () => {
  assert.equal(todayInVietnam(new Date('2026-12-16T17:30:00Z')), '2026-12-17');
});
