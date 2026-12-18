const test = require('node:test');
const assert = require('node:assert/strict');
const { lostReasonOptions } = require('../lib/lead-detail-helpers.mjs');

test('limits lost reasons to the allowed pair before the first outbound message', () => {
  assert.deepEqual(lostReasonOptions(true), ['Sai đối tượng', 'Khác']);
});

test('keeps configured lost reasons after an outbound message', () => {
  const configured = ['Không phản hồi', 'Sai đối tượng', 'Khác'];
  assert.deepEqual(lostReasonOptions(false, configured), configured);
});
