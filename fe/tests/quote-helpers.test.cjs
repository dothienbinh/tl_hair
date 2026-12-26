const test = require('node:test');
const assert = require('node:assert/strict');
const { formatUsd, formatVnd, formatWeight, quoteLineLabel, quoteItemHeaderLabel, quoteLinePriceUnit, quoteLineQuantity, convertQuoteItemUnit, initialQuoteDestination, isValidQuoteDraft, isValidPriceGroupReason, canQuote, canReadQuotes, canManagePricing, buildQuotePayload, buildQuoteCopyText, quoteCountryInputValue, filterCountrySuggestions, nextCountrySuggestionIndex, computeDropdownPosition, sanitizeQuoteItems, resolveQuoteProductChange, isLatestQuoteCalculation, quoteTabHref, formatZoneLabel } = require('../lib/quote-helpers.mjs');

test('formats quoted USD and VND with fixed locale conventions', () => {
  assert.equal(formatUsd(1234.5), '$1,234.50');
  assert.equal(formatUsd(126800, 'cents'), '$1,268.00');
  assert.equal(formatUsd('1268.00'), '$1,268.00');
  assert.equal(formatVnd(4559641), '4.559.641 ₫');
  assert.equal(formatWeight(8), '8,0 kg');
});

test('quote line label uses Vietnamese catalog name and preserves entered quantity unit', () => {
  assert.equal(quoteLineLabel({ item: { table: 1, product: 'bulk', grade: 'Double Drawn', lengthInch: 20, quantity: 300, unit: 'g', options: ['bulk-tape', 'bulk-curly'] } }, [{ products: [{ table: 1, product: 'bulk', productLabel: 'Bulk' }] }]), 'Tóc Bulk – Tóc đôi – 20" – Tóc nối Tape – Xoăn · 300 g');
  assert.equal(quoteLineLabel({ item: { table: 2, product: 'closure_5x5', lengthInch: 18, quantity: 3, unit: 'pcs' } }), 'Closure 5x5 – 18" · 3 cái');
  assert.equal(quoteLineLabel({ item: { table: 1, product: 'bulk', lengthInch: 20, quantity: 0.5, unit: 'kg' } }, [], 'A'), 'Tóc Bulk – 20" · 0.5 kg');
  assert.equal(quoteLineLabel({ item: { table: 3, product: 'weft', grade: 'Double Drawn', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }, productLabel: 'Bulk' }, [{ products: [{ table: 3, product: 'weft', productLabel: 'Bulk' }] }], 'A'), 'Tóc Weft – Tóc đôi – 20" · 1 kg');
});

test('quote item header joins only non-empty parts', () => {
  assert.equal(quoteItemHeaderLabel(1, 'Closure 4x4', ''), '1 · Closure 4x4');
  assert.equal(quoteItemHeaderLabel(2, '', 'Tóc đôi'), '2 · Tóc đôi');
  assert.equal(quoteItemHeaderLabel(3, 'Frontal 13x4', 'Tóc đôi'), '3 · Frontal 13x4 · Tóc đôi');
  assert.equal(quoteItemHeaderLabel(1, 'Closure 4x4', '   '), '1 · Closure 4x4');
});

test('quote breakdown price units and quantities follow the selected market group', () => {
  const line = { item: { table: 3, product: 'weft', quantity: 300, unit: 'g' } };
  assert.equal(quoteLinePriceUnit(line.item, 'A'), 'kg');
  assert.deepEqual(quoteLineQuantity(line.item, 'A'), { quantity: 0.3, unit: 'kg' });
  assert.equal(quoteLineLabel(line, [], 'A'), 'Tóc Weft · 0.3 kg');
  assert.equal(quoteLinePriceUnit(line.item, 'B'), '100 g');
  assert.deepEqual(quoteLineQuantity(line.item, 'B'), { quantity: 300, unit: 'g' });
  assert.equal(quoteLineLabel(line, [], 'B'), 'Tóc Weft · 300 g');
  assert.equal(quoteLinePriceUnit({ table: 2 }, 'A'), 'cái');
});

