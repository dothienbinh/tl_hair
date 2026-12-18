const test = require('node:test');
const assert = require('node:assert/strict');
const { boundReferencePan, clampReferenceZoom, referencePanAfterZoom } = require('../lib/reference-image-helpers.mjs');

test('reference zoom stays within its supported range', () => {
  assert.equal(clampReferenceZoom(0.1), 0.5);
  assert.equal(clampReferenceZoom(2.5), 2.5);
  assert.equal(clampReferenceZoom(9), 4);
});

test('reference pan is clamped to the scaled image edges', () => {
  const image = { width: 800, height: 600 };
  const frame = { width: 400, height: 300 };
  assert.deepEqual(boundReferencePan({ x: 900, y: -900 }, 2, image, frame), { x: 600, y: -450 });
  assert.deepEqual(boundReferencePan({ x: 80, y: 90 }, 0.5, image, frame), { x: 0, y: 0 });
});

test('zooming around the pointer keeps the point under the pointer stationary', () => {
  const pan = { x: 0, y: 0 };
  const frame = { left: 100, top: 50, width: 400, height: 300 };
  const anchor = { x: 350, y: 200 };
  assert.deepEqual(referencePanAfterZoom(pan, 1, 2, anchor, frame), { x: -50, y: 0 });
});
