type HeaderMap = Record<string, string | string[] | undefined>;

function headerValue(headers: HeaderMap, name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.split(',')[0]?.trim();
  return trimmed || undefined;
}

/**
 * Prefer the address Cloudflare sets. Otherwise use the socket address Express
 * exposes. A caller-supplied X-Forwarded-For is not trusted, so it cannot
 * rotate the rate-limit bucket.
 */
export function clientAddress(request: {
  headers?: HeaderMap;
  ip?: string;
  socket?: { remoteAddress?: string };
}): string {
  const headers = request.headers ?? {};
  return headerValue(headers, 'cf-connecting-ip')
    || request.ip
    || request.socket?.remoteAddress
    || 'unknown';
}
