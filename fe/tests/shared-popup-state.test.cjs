const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createPopupCoordinator, isLatestSalesTrackingRequest } = require('../lib/shared-popup-state.mjs');

test('opening a shared date picker closes the previously open picker', () => {
  const coordinator = createPopupCoordinator();
  const firstStates = [];
  const secondStates = [];
  coordinator.subscribe((activeId) => firstStates.push(activeId === 'from'));
  coordinator.subscribe((activeId) => secondStates.push(activeId === 'to'));

  coordinator.open('from');
  assert.equal(coordinator.activeId(), 'from');
  coordinator.open('to');
  assert.equal(coordinator.activeId(), 'to');
  assert.equal(firstStates.at(-1), false);
  assert.equal(secondStates.at(-1), true);
  coordinator.close('from');
  assert.equal(coordinator.activeId(), 'to');
  coordinator.close('to');
  assert.equal(coordinator.activeId(), null);
});

test('sales tracking discards responses that finish after a newer range request', () => {
  assert.equal(isLatestSalesTrackingRequest(4, 5), false);
  assert.equal(isLatestSalesTrackingRequest(5, 5), true);
});

test('shared date picker closes on outside pointer and Escape', () => {
  const source = fs.readFileSync(new URL('../components/shared-date-picker.tsx', `file://${__dirname}/`), 'utf8');
  assert.match(source, /document\.addEventListener\("pointerdown", onPointerDown\)/);
  assert.match(source, /event\.key === "Escape"/);
  assert.match(source, /sharedPopupCoordinator\.open\(pickerId\)/);
});

test('sales summary range follows selected dates and latest fetch wins', () => {
  const source = fs.readFileSync(new URL('../app/theo-doi-sales/page.tsx', `file://${__dirname}/`), 'utf8');
  assert.match(source, /formatDate\(from\)[\s\S]*?formatDate\(to\)/);
  assert.match(source, /isLatestSalesTrackingRequest\(requestId, loadRequestId\.current\)/);
  assert.doesNotMatch(source, /loadedFrom|loadedTo/);
  assert.match(source, /statsLoading \? <p role="status">Đang cập nhật thống kê…/);
});
