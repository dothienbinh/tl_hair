import { normalizeInstagram } from './normalize';
import { isSharedHost, isStoreLocatorHost } from './shared-hosts';

export type WebsiteIdentity = {
  host?: string;
  /** Display host. Empty for social, link-in-bio, booking, and directory sites. */
  domain?: string;
  /** Value used for website dedupe. Store locators keep host + path. */
  websiteDomain?: string;
  /** Host that groups branches. Set for real sites and store locators. */
  chainHost?: string;
  instagramHandle?: string;
  facebookPath?: string;
  facebookUrl?: string;
};

const FACEBOOK_HOSTS = new Set(['facebook.com', 'fb.com', 'fb.me']);
const FACEBOOK_SKIP = new Set([
  'share',
  'sharer',
  'dialog',
  'login',
  'watch',
  'stories',
  'reel',
  'reels',
  'groups',
  'events',
  'help',
  'privacy',
  'policies',
  'settings',
  'plugins',
  'photo.php',
]);

export function describeWebsite(value?: string | null): WebsiteIdentity {
  if (!value?.trim()) return {};
  let url: URL;
  try {
    url = new URL(value.trim().includes('://') ? value.trim() : `https://${value.trim()}`);
  } catch {
    return {};
  }
  const host = canonicalHost(url.hostname);
  if (!host || !host.includes('.') || host.includes(' ')) return {};

  if (host === 'instagram.com') {
    return { host, instagramHandle: normalizeInstagram(url.toString()) };
  }
  const facebookPath = facebookPage(url, host);
  if (FACEBOOK_HOSTS.has(host)) {
    return facebookPath
      ? { host, facebookPath, facebookUrl: `https://www.facebook.com/${facebookPath.replace(/^id:/, '')}` }
      : { host };
  }
  if (isSharedHost(host)) return { host };

  const path = url.pathname.replace(/\/+$/, '').toLowerCase();
  const locator = isStoreLocatorHost(host);
  return {
    host,
    domain: host,
    websiteDomain: locator && path ? `${host}${path}` : host,
    chainHost: host,
  };
}

function canonicalHost(hostname: string) {
  return hostname.replace(/\.$/, '').replace(/^(www|m|mobile|l)\./, '').toLowerCase();
}

function facebookPage(url: URL, host: string): string | undefined {
  if (!FACEBOOK_HOSTS.has(host)) return undefined;
  const id = url.searchParams.get('id');
  if (url.pathname === '/profile.php' || url.pathname.startsWith('/profile.php')) {
    return id && /^\d+$/.test(id) ? `id:${id}` : undefined;
  }
  const parts = url.pathname.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  if (!parts.length || FACEBOOK_SKIP.has(parts[0].toLowerCase())) return undefined;
  const last = parts[parts.length - 1];
  if (/^\d{5,}$/.test(last) && parts.length >= 2) return `id:${last}`;
  const embedded = last.match(/-(\d{8,})$/);
  if (embedded) return `id:${embedded[1]}`;
  return last.toLowerCase();
}
