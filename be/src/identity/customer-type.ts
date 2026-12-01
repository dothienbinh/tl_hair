export const CUSTOMER_TYPES = ['vendor', 'beauty_supply', 'salon', 'other'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

const BEAUTY_SUPPLY = [
  'beauty supply',
  'barber supply',
  'wig shop',
  'cosmetics store',
  'beauty product',
  'health and beauty shop',
  'beauty products',
];

const VENDOR = ['supplier', 'wholesaler', 'wholesale', 'vendor', 'distributor'];

const SALON = [
  'salon',
  'hairdresser',
  'barber',
  'technician',
  'spa',
  'waxing',
  'nail',
  'stylist',
  'beautician',
  'eyelash',
  'eyebrow',
  'hair removal',
  'make-up',
  'makeup',
  'tanning',
  'hair replacement',
];

/** Category name wins. Later labels are used only when the name does not classify. */
export function inferCustomerType(...labels: Array<string | null | undefined>): CustomerType {
  const texts = labels
    .flatMap((label) => (label ? [label] : []))
    .map((label) => label.trim().toLowerCase())
    .filter(Boolean);
  if (!texts.length) return 'other';
  const primary = classify(texts[0]);
  if (primary !== 'other') return primary;
  for (const text of texts.slice(1)) {
    const kind = classify(text);
    if (kind !== 'other') return kind;
  }
  return 'other';
}

function classify(text: string): CustomerType {
  if (BEAUTY_SUPPLY.some((keyword) => text.includes(keyword))) return 'beauty_supply';
  if (VENDOR.some((keyword) => text.includes(keyword))) return 'vendor';
  if (SALON.some((keyword) => text.includes(keyword))) return 'salon';
  return 'other';
}