test('catalog Vietnamese names are used exactly for surcharge and selected color labels', () => {
  const catalog = [{ products: [{ table: 3, product: 'weft', options: [
    { key: 'bulk-weft', nameVi: 'Tóc may thành mành' },
    { key: 'bulk-color-light', nameVi: 'Màu sáng #24, #613, #60' },
  ] }] }];
  const line = { item: { table: 3, product: 'weft', quantity: 0.3, unit: 'kg', options: ['bulk-weft', 'bulk-color-light'] } };
  assert.equal(quoteLineLabel(line, catalog, 'A'), 'Tóc Weft – Tóc may thành mành – Màu sáng #24, #613, #60 · 0.3 kg');
  assert.ok(!quoteLineLabel(line, catalog, 'A').includes('#1001'));
});

test('mass quantity conversion keeps the same weight across unit changes', () => {
  const weftGrams = { table: 3, product: 'weft', quantity: 300, unit: 'g' };
  assert.deepEqual(convertQuoteItemUnit(weftGrams, 'kg'), { ...weftGrams, quantity: 0.3, unit: 'kg' });
  assert.deepEqual(convertQuoteItemUnit({ ...weftGrams, quantity: 0.3, unit: 'kg' }, 'g'), weftGrams);
  const groupA = convertQuoteItemUnit(weftGrams, 'kg');
  const groupB = convertQuoteItemUnit(groupA, 'g');
  assert.equal(groupA.quantity, 0.3);
  assert.deepEqual(groupB, weftGrams);
  assert.deepEqual(convertQuoteItemUnit({ table: 2, quantity: 3, unit: 'pcs' }, 'kg'), { table: 2, quantity: 1, unit: 'kg' });
});

test('initial quote destination stays empty until a destination is provided', () => {
  assert.deepEqual(initialQuoteDestination(), { country: '', group: '' });
  const { quoteMarketBadgeLabel } = require('../lib/quote-helpers.mjs');
  assert.equal(quoteMarketBadgeLabel('', 'B', 'Nhóm B - Phi'), 'Chưa xác định thị trường');
  assert.equal(quoteMarketBadgeLabel('US', 'A', 'Mỹ & EU'), 'Mỹ & EU · Bảng USD/kg');
});

test('country input follows selected country unless a search is active', () => {
  const countries = [{ code: 'US', label: 'Hoa Kỳ · US' }, { code: 'NG', label: 'Nigeria · NG' }];
  assert.equal(quoteCountryInputValue('NG', countries, null), 'Nigeria · NG');
  assert.equal(quoteCountryInputValue('NG', countries, 'Nig'), 'Nig');
  assert.equal(quoteCountryInputValue('NG', countries, ''), '');
});

test('country suggestions rank exact code, name prefixes, then contains with alphabetical ties', () => {
  const countries = [
    { code: 'TN', nameVi: 'Tunisia', nameEn: 'Tunisia' },
    { code: 'NI', nameVi: 'Nicaragua', nameEn: 'Nicaragua' },
    { code: 'NG', nameVi: 'Nigeria', nameEn: 'Nigeria' },
  ];
  const suggestions = filterCountrySuggestions('Ni', countries);
  assert.deepEqual(suggestions.map((country) => country.code), ['NI', 'NG', 'TN']);
  assert.equal(quoteCountryInputValue('US', [{ code: 'US', label: 'Hoa Kỳ · US' }], 'Ni'), 'Ni');
  const nigerCountries = [{ code: 'NG', nameVi: 'Nigeria', nameEn: 'Nigeria' }, { code: 'NE', nameVi: 'Niger', nameEn: 'Niger' }];
  assert.deepEqual(filterCountrySuggestions('US', [{ code: 'AU', nameVi: 'Úc', nameEn: 'Australia' }, { code: 'US', nameVi: 'Hoa Kỳ', nameEn: 'United States' }]).map((country) => country.code), ['US', 'AU']);
  assert.deepEqual(filterCountrySuggestions('Nige', nigerCountries).map((country) => country.code), ['NE', 'NG']);
});

