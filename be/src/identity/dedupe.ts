import { inferPhoneRegion, normalizeEmail, normalizeInstagram, normalizePhone, selectPhoneSource } from './normalize';
import { describeWebsite } from './website';

export const DEDUPE_FIELDS = ['phone', 'instagram', 'facebook', 'website', 'placeId'] as const;
export type DedupeField = (typeof DEDUPE_FIELDS)[number];

export type IdentityInput = {
  phone?: string | null;
  phoneUnformatted?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  instagramUrl?: string | null;
  /** Existing normalized identity values take precedence over a website URL. */
  instagramHandle?: string | null;
  facebookPath?: string | null;
  website?: string | null;
  email?: string | null;
  placeId?: string | null;
  mapsUrl?: string | null;
  googleMapsUrl?: string | null;
  /** ISO country used only when the phone has no + or 00 prefix. */
  countryCode?: string | null;
  country?: string | null;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  callingCode?: string | null;
  market?: string | null;
};

export type IdentityError = { field: string; message: string };

export type LeadIdentity = {
  phoneE164?: string;
  whatsappE164?: string;
  phoneNeedsReview: boolean;
  phoneKeys: string[];
  instagramHandle?: string;
  /** Host, or host+path for shared contact pages and store locators. Absent for social hosts. */
  websiteDomain?: string;
  /** Display host. Absent when the URL belongs to a shared social network. */
  domain?: string;
  /** Host used to group branches that were not merged. */
  chainHost?: string;
  facebookPath?: string;
  email?: string;
  placeId?: string;
  dedupeKeys: string[];
  errors: IdentityError[];
};

export type MatchableLead = {
  _id?: { toString(): string } | string;
  phoneKeys?: string[] | null;
  instagramHandle?: string | null;
  websiteDomain?: string | null;
  domain?: string | null;
  facebookPath?: string | null;
  placeId?: string | null;
};

const INSTAGRAM_ERROR = 'Instagram cần là tên tài khoản hoặc đường dẫn trang cá nhân hợp lệ.';
const WEBSITE_ERROR = 'Website cần có tên miền hợp lệ.';
const EMAIL_ERROR = 'Email không hợp lệ.';
const PLACE_ERROR = 'Mã Google Maps không hợp lệ.';

export function normalizePlaceId(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256) return undefined;
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return undefined;
  return trimmed;
}

/** Reads query_place_id or place_id already stored on a Maps URL. Not an Apify parser. */
export function placeIdFromMapsUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    const queryId = url.searchParams.get('query_place_id') ?? url.searchParams.get('place_id');
    if (queryId) return normalizePlaceId(queryId);
  } catch {
    // Apify may provide a Maps URL fragment that is not accepted by URL.
  }
  const raw = decodeURIComponent(trimmed);
  const match = raw.match(/(?:place_id:|!1s)([A-Za-z0-9_-]{5,})/i) ?? raw.match(/\b(ChIJ[A-Za-z0-9_-]{10,})\b/);
  return normalizePlaceId(match?.[1]);
}

/**
 * One normalizer for create, /leads/check, /imports, and the migration.
 * Invalid values are reported in `errors` and omitted from the keys.
 * A lead with only an Instagram handle is valid: phone and placeId stay empty.
 */
