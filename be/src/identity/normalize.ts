import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

const DEFAULT_REGION: CountryCode = 'VN';

export function phoneRegion(value?: string | null): CountryCode | undefined {
  if (!value) return undefined;
  const code = value.trim().toUpperCase();
  if (!isSupportedCountry(code)) return undefined;
  return code;
}

const INSTAGRAM_RESERVED = new Set([
  'p',
  'reel',
  'reels',
  'stories',
  'explore',
  'accounts',
  'about',
  'direct',
  'tv',
  'invites',
]);

/**
 * E.164. A leading + or 00 keeps the number's own country.
 * Without one, `region` (ISO country, such as a Maps countryCode) is used, otherwise Vietnam.
 */
export function normalizePhone(value?: string | null, region?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const explicitCountry = /^\s*(\+|00)/.test(trimmed);
  const candidate = trimmed.startsWith('00') ? `+${trimmed.slice(2).trim()}` : trimmed;
  const parsed = explicitCountry
    ? parsePhoneNumberFromString(candidate)
    : parsePhoneNumberFromString(candidate, phoneRegion(region) ?? DEFAULT_REGION);
  if (!parsed?.isValid()) return undefined;
  return parsed.number;
}

/** Lowercase handle without @ or a profile URL. Post and reel URLs are not handles. */
export function normalizeInstagram(value?: string | null): string | undefined {
  if (!value) return undefined;
  let handle = value.trim().toLowerCase();
  if (!handle) return undefined;
  handle = handle.replace(/^@+/, '');

  if (handle.includes('instagram.com') || handle.includes('://') || handle.includes('/')) {
    try {
      const url = new URL(handle.includes('://') ? handle : `https://${handle}`);
      const host = url.hostname.replace(/^www\./, '');
      if (host !== 'instagram.com') return undefined;
      const segment = url.pathname.split('/').filter(Boolean)[0]?.replace(/^@+/, '');
      if (!segment || INSTAGRAM_RESERVED.has(segment)) return undefined;
      handle = segment;
    } catch {
      return undefined;
    }
  }

  if (!/^[a-z0-9._]{1,30}$/.test(handle)) return undefined;
  return handle;
}

/** Registrable host only: no scheme, path, query, or leading www. */
export function normalizeWebsite(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/\.$/, '').replace(/^www\./, '');
    if (!host || !host.includes('.') || host.includes(' ')) return undefined;
    return host;
  } catch {
    return undefined;
  }
}

export function normalizeEmail(value?: string | null): string | undefined {
  if (!value) return undefined;
  const email = value.trim().toLowerCase();
  if (!email) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return undefined;
  return email;
}