test('country suggestions ignore Vietnamese diacritics and match code prefixes', () => {
  const countries = [
    { code: 'US', nameVi: 'Hoa Kỳ', nameEn: 'United States' },
    { code: 'MY', nameVi: 'Mỹ', nameEn: 'Malaysia' },
  ];
  assert.deepEqual(filterCountrySuggestions('my', countries).map((country) => country.code), ['MY']);
  assert.deepEqual(filterCountrySuggestions('us', countries).map((country) => country.code), ['US']);
  assert.deepEqual(filterCountrySuggestions('my', [{ code: 'ZZ', nameVi: 'Mỹ' }]).map((country) => country.code), ['ZZ']);
  assert.deepEqual(filterCountrySuggestions('u', [{ code: 'US', nameVi: 'Hoa Kỳ' }]).map((country) => country.code), ['US']);
});

test('country suggestion keyboard index wraps and starts at the first row', () => {
  assert.equal(nextCountrySuggestionIndex(-1, 3, 'down'), 0);
  assert.equal(nextCountrySuggestionIndex(0, 3, 'up'), 2);
  assert.equal(nextCountrySuggestionIndex(2, 3, 'down'), 0);
  assert.equal(nextCountrySuggestionIndex(0, 0, 'down'), -1);
});

test('country dropdown stays within the mobile sidebar and viewport bounds', () => {
  const position = computeDropdownPosition({ left: 24, bottom: 220, width: 220 }, { width: 390 }, 68);
  assert.deepEqual(position, { left: 68, top: 224, width: 240 });
  assert.ok(position.left >= 68);
  assert.ok(position.left + position.width <= 382);
});

test('country dropdown stays anchored to the input on desktop', () => {
  assert.deepEqual(computeDropdownPosition({ left: 800, bottom: 140, width: 320 }, { width: 1440 }, null), { left: 800, top: 144, width: 320 });
});

test('country change maps equivalent options and drops only options with no equivalent', () => {
  const items = [{ id: 'weft', table: 3, product: 'weft', options: ['weft-color-fashion', 'weft-wavy'], surchargeAmountsCents: { 'weft-color-fashion': 2500, 'weft-wavy': 1000 } }];
  const groupA = [{ table: 3, product: 'weft', options: [{ key: 'bulk-color-light', name: 'Make color #24, #613, #60, #1001…', selectOneGroup: 'color', minAmountCents: 10000, maxAmountCents: 13000 }, { key: 'bulk-wavy', name: 'Wavy', selectOneGroup: 'texture' }] }];
  const groupB = [{ table: 3, product: 'weft', options: [{ key: 'weft-color-light', name: 'Make color #24, #613, #60', selectOneGroup: 'color', amountCents: 1000 }, { key: 'weft-wavy', name: 'Making wavy', selectOneGroup: 'texture', amountCents: 400 }] }];
  const toB = sanitizeQuoteItems([{ ...items[0], options: ['bulk-color-light', 'bulk-wavy'], surchargeAmountsCents: { 'bulk-color-light': 12500 } }], groupB, groupA);
  assert.deepEqual(toB[0].options, ['weft-color-light', 'weft-wavy']);
  assert.deepEqual(toB[0].surchargeAmountsCents, {});
  const toA = sanitizeQuoteItems(toB, groupA, groupB);
  assert.deepEqual(toA[0].options, ['bulk-color-light', 'bulk-wavy']);
  const noEquivalent = [{ table: 3, product: 'weft', options: [{ key: 'weft-color-fashion', name: 'Dyed fashion color', selectOneGroup: 'color' }] }];
  const dropped = sanitizeQuoteItems([{ ...items[0], options: ['bulk-color-light'], surchargeAmountsCents: { 'bulk-color-light': 12000 } }], noEquivalent, groupA);
  assert.deepEqual(dropped[0].options, []);
  assert.deepEqual(dropped[0].surchargeAmountsCents, {});
  assert.equal(dropped[0].optionDropNotice, true);
});

