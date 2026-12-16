const test = require('node:test');
const assert = require('node:assert/strict');
const { projectedQueueDate, todayInVietnam } = require('../lib/sales-tracking.ts');

test('upcoming ranks 21 to 40 project to today after a 20-lead current queue', () => {
  assert.equal(projectedQueueDate('2026-12-16', 21, 20, 1, 20), '2026-12-16');
  assert.equal(projectedQueueDate('2026-12-16', 40, 20, 1, 20), '2026-12-16');
});

test('projection scales with active sales count', () => {
  assert.equal(projectedQueueDate('2026-12-16', 60, 20, 2, 40), '2026-12-16');
  assert.equal(projectedQueueDate('2026-12-16', 81, 20, 2, 40), '2026-12-17');
});

test('Vietnam day helper follows UTC+7 day boundary', () => {
  assert.equal(todayInVietnam(new Date('2026-12-16T17:30:00Z')), '2026-12-17');
});
