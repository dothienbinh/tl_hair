import { normalizeEmail, normalizeInstagram, normalizePhone } from './normalize';
import { describeWebsite } from './website';

export const DEDUPE_FIELDS = ['phone', 'instagram', 'facebook', 'website', 'placeId'] as const;
export type DedupeField = (typeof DEDUPE_FIELDS)[number];

export type IdentityInput = {
  phone?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  instagramUrl?: string | null;
  website?: string | null;
  email?: string | null;
  placeId?: string | null;
  mapsUrl?: string | null;
  googleMapsUrl?: string | null;
  /** ISO country used only when the phone has no + or 00 prefix. */
  countryCode?: string | null;
};

export type IdentityError = { field: string; message: string };

export type LeadIdentity = {
  phoneE164?: string;
  whatsappE164?: string;
  phoneKeys: string[];
  instagramHandle?: string;
  /** Host, or host+path for a store locator. Absent for social and directory sites. */
  websiteDomain?: string;
  /** Display host. Absent when the URL is a shared social, link, booking, or directory site. */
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

const PHONE_ERROR = 'Phone number could not be normalized to E.164. Include a country code, or use a Vietnam number without one.';
const WHATSAPP_ERROR = 'WhatsApp number could not be normalized to E.164. Include a country code, or use a Vietnam number without one.';
const INSTAGRAM_ERROR = 'Instagram value must be a handle or a profile URL, without @.';
const WEBSITE_ERROR = 'Website must include a domain name.';
const EMAIL_ERROR = 'Email address is not valid.';
const PLACE_ERROR = 'placeId must be a Google place id (letters, numbers, _ or -).';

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
    return normalizePlaceId(url.searchParams.get('query_place_id') ?? url.searchParams.get('place_id'));
  } catch {
    return undefined;
  }
}

/**
 * One normalizer for create, /leads/check, /imports, and the migration.
 * Invalid values are reported in `errors` and omitted from the keys.
 * A lead with only an Instagram handle is valid: phone and placeId stay empty.
 */
export function inspectIdentity(input: IdentityInput): LeadIdentity {
  const phoneRaw = blank(input.phone);
  const whatsappRaw = blank(input.whatsapp);
  const instagramRaw = blank(input.instagram) ?? blank(input.instagramUrl);
  const websiteRaw = blank(input.website);
  const emailRaw = blank(input.email);
  const placeRaw = blank(input.placeId);
  const errors: IdentityError[] = [];

  const phoneE164 = phoneRaw ? normalizePhone(phoneRaw, input.countryCode) : undefined;
  const whatsappE164 = whatsappRaw ? normalizePhone(whatsappRaw, input.countryCode) : undefined;
  const site = describeWebsite(websiteRaw);
  const instagramHandle = (instagramRaw ? normalizeInstagram(instagramRaw) : undefined) ?? site.instagramHandle;
  const email = emailRaw ? normalizeEmail(emailRaw) : undefined;
  const explicitPlaceId = placeRaw ? normalizePlaceId(placeRaw) : undefined;
  const placeId = explicitPlaceId ?? placeIdFromMapsUrl(input.mapsUrl) ?? placeIdFromMapsUrl(input.googleMapsUrl);

  if (phoneRaw && !phoneE164) errors.push({ field: 'phone', message: PHONE_ERROR });
  if (whatsappRaw && !whatsappE164) errors.push({ field: 'whatsapp', message: WHATSAPP_ERROR });
  if (instagramRaw && !instagramHandle) errors.push({ field: 'instagram', message: INSTAGRAM_ERROR });
  if (websiteRaw && !site.host) errors.push({ field: 'website', message: WEBSITE_ERROR });
  if (emailRaw && !email) errors.push({ field: 'email', message: EMAIL_ERROR });
  if (placeRaw && !explicitPlaceId) errors.push({ field: 'placeId', message: PLACE_ERROR });

  const phoneKeys = [...new Set([phoneE164, whatsappE164].filter((value): value is string => Boolean(value)))];
  const dedupeKeys = [
    ...phoneKeys.map((value) => `phone:${value}`),
    instagramHandle ? `instagram:${instagramHandle}` : undefined,
    site.facebookPath ? `facebook:${site.facebookPath}` : undefined,
    site.websiteDomain ? `website:${site.websiteDomain}` : undefined,
    placeId ? `place:${placeId}` : undefined,
  ].filter((value): value is string => Boolean(value));

  return {
    phoneE164,
    whatsappE164,
    phoneKeys,
    instagramHandle,
    websiteDomain: site.websiteDomain,
    domain: site.domain,
    chainHost: site.chainHost,
    facebookPath: site.facebookPath,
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
