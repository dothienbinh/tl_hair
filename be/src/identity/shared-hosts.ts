/**
 * Hosts that many unrelated businesses share. A match on the host alone is not
 * the same lead. Add a host here when a new directory, link-in-bio, booking, or
 * social domain shows up in an import.
 */
export const SHARED_HOSTS = [
  'instagram.com',
  'facebook.com',
  'fb.com',
  'fb.me',
  'messenger.com',
  'linktr.ee',
  'linktree.com',
  'booksy.com',
  'tiktok.com',
  'youtube.com',
  'youtu.be',
  'x.com',
  'twitter.com',
  'yelp.com',
  'google.com',
  'sites.google.com',
  'maps.google.com',
  'goo.gl',
  'g.page',
  'wa.me',
  'whatsapp.com',
  'calendly.com',
  'bit.ly',
  'tinyurl.com',
  't.me',
  'linkedin.com',
  'pinterest.com',
  'snapchat.com',
  'vagaro.com',
  'styleseat.com',
  'fresha.com',
  'schedulicity.com',
  'setmore.com',
  'glossgenius.com',
  'squareup.com',
  'square.site',
  'usmapcompany.org',
  'usmapcompany.com',
  'beacons.ai',
  'bio.site',
  'linkin.bio',
  'taplink.cc',
  'allmylinks.com',
  'direct.me',
  'hoo.be',
  'stan.store',
] as const;

/** A business site living on a shared platform, such as name.wixsite.com. */
export const SHARED_HOST_SUFFIXES = [
  '.wixsite.com',
  '.square.site',
  '.myshopify.com',
  '.business.site',
  '.godaddysites.com',
  '.carrd.co',
  '.weebly.com',
  '.wordpress.com',
  '.blogspot.com',
  '.ueniweb.com',
  '.vagaro.com',
  '.glossgenius.com',
  '.myfreesites.net',
  '.webnode.page',
  '.jimdofree.com',
];

/** Store-locator hosts. The dedupe key keeps the path; the host is the chain. */
export const STORE_LOCATOR_PREFIXES = ['stores.', 'store.', 'locations.', 'location.', 'locator.'];

const SHARED_HOST_SET = new Set<string>(SHARED_HOSTS);

export function isSharedHost(host: string): boolean {
  const normalized = host.toLowerCase();
  if (SHARED_HOST_SET.has(normalized)) return true;
  return SHARED_HOST_SUFFIXES.some((suffix) => normalized.endsWith(suffix) && normalized.length > suffix.length);
}

export function isStoreLocatorHost(host: string): boolean {
  const normalized = host.toLowerCase();
  return STORE_LOCATOR_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
