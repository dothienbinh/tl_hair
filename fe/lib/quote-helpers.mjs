export const formatUsd = (amount) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount || 0));
export const formatVnd = (amount) => `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Number(amount || 0))} đ`;
export const formatWeight = (kg) => `${new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(kg || 0))} kg`;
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
  for (const [index, line] of (result.lines || []).entries()) rows.push(`${index + 1}. ${line.description || line.product || 'Product'} — ${line.explanation || `${formatUsd(line.lineTotal)}${line.quantity != null ? ` · ${line.quantity} ${line.unit || ''}` : ''}`}`);
  rows.push('', `Goods value: ${formatUsd(result.subtotal)}`);
  if (result.voucher?.code) rows.push(`Voucher ${result.voucher.code}${result.voucher.name ? ` (${result.voucher.name})` : ''}: -${formatUsd(result.discount)}`);
  rows.push(`Order value: ${formatUsd(result.goodsAfterDiscount ?? result.subtotal)}`);
  if (includeShipping && result.selectedCarrier) rows.push(`Estimated shipping (${result.selectedCarrier}): ≈ ${formatUsd(result.shippingUsd)}`);
  rows.push(`Estimated total: ${formatUsd(includeShipping ? result.total : result.goodsAfterDiscount ?? result.subtotal)}`, '', 'Shipping is an estimate. Import duties and taxes at destination are not included.');
  return rows.join('\n');
}