test('product changes keep equivalent fields and only report resets for dimensions on the target product', () => {
  const products = [
    { table: 1, product: 'bulk', grades: ['Single Drawn', 'Double Drawn', 'Luxury'], lengths: [{ inch: 8 }, { inch: 20 }], options: [{ key: 'bulk-color-light', name: 'Light color #24, #613, #60', selectOneGroup: 'color', minAmountCents: 10000, maxAmountCents: 13000 }] },
    { table: 3, product: 'weft', grades: ['Single Drawn', 'Double Drawn'], lengths: [{ inch: 6 }, { inch: 20 }], options: [{ key: 'weft-color-light', name: 'Make color #24, #613, #60', selectOneGroup: 'color', amountCents: 7000 }, { key: 'weft-wavy', name: 'Making wavy', selectOneGroup: 'texture', amountCents: 400 }] },
    { table: 2, product: 'closure_5x5', grades: [], lengths: [{ inch: 18 }], options: [{ key: 'closure-light-color', name: 'Light color', selectOneGroup: 'color' }] },
    { table: 2, product: 'frontal_13x4', grades: [], lengths: [{ inch: 20 }], options: [{ key: 'frontal-light-color', name: 'Light color', selectOneGroup: 'color' }] },
  ];
  const weft = { id: 'line', table: 3, product: 'weft', grade: 'Double Drawn', lengthInch: 20, quantity: 300, unit: 'g', options: ['weft-color-light', 'weft-wavy'], surchargeAmountsCents: {}, optionDropNotice: false };
  const bulk = resolveQuoteProductChange(weft, products, 1, 'bulk', 'A');
  assert.deepEqual({ grade: bulk.grade, lengthInch: bulk.lengthInch, quantity: bulk.quantity, unit: bulk.unit, options: bulk.options, notice: bulk.productChangeNotice }, {
    grade: 'Double Drawn', lengthInch: 20, quantity: 0.3, unit: 'kg', options: ['bulk-color-light'], notice: '',
  });

  const reverse = resolveQuoteProductChange({ ...bulk, surchargeAmountsCents: { 'bulk-color-light': 12000 } }, products, 3, 'weft', 'A');
  assert.deepEqual({ grade: reverse.grade, lengthInch: reverse.lengthInch, quantity: reverse.quantity, unit: reverse.unit, options: reverse.options }, {
    grade: 'Double Drawn', lengthInch: 20, quantity: 0.3, unit: 'kg', options: ['weft-color-light'],
  });

  const reset = resolveQuoteProductChange({ ...weft, grade: 'Luxury', lengthInch: 30, options: ['weft-color-light'] }, products, 2, 'closure_5x5');
  assert.deepEqual({ grade: reset.grade, lengthInch: reset.lengthInch, quantity: reset.quantity, unit: reset.unit, options: reset.options, notice: reset.productChangeNotice }, {
    grade: '', lengthInch: 18, quantity: 1, unit: 'pcs', options: ['closure-light-color'],
    notice: 'Đã đặt lại chiều dài vì sản phẩm mới không có giá trị tương đương',
  });
  const frontal = resolveQuoteProductChange({ ...weft, grade: 'Double Drawn', lengthInch: 20 }, products, 2, 'frontal_13x4');
  assert.deepEqual({ grade: frontal.grade, lengthInch: frontal.lengthInch, notice: frontal.productChangeNotice }, { grade: '', lengthInch: 20, notice: '' });
  const toMass = resolveQuoteProductChange({ ...reset, table: 2, product: 'closure_5x5', quantity: 3, unit: 'pcs', options: ['closure-light-color'] }, products, 3, 'weft', 'B');
  assert.deepEqual({ grade: toMass.grade, lengthInch: toMass.lengthInch, quantity: toMass.quantity, unit: toMass.unit, options: toMass.options, notice: toMass.productChangeNotice }, {
    grade: 'Single Drawn', lengthInch: 6, quantity: 1000, unit: 'g', options: ['weft-color-light'],
    notice: 'Đã đặt lại chiều dài vì sản phẩm mới không có giá trị tương đương',
  });
  const toBulk = resolveQuoteProductChange({ ...frontal, table: 2, product: 'frontal_13x4', quantity: 1, unit: 'pcs' }, products, 1, 'bulk', 'A');
  assert.deepEqual({ grade: toBulk.grade, lengthInch: toBulk.lengthInch, quantity: toBulk.quantity, unit: toBulk.unit, notice: toBulk.productChangeNotice }, {
    grade: 'Single Drawn', lengthInch: 20, quantity: 1, unit: 'kg', notice: '',
  });

  const lostColor = resolveQuoteProductChange({ ...weft, grade: 'Luxury', lengthInch: 30 }, [products[1], { table: 1, product: 'bulk', grades: ['Double Drawn'], lengths: [{ inch: 20 }], options: [] }], 1, 'bulk', 'A');
  assert.equal(lostColor.productChangeNotice, 'Đã đặt lại chiều dài/hạng vì sản phẩm mới không có giá trị tương đương');
  assert.deepEqual(lostColor.options, []);
});

