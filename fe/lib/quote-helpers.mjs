export const formatUsd = (amount) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(typeof amount === 'string' ? Number(amount) : Number(amount || 0));
export const formatVnd = (amount) => `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Number(amount || 0))} ₫`;
export const formatWeight = (kg) => `${new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(kg || 0))} kg`;
export function initialQuoteDestination() { return { country: 'US', group: 'A' }; }
export function isValidQuoteDraft(draft) {
  return draft?.version === 1 && typeof draft.country === 'string' && /^[A-Z]{2}$/.test(draft.country) && Array.isArray(draft.items) && draft.items.every((item) => item && typeof item.id === 'string' && [1, 2, 3].includes(Number(item.table)) && typeof item.product === 'string' && Number.isFinite(Number(item.quantity)) && Array.isArray(item.options) && item.surchargeAmountsCents && typeof item.surchargeAmountsCents === 'object');
}
export function quoteLineLabel(line, catalog = []) {
  const item = line.item || line;
  const product = catalog.flatMap((g) => g.products || []).find((p) => p.product === item.product && Number(p.table) === Number(item.table));
  const rawProduct = String(item.product || '');
  const fallbackProduct = item.table === 1 ? 'Bulk' : item.table === 2 ? rawProduct.replace(/^closure_/, 'Closure ').replace(/^frontal_/, 'Frontal ').replaceAll('_', ' ×') : 'Weft';
  const name = product?.productLabel || line.productLabel || line.description || fallbackProduct;
  const grade = item.grade && item.table !== 2 ? ` – ${item.grade}` : '';
  const inch = item.lengthInch ? ` – ${item.lengthInch}\"` : '';
  const options = (item.options || []).map((code) => line.optionLabels?.[code] || codeLabel(code)).filter(Boolean);
  const quantityValue = Number(item.quantity ?? line.quantity);
  const quantity = `${Number.isInteger(quantityValue) ? quantityValue : String(quantityValue)} ${unitLabel(item.unit || line.unit || (item.table === 2 ? 'pcs' : ''))}`.trim();
  return `${name}${grade}${inch}${options.length ? ` – ${options.join(' – ')}` : ''} · ${quantity}`;
}
function unitLabel(unit) { return ({ pcs: 'cái', piece: 'cái', pieces: 'cái' })[unit] || unit; }
function codeLabel(code) {
  const labels = { 'bulk-tape': 'Tape', 'bulk-curly': 'Curly', 'bulk-wavy': 'Wavy', 'closure-curly': 'Curly', 'closure-wavy': 'Wavy', 'bulk-weft': 'Weft' };
  return labels[code] || String(code || '').replaceAll('_', ' ').replaceAll('-', ' ').replace(/\b\w/g, (x) => x.toUpperCase());
}
export const canQuote = (role) => role === 'admin' || role === 'sales_lead';
export const canReadQuotes = (role) => ['admin', 'sales_lead', 'viewer'].includes(role);
export const canManagePricing = (role) => role === 'admin';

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
  const rows = ['TL HAIR — ORDER QUOTATION', ...(quoteNumber ? [`Quotation: ${quoteNumber}`] : []), ...(date ? [`Date: ${date}`] : []), `Destination: ${result.country} · Price group ${result.priceGroup}`, '', 'ITEMS'];
  for (const [index, line] of (result.lines || []).entries()) rows.push(`${index + 1}. ${line.productLabel || line.description || line.product || 'Product'} — ${line.explanation || `${formatUsd(line.lineTotal)}${line.quantity != null ? ` · ${line.quantity} ${line.unit || ''}` : ''}`}`);
  rows.push('', `Goods value: ${formatUsd(result.subtotal)}`);
  if (result.voucher?.code) rows.push(`Voucher ${result.voucher.code}${result.voucher.name ? ` (${result.voucher.name})` : ''}: -${formatUsd(result.discount)}`);
  rows.push(`Order value: ${formatUsd(result.goodsAfterDiscount ?? result.subtotal)}`);
  if (includeShipping && result.selectedCarrier) rows.push(`Estimated shipping (${result.selectedCarrier}): ≈ ${formatUsd(result.shippingUsd)}`);
  rows.push(`Estimated total: ${formatUsd(includeShipping ? result.total : result.goodsAfterDiscount ?? result.subtotal)}`, '', 'Shipping is an estimate. Import duties and taxes at destination are not included.');
  return rows.join('\n');
}
