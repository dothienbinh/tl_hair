import { getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

const COUNTRY_ALIASES: Record<string, CountryCode> = {
  us: 'US', usa: 'US', 'united states': 'US', 'united states of america': 'US', america: 'US', mỹ: 'US', my: 'US',
  ca: 'CA', canada: 'CA',
  mx: 'MX', mexico: 'MX', méxico: 'MX',
  gb: 'GB', uk: 'GB', 'united kingdom': 'GB', england: 'GB', britain: 'GB', anh: 'GB',
  au: 'AU', australia: 'AU', úc: 'AU', uc: 'AU',
  vn: 'VN', vietnam: 'VN', 'viet nam': 'VN', 'việt nam': 'VN',
  th: 'TH', thailand: 'TH', thai: 'TH', ไทย: 'TH',
  de: 'DE', germany: 'DE', deutschland: 'DE', đức: 'DE', duc: 'DE',
  fr: 'FR', france: 'FR', pháp: 'FR', phap: 'FR',
  ae: 'AE', 'united arab emirates': 'AE', uae: 'AE', 'các tiểu vương quốc ả rập thống nhất': 'AE',
  sg: 'SG', singapore: 'SG',
  ph: 'PH', philippines: 'PH', pilipinas: 'PH',
};

function countryKey(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
}

const COUNTRY_NAMES = new Map<string, CountryCode>();
for (const country of getCountries()) {
  for (const locale of ['en', 'vi']) {
    const name = countryKey(new Intl.DisplayNames([locale], { type: 'region' }).of(country) ?? '');
    if (name) COUNTRY_NAMES.set(name, country);
  }
}
const US_STATE_CODES = new Set('al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc'.split(' '));
const US_STATE_NAMES = new Set('alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|dc'.split('|'));

/** Resolve country names, ISO codes, calling codes, and common address suffixes. */
export function phoneRegion(value?: string | null): CountryCode | undefined {
  if (!value) return undefined;
  const raw = value.trim();
  const upper = raw.toUpperCase();
  if (isSupportedCountry(upper)) return upper as CountryCode;
  const callingCodes: Record<string, CountryCode> = { '+1': 'US', '1': 'US', '+52': 'MX', '52': 'MX', '+44': 'GB', '44': 'GB', '+61': 'AU', '61': 'AU', '+84': 'VN', '84': 'VN', '+66': 'TH', '66': 'TH', '+49': 'DE', '49': 'DE', '+33': 'FR', '33': 'FR', '+971': 'AE', '971': 'AE', '+65': 'SG', '65': 'SG', '+63': 'PH', '63': 'PH' };
  if (callingCodes[raw]) return callingCodes[raw];
  const direct = COUNTRY_ALIASES[countryKey(raw)];
  if (direct) return direct;
  const normalized = countryKey(raw);
  const knownName = COUNTRY_NAMES.get(normalized);
  if (knownName) return knownName;
  const suffixes: Array<[RegExp, CountryCode]> = [
    [/\b(?:usa|u s a|united states(?: of america)?|america|my)\s*$/, 'US'],
    [/\b(?:canada)\s*$/, 'CA'], [/\b(?:mexico|mexico)\s*$/, 'MX'],
    [/\b(?:united kingdom|great britain|uk|england|anh)\s*$/, 'GB'],
    [/\b(?:australia|uc)\s*$/, 'AU'], [/\b(?:vietnam|viet nam)\s*$/, 'VN'],
  ];
  for (const [pattern, region] of suffixes) if (pattern.test(normalized)) return region;
  for (const [name, country] of COUNTRY_NAMES) if (normalized.endsWith(`, ${name}`) || normalized.endsWith(` ${name}`)) return country;
  // A two-letter US state code at the end of a comma-delimited address is a useful market hint.
  const tail = normalized.match(/(?:,|\s)([a-z]{2})\s*$/)?.[1];
  if (tail && US_STATE_CODES.has(tail)) return 'US';
  return undefined;
}

export function inferPhoneRegion(input: { country?: string | null; countryCode?: string | null; city?: string | null; state?: string | null; address?: string | null; callingCode?: string | null; market?: string | null }): CountryCode | undefined {
  const direct = [input.countryCode, input.country, input.market, input.callingCode].map(phoneRegion).find(Boolean);
  if (direct) return direct;
  const state = countryKey(input.state ?? '');
  if (US_STATE_NAMES.has(state) || US_STATE_CODES.has(state)) return 'US';
  return phoneRegion(input.address) ?? phoneRegion(input.city);
}

/** Crawler payloads can contain a null/blank formatted phone alongside a usable unformatted value. */
export function selectPhoneSource(phoneUnformatted?: unknown, phone?: unknown): string | undefined {
  for (const value of [phoneUnformatted, phone]) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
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
 * Without one, a known region is required. We never guess a default country.
 */
export function normalizePhone(value?: string | null, region?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().replace(/[’']+$/g, '').trim();
  if (!trimmed) return undefined;
  const explicitCountry = /^\s*(\+|00)/.test(trimmed);
  let candidate = trimmed.startsWith('00') ? `+${trimmed.slice(2).trim()}` : trimmed;
  const legacyMexicoMobile = /^\+521(\d{10})$/.exec(candidate.replace(/[^\d+]/g, ''));
  if (legacyMexicoMobile) candidate = `+52${legacyMexicoMobile[1]}`;
  else if (!explicitCountry && phoneRegion(region) === 'MX') {
    const localDigits = candidate.replace(/\D/g, '');
    const legacyLocalMobile = /^1(\d{10})$/.exec(localDigits);
    if (legacyLocalMobile) candidate = `+52${legacyLocalMobile[1]}`;
  }
  const resolvedRegion = phoneRegion(region);
  let parsed = explicitCountry
    ? parsePhoneNumberFromString(candidate)
    : (resolvedRegion ? parsePhoneNumberFromString(candidate, resolvedRegion) : undefined);
  // Some crawlers omit '+' while retaining the international calling code (e.g. 44 7...).
  // Prefer that interpretation only when the prefix matches the resolved market and libphonenumber validates it.
  if (!explicitCountry && resolvedRegion) {
    const digits = candidate.replace(/\D/g, '');
    const callingCode = getCountryCallingCode(resolvedRegion);
    if (digits.startsWith(callingCode)) {
      const international = parsePhoneNumberFromString(`+${digits}`);
      if (international?.isValid() && international.countryCallingCode === callingCode) parsed = international;
    }
  }
  if (!parsed?.isValid()) return undefined;
  return parsed.number;
}

/** Lowercase handle without @ or a profile URL. Post and reel URLs are not handles. */
export function normalizeInstagram(value?: string | null): string | undefined {
  if (!value) return undefined;
  let handle = value.trim().toLowerCase();
  if (!handle) return undefined;
  handle = handle.replace(/^@+/, '');

  if (handle.includes('instagram.com') || handle.includes('instagr.am') || handle.includes('://') || handle.includes('/')) {
    try {
      const url = new URL(handle.includes('://') ? handle : `https://${handle}`);
      const host = url.hostname.replace(/^(www|m)\./, '');
      if (host !== 'instagram.com' && host !== 'instagr.am') return undefined;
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