export function inspectIdentity(input: IdentityInput): LeadIdentity {
  const phoneRaw = selectPhoneSource(input.phoneUnformatted, input.phone);
  const whatsappRaw = blank(input.whatsapp);
  const instagramRaw = blank(input.instagram) ?? blank(input.instagramUrl);
  const websiteRaw = blank(input.website);
  const emailRaw = blank(input.email);
  const placeRaw = blank(input.placeId);
  const errors: IdentityError[] = [];

  const region = inferPhoneRegion(input);
  const phoneE164 = phoneRaw ? normalizePhone(phoneRaw, region) : undefined;
  const whatsappE164 = whatsappRaw ? normalizePhone(whatsappRaw, region) : undefined;
  const site = describeWebsite(websiteRaw);
  const instagramHandle = (instagramRaw ? normalizeInstagram(instagramRaw) : undefined)
    ?? blank(input.instagramHandle)?.toLowerCase()
    ?? site.instagramHandle;
  const facebookPath = blank(input.facebookPath)?.toLowerCase() ?? site.facebookPath;
  const email = emailRaw ? normalizeEmail(emailRaw) : undefined;
  const explicitPlaceId = placeRaw ? normalizePlaceId(placeRaw) : undefined;
  const placeId = explicitPlaceId ?? placeIdFromMapsUrl(input.mapsUrl) ?? placeIdFromMapsUrl(input.googleMapsUrl);

  if (instagramRaw && !instagramHandle) errors.push({ field: 'instagram', message: INSTAGRAM_ERROR });
  if (websiteRaw && !site.host) errors.push({ field: 'website', message: WEBSITE_ERROR });
  if (emailRaw && !email) errors.push({ field: 'email', message: EMAIL_ERROR });
  if (placeRaw && !explicitPlaceId) errors.push({ field: 'placeId', message: PLACE_ERROR });

  const phoneKeys = [...new Set([phoneE164, whatsappE164].filter((value): value is string => Boolean(value)))];
  const dedupeKeys = [
    ...phoneKeys.map((value) => `phone:${value}`),
    instagramHandle ? `instagram:${instagramHandle}` : undefined,
    facebookPath ? `facebook:${facebookPath}` : undefined,
    site.websiteDomain ? `website:${site.websiteDomain}` : undefined,
    placeId ? `place:${placeId}` : undefined,
  ].filter((value): value is string => Boolean(value));

  return {
    phoneE164,
    whatsappE164,
    phoneNeedsReview: Boolean((phoneRaw && !phoneE164) || (whatsappRaw && !whatsappE164)),
    phoneKeys,
    instagramHandle,
    websiteDomain: site.websiteDomain,
    domain: site.domain,
    chainHost: site.chainHost,
    facebookPath,
    email,
    placeId,
    dedupeKeys,
    errors,
  };
}

/** Two Google places are different businesses even when they share a chain domain or HQ phone. */
export function placesDiverge(left?: string | null, right?: string | null) {
  return Boolean(left && right && left !== right);
}

export function matchedFields(lead: MatchableLead, identity: LeadIdentity): DedupeField[] {
  const matched: DedupeField[] = [];
  const diverge = placesDiverge(lead.placeId, identity.placeId);
  const phones = new Set(lead.phoneKeys ?? []);
  if (!diverge && identity.phoneKeys.some((phone) => phones.has(phone))) matched.push('phone');
  if (identity.instagramHandle && lead.instagramHandle === identity.instagramHandle) matched.push('instagram');
  if (identity.facebookPath && lead.facebookPath === identity.facebookPath) matched.push('facebook');
  if (!diverge && identity.websiteDomain && lead.websiteDomain === identity.websiteDomain) matched.push('website');
  if (identity.placeId && lead.placeId === identity.placeId) matched.push('placeId');
  return matched;
}

/** Same chain or HQ number, but different place ids, so the import must not merge them. */
export function relatedFields(lead: MatchableLead, identity: LeadIdentity): Array<'phone' | 'website'> {
  if (!placesDiverge(lead.placeId, identity.placeId)) return [];
  const related: Array<'phone' | 'website'> = [];
  const phones = new Set(lead.phoneKeys ?? []);
  if (identity.phoneKeys.some((phone) => phones.has(phone))) related.push('phone');
  const host = identity.chainHost ?? identity.domain;
  if (host && lead.domain === host) related.push('website');
  else if (identity.websiteDomain && lead.websiteDomain === identity.websiteDomain) related.push('website');
  return related;
}

export function matchFilter(identity: LeadIdentity): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = [];
  if (identity.phoneKeys.length) clauses.push({ phoneKeys: { $in: identity.phoneKeys } });
  if (identity.instagramHandle) clauses.push({ instagramHandle: identity.instagramHandle });
  if (identity.facebookPath) clauses.push({ facebookPath: identity.facebookPath });
  if (identity.websiteDomain) clauses.push({ websiteDomain: identity.websiteDomain });
  if (identity.domain) clauses.push({ domain: identity.domain });
  if (identity.placeId) clauses.push({ placeId: identity.placeId });
  return clauses;
}

export function leadId(lead: MatchableLead) {
  if (!lead._id) return '';
  return typeof lead._id === 'string' ? lead._id : lead._id.toString();
}

function blank(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
