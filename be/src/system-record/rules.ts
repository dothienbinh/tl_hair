export const DEFAULT_DUPLICATE_RULES = {
  enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true },
  minimumMatches: 2,
};

export const DEFAULT_SCORE_WEIGHTS = {
  phoneWhatsapp: 30,
  instagram: 25,
  website: 15,
  email: 10,
  address: 10,
  facebook: 5,
  suitableCustomerType: 5,
};

export type DuplicateIdentity = {
  name?: string;
  phone?: string | string[];
  instagram?: string;
  placeId?: string;
  domain?: string;
};

export function normalizeMatchName(value?: string | null) {
  return value?.replace(/[Đđ]/g, (letter) => letter === 'Đ' ? 'D' : 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '') ?? '';
}

export function duplicateMatch(left: DuplicateIdentity, right: DuplicateIdentity, rules = DEFAULT_DUPLICATE_RULES) {
  const fields = Object.keys(rules.enabled).filter((key) => rules.enabled[key as keyof typeof rules.enabled]);
  const hasValue = (record: DuplicateIdentity, field: string) => Boolean(record[field as keyof DuplicateIdentity]);
  const comparable = fields.filter((field) => hasValue(left, field) && hasValue(right, field));
  const matched = comparable.filter((field) => {
    const leftValue = left[field as keyof DuplicateIdentity];
    const rightValue = right[field as keyof DuplicateIdentity];
    if (field !== 'phone') return leftValue === rightValue;
    const leftPhones = Array.isArray(leftValue) ? leftValue : leftValue ? [leftValue] : [];
    const rightPhones = Array.isArray(rightValue) ? rightValue : rightValue ? [rightValue] : [];
    return leftPhones.some((phone) => rightPhones.includes(phone));
  });
  const required = Math.max(2, rules.minimumMatches);
  return { duplicate: matched.length >= required && matched.length > comparable.length / 2, matchedOn: matched, comparableCount: comparable.length };
}

export type ScoreInput = {
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  website?: string;
  email?: string;
  address?: string;
  facebook?: string;
  suitableCustomerType?: boolean;
};

export function isSuitableCustomerType(...values: Array<string | undefined | null>) {
  const normalized = values.filter(Boolean).join(' ').toLowerCase().replace(/[_-]+/g, ' ');
  if (!normalized || normalized === 'other' || normalized.includes('not suitable')) return false;
  return normalized.trim() === 'salon'
    || /\b(hair|extension|supplier|wholesale|wholesaler|vendor|wig|beauty supply)\b/.test(normalized);
}

export function scoreInputFromRecord(doc: {
  phoneE164?: string | null;
  whatsappE164?: string | null;
  instagramHandle?: string | null;
  websiteDomain?: string | null;
  email?: string | null;
  address?: string | null;
  facebookPath?: string | null;
  facebook?: string | null;
  customerType?: string | null;
  type?: string | null;
}): ScoreInput {
  return {
    phone: doc.phoneE164 ?? undefined,
    whatsapp: doc.whatsappE164 ?? undefined,
    instagram: doc.instagramHandle ?? undefined,
    website: doc.websiteDomain ?? undefined,
    email: doc.email ?? undefined,
    address: doc.address ?? undefined,
    facebook: doc.facebookPath || doc.facebook || undefined,
    suitableCustomerType: isSuitableCustomerType(doc.customerType, doc.type),
  };
}

export function scoreLead(input: ScoreInput, weights = DEFAULT_SCORE_WEIGHTS) {
  const score = (input.phone || input.whatsapp ? weights.phoneWhatsapp : 0)
    + (input.instagram ? weights.instagram : 0)
    + (input.website ? weights.website : 0)
    + (input.email ? weights.email : 0)
    + (input.address ? weights.address : 0)
    + (input.facebook ? weights.facebook : 0)
    + (input.suitableCustomerType ? weights.suitableCustomerType : 0);
  return Math.max(0, Math.min(100, score));
}

export const NEW_STATUSES = ['new', 'contacted', 'replied', 'interested', 'won', 'lost'] as const;
export type NewLeadStatus = (typeof NEW_STATUSES)[number];

const allowed: Record<NewLeadStatus, NewLeadStatus[]> = {
  new: ['contacted', 'lost'],
  contacted: ['replied', 'interested', 'won', 'lost'],
  replied: ['interested', 'won', 'lost'],
  interested: ['won', 'lost'],
  won: [],
  lost: [],
};

export function assertStatusTransition(from: NewLeadStatus, to: NewLeadStatus, actorRole: string, lostReason?: string) {
  if (from === to) return;
  if (from === 'lost' && to === 'new' && actorRole === 'admin') return;
  if (from === 'lost' && to === 'new') throw new Error('Chỉ Admin được mở lại khách Không thành');
  if (!allowed[from].includes(to)) throw new Error(`Không thể chuyển trạng thái từ ${from} sang ${to}`);
  if (to === 'lost' && !lostReason?.trim()) throw new Error('Bắt buộc nhập lý do Không thành');
}

export function firstContactCountInVietnamDay(events: Array<{ at: Date; firstContact?: boolean }>, now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const start = new Date(`${parts}T00:00:00+07:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return events.filter((event) => event.firstContact && event.at >= start && event.at < end).length;
}

export function holdExpired(holdUntil: Date | undefined, now: Date) {
  return Boolean(holdUntil && holdUntil.getTime() <= now.getTime());
}

export function shouldAutoLose(reminderCountInWindow: number, replied: boolean, maxReminders: number) {
  return !replied && reminderCountInWindow >= maxReminders;
}
