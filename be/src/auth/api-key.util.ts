import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function safeEqualHex(left: string, right: string): boolean {
  if (!/^[0-9a-f]+$/i.test(left) || !/^[0-9a-f]+$/i.test(right)) return false;
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function generateApiKey(): { raw: string; hash: string; prefix: string } {
  const raw = `tlh_${randomBytes(32).toString('base64url')}`;
  return { raw, hash: sha256(raw), prefix: raw.slice(0, 12) };
}

export function isApiKeyUsable(record: { revokedAt?: Date | null; disabledAt?: Date | null } | null | undefined): boolean {
  return Boolean(record) && !record?.revokedAt && !record?.disabledAt;
}

export function readPresentedApiKey(headers: Record<string, string | string[] | undefined>): string | undefined {
  const authorization = firstHeader(headers.authorization);
  if (authorization !== undefined) {
    const match = /^Bearer\s+(\S+)\s*$/i.exec(authorization);
    // Only Bearer credentials are API keys. Other Authorization schemes may
    // be added by a proxy or browser and must not suppress a valid session.
    if (/^Bearer(?:\s|$)/i.test(authorization)) return match?.[1] ?? '';
  }
  const apiKey = firstHeader(headers['x-api-key']);
  if (apiKey !== undefined) return apiKey.trim();
  return undefined;
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}
