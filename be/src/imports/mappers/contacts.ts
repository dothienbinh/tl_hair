/** Pulls public contact strings out of bios, captions, and business fields. Not an Apify parser. */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const WHATSAPP = /(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com\/send\?phone=)\/?\+?(\d{8,15})/gi;
const PLUS_PHONE = /(?:^|[^\d])(\+\d[\d\s().-]{7,}\d)/g;

export type ScrapedContacts = {
  email?: string;
  phone?: string;
  whatsapp?: string;
};

export function contactsFromText(value?: string | null): ScrapedContacts {
  if (!value) return {};
  const email = first(value, EMAIL)?.toLowerCase();
  const whatsappMatch = firstGroup(value, WHATSAPP);
  const plus = firstGroup(value, PLUS_PHONE);
  const whatsapp = whatsappMatch ? `+${whatsappMatch}` : undefined;
  const phone = plus?.replace(/[^\d+]/g, '');
  return {
    email,
    whatsapp,
    phone: phone && phone !== whatsapp ? phone : undefined,
  };
}

export function businessAddress(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const parts = ['street_address', 'street', 'city_name', 'city', 'zip_code', 'zip']
    .map((key) => record[key])
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim());
  return parts.length ? parts.join(', ') : undefined;
}

export function text(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export function numberValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function integerValue(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

export function stringList(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    const items = value.map((item) => text(item)).filter((item): item is string => Boolean(item));
    return items.length ? items : undefined;
  }
  const raw = text(value);
  if (!raw) return undefined;
  if (raw.startsWith('[')) {
    try {
      return stringList(JSON.parse(raw) as unknown);
    } catch {
      return [raw];
    }
  }
  return [raw];
}

function first(value: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  return pattern.exec(value)?.[0];
}

function firstGroup(value: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  return pattern.exec(value)?.[1];
}
