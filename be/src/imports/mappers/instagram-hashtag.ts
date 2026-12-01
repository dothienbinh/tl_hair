import type { MappedLead, MappedRow } from '../mapped-lead';
import { contactsFromText, text } from './contacts';

/**
 * apify/instagram-hashtag-scraper
 * Items are posts. The lead is the post owner (ownerUsername / ownerFullName).
 * Posts from the same owner collapse onto one candidate, which then dedupes
 * against profile-scraper leads by Instagram handle.
 * https://apify.com/apify/instagram-hashtag-scraper
 */
export function mapInstagramHashtag(raw: unknown[]): MappedRow[] {
  const owners = new Map<string, { lead: MappedLead; posts: number }>();
  const rows: MappedRow[] = raw.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { index, error: 'Instagram post item must be an object' };
    }
    const row = item as Record<string, unknown>;
    const username = text(row.ownerUsername);
    if (!username) return { index, error: 'Instagram post is missing ownerUsername' };
    const handle = username.replace(/^@+/, '');
    const caption = text(row.caption);
    const contacts = contactsFromText(caption);
    const existing = owners.get(handle.toLowerCase());
    if (!existing) {
      const lead: MappedLead = {
        businessName: text(row.ownerFullName) ?? handle,
        instagram: handle,
        profileUrl: `https://www.instagram.com/${handle}/`,
        email: contacts.email,
        phone: contacts.phone,
        whatsapp: contacts.whatsapp,
        notes: caption ? `Hashtag post: ${clip(caption)}` : 'Hashtag post',
      };
      owners.set(handle.toLowerCase(), { lead, posts: 1 });
      return { index, lead };
    }
    existing.posts += 1;
    if (!existing.lead.email && contacts.email) existing.lead.email = contacts.email;
    if (!existing.lead.phone && contacts.phone) existing.lead.phone = contacts.phone;
    if (!existing.lead.whatsapp && contacts.whatsapp) existing.lead.whatsapp = contacts.whatsapp;
    if (text(row.ownerFullName) && existing.lead.businessName === handle) {
      existing.lead.businessName = text(row.ownerFullName) as string;
    }
    existing.lead.notes = `${existing.posts} hashtag posts. ${existing.lead.notes ?? ''}`.trim();
    return { index, mergeIntoHandle: handle };
  });
  return rows;
}

function clip(value: string) {
  return value.length > 240 ? `${value.slice(0, 237)}...` : value;
}
