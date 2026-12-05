import { describeWebsite } from '../identity/website';

type ContactFields = {
  phone?: string | null;
  phoneE164?: string | null;
  phoneKeys?: string[] | null;
  whatsapp?: string | null;
  whatsappE164?: string | null;
  phoneNeedsReview?: boolean;
  email?: string | null;
  instagramUrl?: string | null;
  instagramHandle?: string | null;
  website?: string | null;
  domain?: string | null;
};

/** Same channels as the customer-list icons: phone, WhatsApp, email, Instagram, or a site that is not a shared host. */
export function hasUsableChannel(lead: ContactFields) {
  if (filled(lead.phoneE164) || (!lead.phoneNeedsReview && lead.phoneKeys?.some((key) => filled(key)))) return true;
  if (filled(lead.whatsappE164)) return true;
  if (filled(lead.email)) return true;
  if (filled(lead.instagramUrl) || filled(lead.instagramHandle)) return true;
  const site = describeWebsite(lead.website);
  if (site.domain || site.websiteDomain || site.instagramHandle) return true;
  const domain = describeWebsite(lead.domain);
  return Boolean(domain.domain || domain.websiteDomain);
}

function filled(value?: string | null) {
  return Boolean(value?.trim());
}
