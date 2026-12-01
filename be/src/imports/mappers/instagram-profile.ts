import { inferCustomerType } from '../../identity/customer-type';
import { describeWebsite } from '../../identity/website';
import type { MappedLead, MappedRow } from '../mapped-lead';
import { businessAddress, contactsFromText, text } from './contacts';

/**
 * apify/instagram-profile-scraper
 * Documented fields: username, fullName, biography, externalUrl, externalUrls, url,
 * businessCategoryName, about.country, businessAddress. Business email and phone are
 * read when the actor includes them.
 * https://apify.com/apify/instagram-profile-scraper
 */
export function mapInstagramProfile(raw: unknown[]): MappedRow[] {
  return raw.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { index, error: 'Instagram profile item must be an object' };
    }
    const row = item as Record<string, unknown>;
    const username = text(row.username);
    if (!username) return { index, error: 'Instagram profile is missing username' };
    const about = row.about && typeof row.about === 'object' && !Array.isArray(row.about)
      ? row.about as Record<string, unknown>
      : undefined;
    const biography = text(row.biography);
    const externalUrl = text(row.externalUrl) ?? firstExternalUrl(row.externalUrls);
    const fromBio = contactsFromText([biography, externalUrl].filter(Boolean).join('\n'));
    const businessEmail = text(row.businessEmail);
    const businessPhone = text(row.businessPhoneNumber);
    const categoryName = text(row.businessCategoryName);
    const lead: MappedLead = {
      businessName: text(row.fullName) ?? username,
      type: categoryName,
      customerType: inferCustomerType(categoryName),
      domain: describeWebsite(externalUrl).domain,
      country: text(about?.country),
      address: businessAddress(row.businessAddress),
      instagram: username,
      profileUrl: text(row.url) ?? `https://www.instagram.com/${username}/`,
      website: externalUrl,
      email: businessEmail ?? fromBio.email,
      phone: businessPhone ?? fromBio.phone,
      whatsapp: fromBio.whatsapp,
      notes: biography,
    };
    return { index, lead };
  });
}

function firstExternalUrl(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const url = text((entry as { url?: unknown }).url);
    if (url) return url;
  }
  return undefined;
}
