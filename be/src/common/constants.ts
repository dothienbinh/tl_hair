export const LEAD_STATUSES = [
  'new',
  'qualified',
  'assigned',
  'contacted',
  'replied',
  'interested',
  'quoted',
  'sample',
  'won',
  'lost',
  'archived',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

/** Legacy values kept readable until the system-of-record migration rewrites them. */
export const LEGACY_LEAD_STATUSES = ['drafted', 'approved', 'converted'] as const;

const TRANSITIONS: Record<string, readonly string[]> = {
  new: ['qualified', 'lost', 'archived'],
  qualified: ['assigned', 'lost', 'archived'],
  assigned: ['contacted', 'lost', 'archived'],
  contacted: ['replied', 'lost', 'archived'],
  replied: ['interested', 'lost', 'archived'],
  interested: ['quoted', 'lost', 'archived'],
  quoted: ['sample', 'won', 'lost', 'archived'],
  sample: ['won', 'lost', 'archived'],
  won: ['archived'],
  lost: ['archived'],
  archived: [],
  drafted: ['qualified', 'assigned', 'lost', 'archived'],
  approved: ['qualified', 'assigned', 'lost', 'archived'],
  converted: ['won', 'lost', 'archived'],
};

export function canTransition(from: string, to: string): boolean {
  if (from === to) return true;
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function canEnrichLead(role: string, status: string): boolean {
  if (role === 'admin') return true;
  if (role === 'lead_finder') return status === 'new' || status === 'qualified';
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
