import { inferCustomerType } from '../../identity/customer-type';
import { placeIdFromMapsUrl } from '../../identity/dedupe';
import { describeWebsite } from '../../identity/website';
import type { MappedRow } from '../mapped-lead';
import { stringList, text } from './contacts';

/**
 * Owner's cleaned Google Sheet of US / North America Maps leads.
 * Actor id is `sheet:<tab name>`, for example `sheet:Trang tính1`.
 * The same row shape covers the older renamed-column export
 * (Title, Phone Unformatted, url map) which has no callingCode.
 */
export function mapSheet(raw: unknown[]): MappedRow[] {
  return unwrapSheet(raw).map((item, index) => mapSheetRow(item, index));
}

export function mapSheetRow(item: unknown, index: number): MappedRow {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { index, error: 'Sheet row must be an object' };
  }
  const row = item as Record<string, unknown>;
  const name = text(row.Title) ?? text(row.title);
  if (!name) return { index, error: 'Sheet row is missing Title' };
  const mapsUrl = text(row['url map']) ?? text(row.url);
  const countryCode = text(row['Country Code']) ?? text(row.countryCode);
  const categoryName = text(row['Category Name']) ?? text(row.categoryName);
  const categories = stringList(row.Categories) ?? stringList(row.categories);
  const located = parseCityStateCountry(text(row.address), countryCode);
  const websiteRaw = text(row.Website) ?? text(row.website);
  const site = describeWebsite(websiteRaw);
  const phone = sheetPhone(row);
  return {
    index,
    lead: {
      businessName: name,
      type: categoryName,
      customerType: inferCustomerType(categoryName, ...(categories ?? [])),
      country: countryCode ?? located.country,
      countryCode: countryCode ?? located.country,
      city: located.city,
      state: located.state,
      address: text(row.address),
      street: streetText(row.Street ?? row.street),
      phone,
      callingCode: callingCodeOf(row.callingCode),
      website: site.host ? websiteRaw : undefined,
      domain: site.domain,
      instagram: site.instagramHandle,
      facebook: site.facebookPath ? websiteRaw : undefined,
      mapsUrl,
      placeId: text(row.placeId) ?? placeIdFromMapsUrl(mapsUrl),
      imageUrl: text(row['img Url']) ?? text(row.imageUrl) ?? text(row.img),
      categories,
      searchString: text(row['Search String']) ?? text(row.searchString),
      scrapedAt: text(row.ScrapedAt) ?? text(row.scrapedAt),
    },
  };
}

/** A one-element array holding `{ rows: [...] }` is the sheet file wrapper. */
export function unwrapSheet(raw: unknown[]): unknown[] {
  if (raw.length !== 1) return raw;
  const only = raw[0];
  if (!only || typeof only !== 'object' || Array.isArray(only)) return raw;
  const rows = (only as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) return raw;
  return rows;
}

function sheetPhone(row: Record<string, unknown>): string | undefined {
  const explicit = cleanPhone(row['Phone Unformatted']) ?? cleanPhone(row.phoneUnformatted);
  const display = cleanPhone(row.Phone) ?? cleanPhone(row.phone);
  return explicit ?? display;
}

/** Sheet cells keep a trailing apostrophe. A cell that is only `'` is empty. */
export function cleanPhone(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  const raw = text(value)?.replace(/['’]+$/g, '').trim();
  return raw || undefined;
}

export function streetText(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const whole = Math.trunc(value);
    return value === whole ? String(whole) : String(value);
  }
  return text(value);
}

function callingCodeOf(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(Math.abs(value)));
  const raw = text(value);
  if (!raw || !/^\d{1,4}$/.test(raw)) return undefined;
  return raw;
}

/** "City, State, Country", or borough, city, state, country. Blank ", ," is ignored. */
export function parseCityStateCountry(address?: string, countryCode?: string): { city?: string; state?: string; country?: string } {
  if (!address) return {};
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return {};
  if (parts.length === 2 && !countryCode) {
    const [first, second] = parts;
    if (/\d/.test(first)) return { state: second };
    return { city: first, state: second };
  }
  const country = parts[parts.length - 1];
  const state = parts[parts.length - 2];
  const cityParts = parts.length >= 4 && /\d/.test(parts[0]) ? parts.slice(1, -2) : parts.slice(0, -2);
  const city = parts.length >= 3 ? cityParts.join(', ') : undefined;
  return { city, state, country };
}