test('sanitizing an already valid quote preserves the items array reference', () => {
  const items = [{ id: 'weft', table: 3, product: 'weft', options: ['weft-wavy'], surchargeAmountsCents: { 'weft-wavy': 1000 } }];
  const products = [{ table: 3, product: 'weft', options: [{ key: 'weft-wavy' }] }];
  assert.equal(sanitizeQuoteItems(items, products), items);
});

test('superseded quote calculations cannot publish their response or error', () => {
  assert.equal(isLatestQuoteCalculation(4, 5), false);
  assert.equal(isLatestQuoteCalculation(5, 5), true);
});

test('quote tab URLs preserve unrelated query values', () => {
  assert.equal(quoteTabHref('saved', 'lead=abc&view=saved'), '/bao-gia/da-luu?lead=abc');
  assert.equal(quoteTabHref('calculate', 'lead=abc&view=saved'), '/bao-gia?lead=abc');
});

test('zone labels prefix raw carrier zones once', () => {
  assert.equal(formatZoneLabel('UPS VN', '6'), 'Vùng 6');
  assert.equal(formatZoneLabel('UPS VN', 'Vùng 6'), 'Vùng 6');
  assert.equal(formatZoneLabel('FedEx VN', 'M'), 'Zone M');
  assert.equal(formatZoneLabel('FedEx VN', 'Zone H'), 'Zone H');
  assert.equal(formatZoneLabel('DHL VN', 'Vùng 10'), 'Vùng 10');
  assert.equal(formatZoneLabel('DHL SIN', 'Zone 8 B'), 'Zone 8 B');
});

test('draft validation accepts the supported shape and safely rejects mismatches', () => {
  const draft = { version: 1, country: 'US', items: [{ id: 'one', table: 1, product: 'bulk', quantity: 1, options: [], surchargeAmountsCents: {} }] };
  assert.equal(isValidQuoteDraft(draft), true);
  assert.equal(isValidQuoteDraft({ ...draft, version: 2 }), false);
  assert.equal(isValidQuoteDraft({ ...draft, items: [{ ...draft.items[0], table: 8 }] }), false);
  assert.equal(isValidQuoteDraft({ ...draft, country: 'ZZZ' }), false);
  assert.equal(isValidQuoteDraft({ ...draft, country: '' }), false);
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

test('price group override reason requires at least five trimmed characters', () => {
  assert.equal(isValidPriceGroupReason('  abc  '), false);
  assert.equal(isValidPriceGroupReason('  abcde  '), true);
  assert.equal(isValidPriceGroupReason(''), false);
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
  assert.doesNotMatch(copy, /Price group/i);
});

test('market A/B pricing labels and ordering use configured market groups', () => {
  const { marketTableButtonLabel, orderMarketPriceGroups, reuseQuoteGrade } = require('../lib/market-pricing.mjs');
  const groups = [{ key: 'A', name: 'Mỹ & EU' }, { key: 'B', name: 'Châu Phi' }];
  const rows = [{ table: 2, product: 'Closure 2 × 4' }, { table: 3, product: 'Tóc Weft' }, { table: 1, product: 'Tóc Bulk' }];
  assert.deepEqual(orderMarketPriceGroups(rows).map((row) => row.table), [1, 3, 2]);
  assert.equal(marketTableButtonLabel(rows[2], rows[2].product, groups), 'Mỹ & EU Bulk');
  assert.equal(marketTableButtonLabel(rows[1], rows[1].product, groups), 'Châu Phi Weft');
  assert.equal(marketTableButtonLabel(rows[0], rows[0].product, groups), 'Bảng 2 · Closure 2 × 4');
  assert.equal(marketTableButtonLabel(rows[2], rows[2].product, [{ key: 'B', name: 'B' }]), 'Nhóm A (không còn) Bulk');
  assert.equal(reuseQuoteGrade({ table: 1, grade: 'Double Drawn' }, 'A').grade, 'Super Double');
  assert.equal(reuseQuoteGrade({ table: 1, grade: 'Double Drawn' }, 'B').grade, 'Double Drawn');
});
