export const formatUsd = (amount, unit = 'dollars') => {
  const numeric = Number(amount || 0);
  const dollars = unit === 'cents' ? numeric / 100 : numeric;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(dollars) ? dollars : 0);
};
export const formatVnd = (amount) => `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Number(amount || 0))} ₫`;
export const formatWeight = (kg) => `${new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(kg || 0))} kg`;
export function initialQuoteDestination() { return { country: '', group: '' }; }
export function quoteMarketBadgeLabel(country, group, groupName) {
  if (!country) return 'Chưa xác định thị trường';
  if (!group) return '';
  return `${groupName || `Nhóm ${group}`} · ${group === 'A' ? 'Bảng USD/kg' : 'Bảng USD/100g'}`;
}
export function quoteCountryInputValue(country, countries, query) {
  if (query !== null && query !== undefined) return query;
  return countries?.find((row) => row.code === country)?.label || country || '';
}
const normalizeCountrySearch = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, (letter) => letter === 'Đ' ? 'D' : 'd').toLocaleLowerCase();
export function filterCountrySuggestions(query, countries = []) {
  const needle = normalizeCountrySearch(query).trim();
  if (!needle) return [...countries];
  return countries.map((country, index) => {
    const names = [...new Set([country.nameVi, country.nameEn, String(country.label ?? '').replace(/\s·\s[A-Z]{2}$/, ''), country.englishName, country.name]
      .filter(Boolean)
      .map(normalizeCountrySearch))];
    const code = normalizeCountrySearch(country.code);
    const rank = code === needle ? 0
      : names.some((name) => name === needle) ? 1
        : names.some((name) => name.startsWith(needle)) ? 2
          : code.startsWith(needle) ? 3
            : names.some((name) => name.includes(needle)) ? 4
              : Infinity;
    const alphabeticalName = names.find(Boolean) || code;
    return { country, index, rank, alphabeticalName, code };
  }).filter((entry) => Number.isFinite(entry.rank))
    .sort((a, b) => a.rank - b.rank || a.alphabeticalName.localeCompare(b.alphabeticalName) || a.code.localeCompare(b.code) || a.index - b.index)
    .map(({ country }) => country);
}
export function nextCountrySuggestionIndex(current, count, direction) {
  if (!Number.isFinite(count) || count <= 0) return -1;
  if (direction !== 'up' && direction !== 'down') return Math.min(Math.max(Number(current) || 0, 0), count - 1);
  const index = Number.isInteger(current) ? current : -1;
  if (index < 0 || index >= count) return direction === 'down' ? 0 : count - 1;
  return (index + (direction === 'down' ? 1 : -1) + count) % count;
}
export function computeDropdownPosition(inputRect, viewport, sidebarRight = null) {
  const viewportWidth = Math.max(0, Number(viewport?.width) || 0);
  const safeRight = Math.max(0, viewportWidth - 8);
  const leftBound = Math.min(safeRight, Math.max(8, Number(sidebarRight) || 8));
  const availableWidth = Math.max(0, safeRight - leftBound);
  const width = Math.min(availableWidth, Math.max(Number(inputRect?.width) || 0, Math.min(240, availableWidth)));
  const left = Math.min(Math.max(Number(inputRect?.left) || 0, leftBound), Math.max(leftBound, safeRight - width));
  return { left, top: (Number(inputRect?.bottom) || 0) + 4, width };
}
function findQuoteProduct(products, item) {
  return (products || []).find((row) => row.product === item.product && Number(row.table) === Number(item.table));
}
function optionIdentity(option) {
  const key = String(option?.key || '').toLowerCase().replace(/^(bulk|weft|closure|frontal)-/, '');
  const label = String(option?.nameVi || option?.name || '').toLowerCase();
  const group = String(option?.selectOneGroup || option?.key || '');
  if (group === 'color' || /color|màu/.test(group)) {
    if (/light|#24|#613|#60|#1001/.test(`${key} ${label}`)) return `${group}:light`;
    if (/2.?18|#2.*#18/.test(`${key} ${label}`)) return `${group}:2-18`;
  }
  const semantic = key || label.replace(/^(making|make)\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${group}:${semantic}`;
}
function equivalentOption(sourceOption, options) {
  if (!sourceOption) return undefined;
  const identity = optionIdentity(sourceOption);
  return options.find((option) => optionIdentity(option) === identity);
}
export function sanitizeQuoteItems(items, products, previousProducts) {
  if (!Array.isArray(products) || !products.length) return items;
  let changed = false;
  const sanitized = items.map((item) => {
    const product = findQuoteProduct(products, item);
    const previous = previousProducts ? findQuoteProduct(previousProducts, item) : null;
    const validOptions = product?.options || [];
    const sourceOptions = previous?.options || [];
    let droppedColor = false;
    const mapped = (item.options || []).map((key) => {
      const direct = validOptions.find((option) => option.key === key);
      if (direct) return [key, direct];
      const prior = sourceOptions.find((option) => option.key === key);
      const target = prior ? equivalentOption(prior, validOptions) : undefined;
      if (target) return [target.key, target];
      if (prior?.selectOneGroup === 'color') droppedColor = true;
      return null;
    }).filter(Boolean);
    const options = [...new Set(mapped.map(([key]) => key))];
    const sourceAmounts = item.surchargeAmountsCents || {};
    const surchargeAmountsCents = {};
    for (const [sourceKey, target] of mapped) {
      const amount = sourceAmounts[sourceKey];
      if (amount == null) continue;
      if (!previousProducts && sourceKey === target.key) {
        surchargeAmountsCents[target.key] = amount;
        continue;
      }
      if (target.minAmountCents == null || target.maxAmountCents == null) continue;
      if (amount >= target.minAmountCents && amount <= target.maxAmountCents) surchargeAmountsCents[target.key] = amount;
    }
    const originalAmounts = item.surchargeAmountsCents || {};
    const optionsUnchanged = options.length === (item.options || []).length && options.every((key, index) => key === item.options[index]);
    const amountsUnchanged = Object.keys(surchargeAmountsCents).length === Object.keys(originalAmounts).length
      && Object.entries(surchargeAmountsCents).every(([key, value]) => originalAmounts[key] === value);
    if (optionsUnchanged && amountsUnchanged && !(droppedColor && !item.optionDropNotice)) return item;
    changed = true;
    return { ...item, options, surchargeAmountsCents, optionDropNotice: item.optionDropNotice || droppedColor };
  });
  return changed ? sanitized : items;
}
export function quoteLinePriceUnit(item, priceGroup = 'B') {
  if (Number(item?.table) === 2) return 'cái';
  return priceGroup === 'A' ? 'kg' : '100 g';
}
export function quoteLineQuantity(item, priceGroup = 'B') {
  if (Number(item?.table) === 2) return { quantity: Number(item?.quantity ?? 1), unit: 'cái' };
  const grams = Number(item?.quantity || 0) * (item?.unit === 'kg' ? 1000 : 1);
  if (priceGroup === 'A') {
    const quantity = Number((grams / 1000).toFixed(3));
    return { quantity, unit: 'kg' };
  }
  return { quantity: Number(grams.toFixed(3)), unit: 'g' };
}
export function convertQuoteItemUnit(item, targetUnit) {
  const currentUnit = item?.unit || (Number(item?.table) === 2 ? 'pcs' : 'kg');
  if (targetUnit === currentUnit) return item;
  if (targetUnit === 'pcs') return { ...item, quantity: 1, unit: targetUnit };
  if (currentUnit === 'pcs') return { ...item, quantity: targetUnit === 'kg' ? 1 : 1000, unit: targetUnit };
  const grams = Number(item?.quantity || 0) * (currentUnit === 'kg' ? 1000 : 1);
  const quantity = targetUnit === 'kg' ? Number((grams / 1000).toFixed(3)) : Number(grams.toFixed(3));
  return { ...item, quantity, unit: targetUnit };
}
export function resolveQuoteProductChange(item, products, table, productName, priceGroup) {
  const product = (products || []).find((row) => row.product === productName && Number(row.table) === Number(table));
  if (!product) return item;
  const previousProduct = findQuoteProduct(products, item);
  const grades = (product.grades || []).filter((grade) => grade !== 'Luxury');
  const firstLength = product.lengths?.[0]?.inch;
  const defaultUnit = Number(table) === 2 ? 'pcs' : priceGroup ? (priceGroup === 'A' ? 'kg' : 'g') : Number(table) === 3 ? 'g' : 'kg';
  const converted = convertQuoteItemUnit(item, defaultUnit);
  const grade = grades.includes(item.grade) ? item.grade : grades[0] || '';
  const lengthInch = (product.lengths || []).some((length) => Number(length.inch) === Number(item.lengthInch))
    ? item.lengthInch
    : firstLength ?? 20;
  const targetOptions = product.options || [];
  const sourceOptions = previousProduct?.options || [];
  const mappedOptions = (item.options || []).map((key) => {
    const source = sourceOptions.find((option) => option.key === key);
    const direct = targetOptions.find((option) => option.key === key);
    const target = direct || (source ? equivalentOption(source, targetOptions) : undefined);
    return target ? { source: source || direct, target } : { source, target: undefined };
  });
  const options = [...new Set(mappedOptions.filter(({ target }) => target).map(({ target }) => target.key))];
  const surchargeAmountsCents = {};
  for (const { source, target } of mappedOptions) {
    if (!source || !target || item.surchargeAmountsCents?.[source.key] == null) continue;
    const amount = item.surchargeAmountsCents[source.key];
    if (target.minAmountCents == null || target.maxAmountCents == null
      || (amount >= target.minAmountCents && amount <= target.maxAmountCents)) {
      surchargeAmountsCents[target.key] = amount;
    }
  }
  const reset = [];
  if ((product.lengths || []).length && Number(item.lengthInch) !== Number(lengthInch)) reset.push('chiều dài');
  if (grades.length && item.grade && grade !== item.grade) reset.push('hạng');
  const hasColorDimension = targetOptions.some((option) => /color|màu/i.test(`${option.selectOneGroup || ''} ${option.key}`));
  if (hasColorDimension && mappedOptions.some(({ source, target }) => source && !target && /color|màu/i.test(`${source.selectOneGroup || ''} ${source.key}`))) reset.push('màu');
  const productChangeNotice = reset.length
    ? `Đã đặt lại ${reset.join('/')} vì sản phẩm mới không có giá trị tương đương`
    : '';
  return {
    ...converted,
    table: Number(table), product: product.product, grade,
    lengthInch,
    unit: defaultUnit,
    quantity: Number(table) === 2 && item.unit !== 'pcs' ? 1 : converted.quantity,
    options, surchargeAmountsCents, optionDropNotice: false, productChangeNotice,
  };
}
export const isLatestQuoteCalculation = (requestId, latestRequestId) => requestId === latestRequestId;
export function quoteTabHref(tab, search = '') {
  const params = new URLSearchParams(search);
  params.delete('view');
  const query = params.toString();
  return `${tab === 'saved' ? '/bao-gia/da-luu' : '/bao-gia'}${query ? `?${query}` : ''}`;
}
export function formatZoneLabel(carrier, zone) {
  const value = String(zone ?? '').trim();
  if (!value) return '';
  if (/^(?:vùng|zone)\s/i.test(value)) return value;
  if (carrier === 'UPS VN' && /^\d+(?:\.\d+)?$/.test(value)) return `Vùng ${value}`;
  if (carrier === 'FedEx VN' && /^[A-Z]+$/i.test(value)) return `Zone ${value}`;
  return value;
}
export function isValidQuoteDraft(draft) {
  return draft?.version === 1 && typeof draft.country === 'string' && /^[A-Z]{2}$/.test(draft.country) && Array.isArray(draft.items) && draft.items.every((item) => item && typeof item.id === 'string' && [1, 2, 3].includes(Number(item.table)) && typeof item.product === 'string' && Number.isFinite(Number(item.quantity)) && Array.isArray(item.options) && item.surchargeAmountsCents && typeof item.surchargeAmountsCents === 'object');
}
export function quoteLineLabel(line, catalog = [], priceGroup) {
  const item = line.item || line;
  const product = catalog.flatMap((g) => g.products || []).find((p) => p.product === item.product && Number(p.table) === Number(item.table));
  const rawProduct = String(item.product || '');
  const fallbackProduct = item.table === 1 ? 'Bulk' : item.table === 2 ? rawProduct.replace(/^closure_/, 'Closure ').replace(/^frontal_/, 'Frontal ').replaceAll('_', ' ×') : 'Weft';
  const catalogName = Number(item.table) === 1 && item.product === 'bulk' ? 'Bulk'
    : Number(item.table) === 3 && item.product === 'weft' ? 'Weft'
      : product?.productLabelVi || product?.productLabel || line.productLabel || line.description || fallbackProduct;
  const name = localProductName(catalogName);
  const grade = item.grade && item.table !== 2 ? ` – ${({ 'Double Drawn':'Tóc đôi', 'Super Double':'Tóc siêu kép', 'Single Drawn':'Tóc đơn', Luxury:'Luxury' })[item.grade] || item.grade}` : '';
  const inch = item.lengthInch ? ` – ${item.lengthInch}\"` : '';
  const options = (item.options || []).map((code) => {
    const catalogOption = catalog.flatMap((g) => g.products || []).flatMap((p) => p.options || []).find((option) => option.key === code);
    const resultLabel = line.optionLabels?.[code];
    return catalogOption?.nameVi || (typeof resultLabel === 'string' && /[À-ỹđĐ]/i.test(resultLabel) ? resultLabel : codeLabel(code, resultLabel));
  }).filter(Boolean);
  const pricedQuantity = quoteLineQuantity({ ...item, quantity: item.quantity ?? line.quantity, unit: item.unit || line.unit }, priceGroup || line.priceGroup || 'B');
  const quantity = `${pricedQuantity.quantity} ${pricedQuantity.unit}`.trim();
  return `${name}${grade}${inch}${options.length ? ` – ${options.join(' – ')}` : ''} · ${quantity}`;
}
export function quoteItemHeaderLabel(index, productName, gradeLabel) {
  return [index, productName, gradeLabel].filter((part) => part != null && String(part).trim() !== '').join(' · ');
}
function unitLabel(unit) { return ({ pcs: 'cái', piece: 'cái', pieces: 'cái' })[unit] || unit; }
function localProductName(value) {
  const text = String(value || '');
  if (/^bulk$/i.test(text) || /^bulk hair$/i.test(text)) return 'Tóc Bulk';
  if (/^weft$/i.test(text) || /^weft hair$/i.test(text)) return 'Tóc Weft';
  return text.replace(/^closure\s+/i, 'Closure ').replace(/^frontal\s+/i, 'Frontal ').replaceAll('_', ' ×');
}
function codeLabel(code, catalogLabel) {
  const labels = { 'bulk-tape': 'Tóc nối Tape', 'bulk-weft': 'Tóc may thành mành', 'bulk-color-light': 'Màu sáng #24, #613, #60', 'bulk-curly': 'Xoăn', 'bulk-wavy': 'Gợn sóng', 'bulk-u': 'Tóc nối chữ U', 'bulk-i': 'Tóc nối chữ I', 'bulk-v': 'Tóc nối chữ V', 'bulk-flat-tip': 'Tóc nối đầu dẹt', 'bulk-clip-in': 'Tóc kẹp', 'bulk-ponytail': 'Tóc đuôi ngựa', 'weft-color-light': 'Màu sáng #24, #613, #60', 'weft-color-2-18': 'Màu #2–#18', 'weft-wavy': 'Gợn sóng', 'weft-curly': 'Xoăn', 'weft-bone-straight': 'Thẳng', 'weft-color-fashion': 'Màu nhuộm thời trang', 'closure-texture-wave': 'Gợn sóng', 'closure-texture-curly': 'Xoăn', 'closure-texture-bone-straight': 'Thẳng', 'closure-dark-color': 'Màu tối', 'closure-light-color': 'Màu sáng', 'frontal-texture-wave': 'Gợn sóng', 'frontal-texture-curly': 'Xoăn', 'frontal-texture-bone-straight': 'Thẳng', 'frontal-dark-color': 'Màu tối', 'frontal-light-color': 'Màu sáng' };
  if (labels[code]) return labels[code];
  const translated = { Curly:'Xoăn', Wavy:'Gợn sóng', Tape:'Tóc nối Tape', 'Clip-in':'Tóc kẹp', Ponytail:'Tóc đuôi ngựa', 'Dark color':'Màu tối', 'Light color':'Màu sáng', 'Bone straight':'Thẳng', 'Wave, Curly, Bone Straight':'Kiểu tóc Closure / Frontal', 'Make color #2 to #18':'Màu #2–#18', 'Making wavy':'Gợn sóng', 'Making Curly':'Xoăn', 'Make bone straight':'Thẳng' };
  if (translated[catalogLabel]) return translated[catalogLabel];
  if (typeof catalogLabel === 'string' && /[À-ỹđĐ]/i.test(catalogLabel)) return catalogLabel;
  return typeof code === 'string' && code.startsWith('#') ? code : 'Tùy chọn';
}
export const canQuote = (role) => role === 'admin' || role === 'sales_lead';
export const canReadQuotes = (role) => ['admin', 'sales_lead', 'viewer'].includes(role);
export const canManagePricing = (role) => role === 'admin';
export const isValidPriceGroupReason = (reason) => typeof reason === 'string' && reason.trim().length >= 5;

export function buildQuotePayload({ country, region, items, priceGroup, reason, voucherCode, noVoucher, noVoucherReason, chargeableWeightKg, boxCm, carrier, leadId }) {
  const payload = { country, items };
  if (region) payload.region = region;
  if (priceGroup) Object.assign(payload, { priceGroup, reason });
  if (voucherCode) payload.voucherCode = voucherCode;
  if (noVoucher) Object.assign(payload, { noVoucher: true, noVoucherReason });
  if (chargeableWeightKg != null) payload.chargeableWeightKg = Number(chargeableWeightKg);
  if (boxCm) payload.boxCm = boxCm;
  if (carrier) payload.carrier = carrier;
  if (leadId) payload.leadId = leadId;
  return payload;
}

export function buildQuoteCopyText(result, { quoteNumber, date, includeShipping = true } = {}) {
  if (!result) return '';
  const rows = ['TL HAIR — ORDER QUOTATION', ...(quoteNumber ? [`Quotation: ${quoteNumber}`] : []), ...(date ? [`Date: ${date}`] : []), `Destination: ${result.country}`, '', 'ITEMS'];
  for (const [index, line] of (result.lines || []).entries()) rows.push(`${index + 1}. ${line.productLabel || line.description || line.product || 'Product'} — ${line.explanation || `${formatUsd(line.lineTotal)}${line.quantity != null ? ` · ${line.quantity} ${line.unit || ''}` : ''}`}`);
  rows.push('', `Goods value: ${formatUsd(result.subtotal)}`);
  if (result.voucher?.code) rows.push(`Voucher ${result.voucher.code}${result.voucher.name ? ` (${result.voucher.name})` : ''}: -${formatUsd(result.discount)}`);
  rows.push(`Order value: ${formatUsd(result.goodsAfterDiscount ?? result.subtotal)}`);
  if (includeShipping && result.selectedCarrier) rows.push(`Estimated shipping (${result.selectedCarrier}): ≈ ${formatUsd(result.shippingUsd)}`);
  rows.push(`Estimated total: ${formatUsd(includeShipping ? result.total : result.goodsAfterDiscount ?? result.subtotal)}`, '', 'Shipping is an estimate. Import duties and taxes at destination are not included.');
  return rows.join('\n');
}
