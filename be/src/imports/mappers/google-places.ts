import { inferCustomerType } from '../../identity/customer-type';
import { placeIdFromMapsUrl } from '../../identity/dedupe';
import { selectPhoneSource } from '../../identity/normalize';
import { describeWebsite } from '../../identity/website';
import type { MapsHours, MapsLocation, MappedRow } from '../mapped-lead';
import { integerValue, numberValue, stringList, text } from './contacts';
import { mapSheetRow } from './sheet';

/**
 * compass/crawler-google-places
 * Main output is camelCase (title, phoneUnformatted, placeId, countryCode, ...).
 * An older export renames those columns ("Title", "Phone Unformatted", "url map")
 * and leaves placeId only inside the query_place_id of "url map".
 * https://apify.com/compass/crawler-google-places
 */
export function mapGooglePlaces(raw: unknown[]): MappedRow[] {
  return raw.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { index, error: 'Google Maps item must be an object' };
    }
    const row = item as Record<string, unknown>;
    return renamedExport(row) ? mapSheetRow(row, index) : mapCanonical(row, index);
  });
}

function renamedExport(row: Record<string, unknown>) {
  const canonical = text(row.title) ?? text(row.placeId) ?? text(row.categoryName);
  if (canonical) return false;
  return 'Title' in row || 'url map' in row || 'Phone Unformatted' in row || 'Category Name' in row;
}

function mapCanonical(row: Record<string, unknown>, index: number): MappedRow {
  const name = text(row.title) ?? text(row.name);
  if (!name) return { index, error: 'Google Maps item is missing title' };
  const mapsUrl = text(row.url);
  const instagrams = Array.isArray(row.instagrams) ? row.instagrams : [];
  const instagram = instagrams.map((value) => text(value)).find((value): value is string => Boolean(value));
  const countryCode = text(row.countryCode);
  const categoryName = text(row.categoryName);
  const categories = stringList(row.categories);
  const website = text(row.website);
  return {
    index,
    lead: {
      businessName: name,
      type: categoryName,
      customerType: inferCustomerType(categoryName, ...(categories ?? [])),
      country: text(row.country) ?? countryCode,
      countryCode,
      city: text(row.city),
      state: text(row.state),
      address: text(row.address) ?? text(row.street),
      street: text(row.street),
      phone: selectPhoneSource(row.phoneUnformatted, row.phone),
      website,
      domain: describeWebsite(website).domain,
      mapsUrl,
      placeId: text(row.placeId) ?? placeIdFromMapsUrl(mapsUrl),
      instagram,
      imageUrl: text(row.imageUrl),
      rating: numberValue(row.totalScore) ?? numberValue(row.rating),
      reviewCount: integerValue(row.reviewsCount),
      categories,
      location: locationOf(row.location),
      openingHours: hoursOf(row.openingHours),
      searchString: text(row.searchString),
      scrapedAt: text(row.scrapedAt),
    },
  };
}

function locationOf(value: unknown): MapsLocation | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as { lat?: unknown; lng?: unknown };
  if (typeof record.lat !== 'number' || typeof record.lng !== 'number') return undefined;
  if (!Number.isFinite(record.lat) || !Number.isFinite(record.lng)) return undefined;
  return { lat: record.lat, lng: record.lng };
}

function hoursOf(value: unknown): MapsHours[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const hours = value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const record = item as { day?: unknown; hours?: unknown };
    const day = text(record.day);
    const span = text(record.hours);
    if (!day || !span) return [];
    return [{ day, hours: span }];
  });
  return hours.length ? hours : undefined;
}
