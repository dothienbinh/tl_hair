export const LEAD_STATUSES = [
  'new',
  'contacted',
  'replied',
  'interested',
  'won',
  'lost',
  'skipped',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_SKIP_REASONS = [
  'IG không tồn tại',
  'Whatsapp không tồn tại',
  'IG và Whatsapp không tồn tại',
  'Khác',
] as const;

/** Legacy values kept readable until the system-of-record migration rewrites them. */
export const LEGACY_LEAD_STATUSES = ['qualified', 'assigned', 'drafted', 'approved', 'quoted', 'sample', 'converted', 'archived'] as const;

const TRANSITIONS: Record<string, readonly string[]> = {
  new: ['contacted', 'replied', 'lost', 'skipped'],
  contacted: ['replied', 'interested', 'won', 'lost', 'skipped'],
  replied: ['interested', 'won', 'lost', 'skipped'],
  interested: ['won', 'lost', 'skipped'],
  won: [],
  lost: [],
  skipped: ['new'],
};

export function canTransition(from: string, to: string): boolean {
  if (from === to) return true;
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function canEnrichLead(role: string, status: string): boolean {
  void status;
  if (role === 'admin') return true;
  if (role === 'lead_finder') return true;
  return false;
}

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
