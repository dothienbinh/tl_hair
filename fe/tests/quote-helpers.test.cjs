const test = require('node:test');
const assert = require('node:assert/strict');
const { formatUsd, formatVnd, formatWeight, quoteLineLabel, canQuote, canReadQuotes, canManagePricing, buildQuotePayload, buildQuoteCopyText } = require('../lib/quote-helpers.mjs');

test('formats quoted USD and VND with fixed locale conventions', () => {
  assert.equal(formatUsd(1234.5), '$1,234.50');
  assert.equal(formatVnd(4559641), '4.559.641 ₫');
  assert.equal(formatWeight(8), '8,0 kg');
});

test('quote line label uses Vietnamese catalog name and preserves entered quantity unit', () => {
  assert.equal(quoteLineLabel({ item: { table: 1, product: 'bulk', grade: 'Double Drawn', lengthInch: 20, quantity: 300, unit: 'g', options: ['bulk-tape', 'curly'] } }, [{ products: [{ table: 1, product: 'bulk', productLabel: 'Bulk' }] }]), 'Bulk – Double Drawn – 20" – Bulk Tape – Curly · 300 g');
});

test('quote permission helpers match admin, sales and viewer access', () => {
  assert.equal(canQuote('admin'), true);
  assert.equal(canQuote('sales_lead'), true);
  assert.equal(canQuote('viewer'), false);
  assert.equal(canReadQuotes('viewer'), true);
  assert.equal(canManagePricing('sales_lead'), false);
});

test('payload builder includes optional override, voucher, shipping and lead fields', () => {
  assert.deepEqual(buildQuotePayload({ country: 'US', items: [], priceGroup: 'B', reason: 'Khách yêu cầu', voucherCode: 'MAY', chargeableWeightKg: '4.5', boxCm: { length: 20 }, carrier: 'UPS', leadId: 'l1' }), {
    country: 'US', items: [], priceGroup: 'B', reason: 'Khách yêu cầu', voucherCode: 'MAY', chargeableWeightKg: 4.5, boxCm: { length: 20 }, carrier: 'UPS', leadId: 'l1',
  });
});

test('payload builder preserves the selected China region', () => {
  assert.deepEqual(buildQuotePayload({ country: 'CN', region: 'south', items: [] }), {
    country: 'CN', region: 'south', items: [],
  });
});

test('copy text uses calculated server explanation and shipping selection', () => {
  const copy = buildQuoteCopyText({ country: 'US', priceGroup: 'A', lines: [{ description: 'Bulk Double Drawn 20 inch', explanation: '$578.00 + $130.00 (Wavy) = $708.00/kg × 1 kg = $708.00', lineTotal: 708, quantity: 1, unit: 'kg' }], subtotal: 708, goodsAfterDiscount: 708, shippingUsd: 180, selectedCarrier: 'UPS', total: 888 });
  assert.match(copy, /Bulk Double Drawn 20 inch — \$578\.00 \+ \$130\.00 \(Wavy\)/);
  assert.match(copy, /Estimated total: \$888\.00/);
  assert.match(copy, /Estimated shipping \(UPS\)/);
});
