const test = require('node:test');
const assert = require('node:assert/strict');
const { projectedQueueDate, todayInVietnam } = require('../lib/sales-tracking.ts');

test('projection uses full eligible ranks for a 20-per-day quota', () => {
  assert.equal(projectedQueueDate('2026-12-16', 20, 20, 1), '2026-12-16');
  assert.equal(projectedQueueDate('2026-12-16', 21, 20, 1), '2026-12-17');
  assert.equal(projectedQueueDate('2026-12-16', 40, 20, 1), '2026-12-17');
  assert.equal(projectedQueueDate('2026-12-16', 41, 20, 1), '2026-12-18');
});

test('projection scales with active sales count', () => {
  assert.equal(projectedQueueDate('2026-12-16', 51, 50, 3), '2026-12-16');
  assert.equal(projectedQueueDate('2026-12-16', 150, 50, 3), '2026-12-16');
  assert.equal(projectedQueueDate('2026-12-16', 151, 50, 3), '2026-12-17');
  assert.equal(projectedQueueDate('2026-12-16', 300, 50, 3), '2026-12-17');
  assert.equal(projectedQueueDate('2026-12-16', 301, 50, 3), '2026-12-18');
  assert.equal(projectedQueueDate('2026-12-16', 450, 50, 3), '2026-12-18');
  assert.equal(projectedQueueDate('2026-12-16', 451, 50, 3), '2026-12-19');
});

test('Vietnam day helper follows UTC+7 day boundary', () => {
  assert.equal(todayInVietnam(new Date('2026-12-16T17:30:00Z')), '2026-12-17');
});
