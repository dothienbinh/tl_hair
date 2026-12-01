import type { MappedRow } from '../mapped-lead';
import { integerValue, numberValue, text } from './contacts';

/**
 * compass/crawler-google-places
 * Documented fields: title, phone, phoneUnformatted, website, placeId, totalScore,
 * reviewsCount, address, city, countryCode, categoryName, url, instagrams.
 * https://apify.com/compass/crawler-google-places
 */
export function mapGooglePlaces(raw: unknown[]): MappedRow[] {
  return raw.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { index, error: 'Google Maps item must be an object' };
    }
    const row = item as Record<string, unknown>;
    const name = text(row.title) ?? text(row.name);
    if (!name) return { index, error: 'Google Maps item is missing title' };
    const instagrams = Array.isArray(row.instagrams) ? row.instagrams : [];
    const instagram = instagrams.map((value) => text(value)).find((value): value is string => Boolean(value));
    return {
      index,
      lead: {
        businessName: name,
        customerType: text(row.categoryName),
        country: text(row.country) ?? text(row.countryCode),
        city: text(row.city),
        address: text(row.address) ?? text(row.street),
        phone: text(row.phoneUnformatted) ?? text(row.phone),
        website: text(row.website),
        mapsUrl: text(row.url),
        placeId: text(row.placeId),
        instagram,
        rating: numberValue(row.totalScore) ?? numberValue(row.rating),
        reviewCount: integerValue(row.reviewsCount),
      },
    };
  });
}
