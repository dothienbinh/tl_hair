export const LEAD_STATUSES = [
  'new',
  'qualified',
  'drafted',
  'approved',
  'contacted',
  'replied',
  'interested',
  'converted',
] as const;

export const VIBE_CATEGORIES = [
  'luxury',
  'beauty',
  'transformation',
  'factory',
  'clean',
  'soft_feminine',
  'premium_salon',
  'wholesale_supplier',
  'before_after',
  'packaging',
] as const;

export const PRODUCT_VIBE_MAP: Record<string, string[]> = {
  bulk_hair: ['luxury', 'premium_salon', 'wholesale_supplier'],
  weft: ['beauty', 'transformation', 'premium_salon'],
  tape_in: ['beauty', 'soft_feminine', 'premium_salon'],
  keratin: ['beauty', 'transformation'],
  clip_in: ['soft_feminine', 'before_after'],
  closure: ['transformation', 'beauty'],
  frontal: ['transformation', 'before_after'],
  factory_process: ['factory', 'clean', 'wholesale_supplier'],
  packaging: ['clean', 'factory', 'wholesale_supplier'],
};

export const TREND_HASHTAGS = [
  '#hairextensions',
  '#vietnamesehair',
  '#hairvendor',
  '#hairvendors',
  '#hairextensionsupplier',
  '#bulkhairextensions',
  '#wefthair',
  '#tapeinhairextensions',
  '#keratinhairextensions',
  '#lacefrontal',
  '#hairfactory',
  '#rawvietnamesehair',
];
