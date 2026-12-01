/**
 * Which contact buttons a lead gets. A lead is "missing contact" only when this
 * list is empty. Shared hosts (link-in-bio, social, booking) are not a website;
 * an Instagram URL still counts as Instagram. Keep the host list aligned with
 * be/src/identity/shared-hosts.ts.
 */

const SHARED_HOSTS = new Set([
  'instagram.com', 'facebook.com', 'fb.com', 'fb.me', 'messenger.com', 'linktr.ee', 'linktree.com',
  'booksy.com', 'tiktok.com', 'youtube.com', 'youtu.be', 'x.com', 'twitter.com', 'yelp.com',
  'google.com', 'sites.google.com', 'maps.google.com', 'goo.gl', 'g.page', 'wa.me', 'whatsapp.com',
  'calendly.com', 'bit.ly', 'tinyurl.com', 't.me', 'linkedin.com', 'pinterest.com', 'snapchat.com',
  'vagaro.com', 'styleseat.com', 'fresha.com', 'schedulicity.com', 'setmore.com', 'glossgenius.com',
  'squareup.com', 'square.site', 'usmapcompany.org', 'usmapcompany.com', 'beacons.ai', 'bio.site',
  'linkin.bio', 'taplink.cc', 'allmylinks.com', 'direct.me', 'hoo.be', 'stan.store',
]);

const SHARED_SUFFIXES = [
  '.wixsite.com', '.square.site', '.myshopify.com', '.business.site', '.godaddysites.com', '.carrd.co',
  '.weebly.com', '.wordpress.com', '.blogspot.com', '.ueniweb.com', '.vagaro.com', '.glossgenius.com',
  '.myfreesites.net', '.webnode.page', '.jimdofree.com',
];

export type ChannelLead = {
  phone?: string;
  phoneE164?: string;
  phoneKeys?: string[];
  whatsapp?: string;
  whatsappE164?: string;
  callingCode?: string;
  instagramUrl?: string;
  instagramHandle?: string;
  email?: string;
  website?: string;
  domain?: string;
};

export type ChannelLink = { key: 'whatsapp' | 'instagram' | 'phone' | 'email' | 'website'; label: string; href: string };

export function channelLinks(lead: ChannelLead): ChannelLink[] {
  const links: ChannelLink[] = [];
  const whatsapp = whatsappHref(lead);
  const instagram = instagramHref(lead);
  const phone = phoneHref(lead);
  const email = lead.email?.trim();
  const website = ownWebsite(lead.website) || ownWebsite(lead.domain);
  if (whatsapp) links.push({ key: 'whatsapp', label: 'WhatsApp', href: whatsapp });
  if (instagram) links.push({ key: 'instagram', label: 'Instagram', href: instagram });
  if (phone) links.push({ key: 'phone', label: 'Gọi', href: phone });
  if (email) links.push({ key: 'email', label: 'Email', href: `mailto:${email}` });
  if (website) links.push({ key: 'website', label: 'Website', href: website });
  return links;
}

export function lacksUsableContact(lead: ChannelLead) {
  return channelLinks(lead).length === 0;
}

function ownWebsite(value?: string) {
  const raw = value?.trim();
  if (!raw) return '';
  const host = hostOf(raw);
  if (!host || !host.includes('.') || isSharedHost(host)) return '';
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function isSharedHost(host: string) {
  if (SHARED_HOSTS.has(host)) return true;
  return SHARED_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

function hostOf(value: string) {
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    return url.hostname.replace(/\.$/, '').replace(/^(www|m|mobile|l)\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function withProtocol(value: string) {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function digits(value: string) {
  return value.replace(/\D/g, '');
}

function phoneHref(lead: ChannelLead) {
  const raw = (lead.phone || lead.phoneE164 || lead.phoneKeys?.[0] || '').trim();
  if (!raw) return '';
  const callingCode = digits(lead.callingCode ?? '');
  const phoneNumber = digits(raw);
  if (!phoneNumber) return '';
  if (raw.startsWith('+') || raw.startsWith('00')) return `tel:+${phoneNumber}`;
  const full = callingCode && phoneNumber.startsWith(callingCode) ? phoneNumber : `${callingCode}${phoneNumber.replace(/^0+/, '')}`;
  return `tel:+${full}`;
}

function whatsappHref(lead: ChannelLead) {
  const raw = (lead.whatsapp || lead.whatsappE164 || '').trim();
  if (!raw) return '';
  if (/^(https?:\/\/|wa\.me\/)/i.test(raw)) return withProtocol(raw);
  const number = digits(`${raw.startsWith('+') ? '' : lead.callingCode ?? ''}${raw}`);
  return number ? `https://wa.me/${number}` : '';
}

function instagramHref(lead: ChannelLead) {
  const direct = (lead.instagramUrl || lead.instagramHandle || '').trim();
  if (direct) {
    if (/^https?:\/\//i.test(direct) || direct.includes('instagram.com')) return withProtocol(direct);
    return `https://instagram.com/${direct.replace(/^@/, '')}`;
  }
  const site = lead.website?.trim();
  if (!site || hostOf(site) !== 'instagram.com') return '';
  try {
    const url = new URL(site.includes('://') ? site : `https://${site}`);
    const handle = url.pathname.split('/').filter(Boolean)[0];
    if (!handle || ['p', 'reel', 'reels', 'stories', 'explore'].includes(handle.toLowerCase())) return '';
    return `https://instagram.com/${decodeURIComponent(handle).replace(/^@/, '')}`;
  } catch {
    return '';
  }
}
